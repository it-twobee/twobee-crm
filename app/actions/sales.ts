'use server'

import { revalidatePath } from 'next/cache'
import { createActorClient, createAdminClient } from '@/lib/supabase/admin'
import { giroFoglio } from '@/lib/sales-foglio-google'
import { statoSchede } from '@/lib/sales-sync'
import { governaLead, requireDealAccess, requireSalesAccess, requireSalesConfig, vedeTutto } from '@/lib/sales-guard'
import { OUTCOMES, canReadDeal, salesAccess, uuid, validDate, validateDeal, type DealInput, type Delivery, type SalesData, type SalesDeal, type SalesOutcome, type SalesActivity } from '@/lib/sales'
import { isSalesEligible } from '@/lib/permissions'
import { validaCella, CAMPI_SCRIVIBILI } from '@/lib/sales-table'
import { stessoValore } from '@/lib/sales-foglio'
import { chiaveIngresso, faseDi } from '@/lib/sales-stages'
import { leggiCampi, leggiFasi, leggiScelte } from '@/lib/sales-fasi'
import { validaExtra } from '@/lib/sales-campi'
import { ammesse } from '@/lib/sales-scelte'
import { somiglianze, spiegaSomiglianza, type Candidato } from '@/lib/sales-dedup'
import { daPortareSu, type RigaConfronto } from '@/lib/sales-igiene'
import { generaSubito } from '@/lib/recurrence-kick'

const DEAL_FIELDS = 'id,title,company_name,client_id,contact_id,assigned_to,stage,source,need,blocker,next_action,next_action_on,resume_on,monthly_value,setup_value,one_off_value,proposal_ref,loss_reason,created_at,updated_at,closed_at,last_interaction_at,revision,delivery,delivery_project_id,delivery_completed_at,delivery_owner_id'

function refreshSales() {
  revalidatePath('/commerciale')
  revalidatePath('/workspace/commerciale')
  revalidatePath('/vendite', 'layout')
}
function dbError(error: { code?: string; message: string }): never {
  if (['PGRST202', 'PGRST204', '42703', '42P01'].includes(error.code ?? '')) throw new Error('Area commerciale da attivare: manca la migration 223 sul database.')
  if (error.code === 'P0001') throw new Error(error.message)
  console.error('Commerciale', error.code, error.message)
  throw new Error('Operazione non riuscita. I dati inseriti restano disponibili; riprova.')
}

/* Chi apre l'area a qualcuno la configura: stesso gate dell'editor delle fasi,
   perché è la stessa pagina e una regola scritta due volte non è una regola. */
export async function setSalesPermission(profileId: string, enabled: boolean) {
  const actor = await requireSalesConfig()
  uuid(profileId)
  if (typeof enabled !== 'boolean') throw new Error('Permesso non valido')
  const db = createActorClient(actor)
  const { data: target, error } = await db.from('profiles').select('app_role,is_active').eq('id', profileId).single()
  if (error || !target || !isSalesEligible(target.app_role) || target.is_active === false) throw new Error('Scegli una persona attiva del workspace')
  const result = await db.from('profile_permissions').upsert({
    profile_id: profileId, permission: 'can_view_deals', granted: enabled, granted_by: actor,
  }, { onConflict: 'profile_id,permission' })
  if (result.error) dbError(result.error)
  refreshSales()
  revalidatePath('/impostazioni/commerciale')
  revalidatePath('/workspace', 'layout')
}

/* §502 — «vede tutta la pipeline» senza essere manager. Stesso gate di
   `setSalesPermission` (una pagina, un pubblico) e vale solo per chi l'area la
   lavora già: un permesso senza l'altro non apre niente (`salesAccess`). */
export async function setSalesAllPermission(profileId: string, enabled: boolean) {
  const actor = await requireSalesConfig()
  uuid(profileId)
  if (typeof enabled !== 'boolean') throw new Error('Permesso non valido')
  const db = createActorClient(actor)
  const [{ data: target, error }, { data: base }] = await Promise.all([
    db.from('profiles').select('app_role,is_active').eq('id', profileId).single(),
    db.from('profile_permissions').select('granted').eq('profile_id', profileId).eq('permission', 'can_view_deals').maybeSingle(),
  ])
  if (error || !target || !isSalesEligible(target.app_role) || target.is_active === false) throw new Error('Scegli una persona attiva del workspace')
  if (enabled && base?.granted !== true) throw new Error('Abilita prima l’area commerciale')
  const result = await db.from('profile_permissions').upsert({
    profile_id: profileId, permission: 'can_view_all_deals', granted: enabled, granted_by: actor,
  }, { onConflict: 'profile_id,permission' })
  if (result.error) dbError(result.error)
  refreshSales()
  revalidatePath('/impostazioni/commerciale')
  revalidatePath('/workspace', 'layout')
}

/**
 * §368 — «Lead convertito»: lega la riga commerciale all'anagrafica appena
 * creata e la porta in fondo alla pipeline.
 *
 * Si chiama **dopo** che il cliente esiste, non prima: il modale di anagrafica
 * è già la porta buona — chiede ragione sociale, tipo, settore, referenti — e
 * duplicarne una versione ridotta qui dentro avrebbe prodotto due modi di
 * creare un cliente, che è il modo di ottenerne due con lo stesso nome. Il
 * commerciale precompila quello che sa (azienda, referente, telefono, mail) e
 * chi converte controlla: è spesso il momento in cui si scopre che la ragione
 * sociale vera è un'altra.
 *
 * **Non tocca i numeri.** Una conversione non crea contratti, rate, MRR o
 * fatture: quelli nascono in Economics dal primo contratto venduto, e restano
 * l'unica scrittura di valore del prodotto. Qui si dice solo «questa
 * trattativa adesso è quel cliente».
 *
 * Idempotente: se la riga è già collegata a quel cliente non fa niente e non
 * si lamenta — un doppio clic sulla CTA è un doppio clic, non un errore.
 */
export async function collegaLeadACliente(dealId: string, clientId: string) {
  const { actor } = await requireDealAccess(dealId)
  const db = createActorClient(actor)

  const { data: riga, error: eLettura } = await db
    .from('deals').select('id,client_id,stage').eq('id', dealId).maybeSingle()
  if (eLettura) dbError(eLettura)
  if (!riga) throw new Error('Questa opportunità non esiste più')

  const attuale = riga as { id: string; client_id: string | null; stage: string }
  if (attuale.client_id && attuale.client_id !== clientId) {
    throw new Error('Questa opportunità è già collegata a un altro cliente')
  }
  if (attuale.client_id === clientId && attuale.stage === 'active_client') {
    refreshSales()
    return { collegato: true as const }
  }

  const { error } = await db.from('deals').update({
    client_id: clientId,
    stage: 'active_client',
    closed_at: new Date().toISOString(),
  }).eq('id', dealId)
  if (error) dbError(error)

  /* L'anagrafica nuova cambia gli elenchi di entrambi i portali, e chi
     converte di solito ci va subito dopo: senza questo troverebbe la lista
     di prima e penserebbe che non abbia funzionato. */
  refreshSales()
  revalidatePath('/clienti')
  revalidatePath('/workspace/clienti')
  return { collegato: true as const }
}

/**
 * §371 — salva **una** cella.
 *
 * Il campo non arriva libero: passa da `validaCella`, che conosce le colonne
 * e i loro tipi e rifiuta tutto il resto. Non è pignoleria di forma — un file
 * `'use server'` esporta un endpoint, e chi ha il codice davanti conosce i
 * nomi delle colonne di `deals` (§329). Senza quel controllo si potrebbe
 * scrivere su `client_id`, `revision` o `sheet_row_id` mandando il campo
 * giusto nel corpo della richiesta, e nascondere una cella nella tabella non
 * è una barriera.
 *
 * Una cella per volta e nessuna revisione da confrontare: due persone che
 * modificano la **stessa** cella dello **stesso** lead nello stesso minuto
 * sono un caso che in sette non capita, e chiedere una conferma di versione a
 * ogni tasto renderebbe l'editing in cella più lento che aprire una scheda.
 * Chi scrive per ultimo vince, e lo vede subito perché la tabella si aggiorna.
 */
export async function salvaCellaDeal(dealId: string, campo: string, valore: unknown) {
  const { actor } = await requireDealAccess(dealId)
  const [fasi, scelte] = await Promise.all([leggiFasi(), leggiScelte()])
  const esito = validaCella(campo, valore, fasi, ammesse(scelte))
  if (!esito.ok) throw new Error(esito.motivo)

  const { error } = await createActorClient(actor)
    .from('deals')
    .update({ [campo]: esito.valore, updated_at: new Date().toISOString() })
    .eq('id', dealId)
  if (error) dbError(error)

  refreshSales()
  return { valore: esito.valore }
}

export type ModificaRiga = {
  id: string
  /** i valori che chi modifica **vedeva** quando ha cominciato: il confronto per accorgersi di un collega */
  base: Record<string, unknown>
  campi: Record<string, unknown>
}
export type EsitoRigaBatch = {
  id: string
  /** i valori scritti, come li ha confermati il server */
  salvati: Record<string, unknown>
  /** cella → perché non è stata scritta */
  errori: Record<string, string>
  /** cella → il valore che c'è ora nel database. Se non è vuoto la riga **non è stata toccata** */
  conflitti: Record<string, unknown>
}

/**
 * La vista Foglio salva **a blocchi**: molte celle, molte righe, un solo giro.
 *
 * Ogni cella passa dalle stesse porte di `salvaCellaDeal` — accesso al lead,
 * `validaCella`, client dell'attore — e non da una scorciatoia: un file
 * `'use server'` esporta un endpoint (§329), e il batch non deve essere la
 * strada in cui i controlli si dimenticano.
 *
 * **Accorgersi di un collega.** La cella singola vince l'ultimo (§371) perché
 * si salva a ogni tasto; qui si è lavorato a lungo su una copia, quindi ogni
 * modifica porta con sé il valore che si vedeva (`base`) e il server lo
 * confronta con quello vero. Se una cella è cambiata nel frattempo la riga
 * **si ferma intera** e torna il valore attuale: scrivere mezza riga sopra il
 * lavoro di un altro produce una combinazione che nessuno dei due ha deciso.
 * Un valore non valido, invece, ferma solo la sua cella: il resto si salva.
 */
export async function salvaBatchDeal(modifiche: ModificaRiga[]): Promise<EsitoRigaBatch[]> {
  if (!Array.isArray(modifiche)) throw new Error('Richiesta non valida')
  if (modifiche.length > 500) throw new Error('Al massimo 500 righe per volta')
  const [fasi, scelte] = await Promise.all([leggiFasi(), leggiScelte()])
  const ammessi = ammesse(scelte)
  const esiti: EsitoRigaBatch[] = []

  for (const m of modifiche) {
    const esito: EsitoRigaBatch = { id: String(m?.id ?? ''), salvati: {}, errori: {}, conflitti: {} }
    esiti.push(esito)
    const campi = Object.keys(m?.campi ?? {})
    try {
      const { actor, access } = await requireDealAccess(m.id)
      if (campi.length > 40) throw new Error('Troppe celle su una riga')
      const fuori = campi.filter(c => c !== 'owners' && !CAMPI_SCRIVIBILI.includes(c))
      fuori.forEach(c => { esito.errori[c] = 'Questa cella non si modifica' })
      const db = createActorClient(actor)
      const scrivibili = campi.filter(c => !fuori.includes(c))

      const normali = scrivibili.filter(c => c !== 'owners')
      const { data: attuale, error: eLettura } = normali.length
        ? await db.from('deals').select(normali.join(',')).eq('id', m.id).single()
        : { data: {} as Record<string, unknown>, error: null }
      if (eLettura) dbError(eLettura)
      const ora = (attuale ?? {}) as unknown as Record<string, unknown>
      for (const c of normali) {
        if (!stessoValore(ora[c], m.base?.[c])) esito.conflitti[c] = ora[c] ?? null
      }
      if (scrivibili.includes('owners')) {
        const { data: legami, error } = await db.from('deal_owners').select('profile_id').eq('deal_id', m.id)
        if (error) dbError(error)
        const correnti = (legami ?? []).map(l => l.profile_id as string)
        if (!stessoValore(correnti, m.base?.owners)) esito.conflitti.owners = correnti
      }
      if (Object.keys(esito.conflitti).length) continue

      const aggiorna: Record<string, unknown> = {}
      for (const c of normali) {
        const v = validaCella(c, m.campi[c], fasi, ammessi)
        if (v.ok) aggiorna[c] = v.valore; else esito.errori[c] = v.motivo
      }
      if (Object.keys(aggiorna).length) {
        const { error } = await db.from('deals')
          .update({ ...aggiorna, updated_at: new Date().toISOString() }).eq('id', m.id)
        if (error) dbError(error)
        Object.assign(esito.salvati, aggiorna)
      }
      if (scrivibili.includes('owners')) {
        if (!governaLead(access)) esito.errori.owners = 'Gli Account Owner li assegnano admin e manager'
        else {
          try {
            const { owner } = await impostaOwnerDeal(m.id, m.campi.owners as string[])
            esito.salvati.owners = owner
          } catch (e) { esito.errori.owners = (e as Error).message }
        }
      }
    } catch (e) {
      const motivo = (e as Error).message
      for (const c of campi) esito.errori[c] ??= motivo
    }
  }
  refreshSales()
  return esiti
}

/**
 * §437 — un campo personalizzato, su un lead.
 *
 * La stessa porta delle celle (`requireDealAccess`), e il valore passa dal tipo
 * del campo **riletto dal database**, non da quello che dice il browser: un
 * file `'use server'` è un endpoint (§329). Si scrive una chiave sola con
 * `sales_imposta_campo`, così due persone che compilano due campi della stessa
 * scheda non si cancellano a vicenda.
 */
export async function salvaCampoExtra(dealId: string, chiave: string, valore: unknown) {
  const { actor } = await requireDealAccess(dealId)
  const campo = (await leggiCampi()).find(c => c.chiave === chiave)
  if (!campo) throw new Error('Questo campo non esiste più: ricarica la pagina')
  const esito = validaExtra(campo, valore)
  if (!esito.ok) throw new Error(esito.motivo)

  const { data, error } = await createActorClient(actor)
    .rpc('sales_imposta_campo', { p_deal: dealId, p_chiave: chiave, p_valore: esito.valore })
  if (error) dbError(error)
  refreshSales()
  return { valore: esito.valore, tutti: (data ?? {}) as Record<string, unknown> }
}

/**
 * §371 — chi segue la trattativa: zero, uno o due persone.
 *
 * Sostituisce l'elenco invece di aggiungere e togliere: su Notion è un campo
 * multi-persona che si sceglie da un menu, e replicare quel gesto con due
 * azioni separate vorrebbe dire una finestra in cui la riga ha zero owner.
 */
export async function impostaOwnerDeal(dealId: string, profileIds: string[]) {
  /* §430 — chi segue un lead lo decide chi assegna il lavoro: un owner che si
     toglie da una riga la perde di vista, e uno che ci aggiunge un collega gli
     passa un lavoro senza che nessuno l'abbia deciso. */
  const { actor, access } = await requireDealAccess(dealId)
  if (!governaLead(access)) throw new Error('Gli Account Owner li assegnano admin e manager')
  if (!Array.isArray(profileIds)) throw new Error('Elenco non valido')
  const db = createActorClient(actor)
  const unici = Array.from(new Set(profileIds.filter(Boolean)))
  unici.forEach(id => uuid(id))
  if (unici.length > 5) throw new Error('Al massimo cinque persone su un lead')

  /* Un lead dato a chi non può aprire l'area è un lead perso: stessa regola
     di `salesAccess`, riletta qui perché il menu della scheda non è una
     barriera (§329). */
  if (unici.length) {
    const [{ data: profili }, { data: concessi }] = await Promise.all([
      db.from('profiles').select('id, app_role, is_active').in('id', unici),
      db.from('profile_permissions').select('profile_id')
        .eq('permission', 'can_view_deals').eq('granted', true).in('profile_id', unici),
    ])
    const conPermesso = new Set((concessi ?? []).map(c => c.profile_id as string))
    const ammessi = new Set(((profili ?? []) as { id: string; app_role: string | null; is_active: boolean | null }[])
      .filter(p => salesAccess(p.app_role, conPermesso.has(p.id), p.is_active !== false) !== null)
      .map(p => p.id))
    if (unici.some(id => !ammessi.has(id))) throw new Error('Si assegna solo a chi vede l’area commerciale')
  }

  const { error: eCancella } = await db.from('deal_owners').delete().eq('deal_id', dealId)
  if (eCancella) dbError(eCancella)

  if (unici.length) {
    const { error } = await db.from('deal_owners')
      .insert(unici.map(profile_id => ({ deal_id: dealId, profile_id })))
    if (error) dbError(error)
  }
  refreshSales()
  return { owner: unici }
}

/**
 * §372 — «Aggiorna dal foglio», premuto da una persona.
 *
 * Stessa funzione del cron notturno, non una sua copia: se la sincronizzazione
 * a mano e quella automatica facessero due cose leggermente diverse, il giorno
 * in cui il cron sbaglia nessuno riuscirebbe a riprodurlo premendo il bottone.
 *
 * Il riepilogo torna a chi ha premuto — quanti nuovi, quanti già c'erano,
 * quanti scartati — perché «fatto» non è una risposta: chi preme quel bottone
 * lo preme dopo aver aggiunto una riga al foglio, e vuole sapere se quella
 * riga è arrivata. Zero nuovi con ventotto già presenti è un esito sano; zero
 * nuovi e zero letti vuol dire che il foglio non si apre.
 */
export async function aggiornaDaFoglio() {
  const { access } = await requireSalesAccess()
  if (access !== 'admin' && access !== 'manager') {
    throw new Error('Solo admin e manager possono aggiornare dal foglio')
  }
  const esito = await giroFoglio(createAdminClient())
  refreshSales()
  return esito
}

/**
 * §494 — il Controllo guarda anche il foglio: scheda per scheda, quanti lead
 * ci sono e quanti sono entrati, e le schede che il giro non legge.
 *
 * Admin e manager, come «Aggiorna dal foglio»: la risposta sono solo conteggi
 * ed etichette, ma la lettura passa dal service role, e la porta deve essere
 * qui — non nel pannello che la chiama (§329).
 */
export async function statoFoglio() {
  const { access } = await requireSalesAccess()
  if (access !== 'admin' && access !== 'manager') {
    throw new Error('Solo admin e manager possono controllare il foglio')
  }
  return statoSchede(createAdminClient())
}

// ── §377 · aggiungere un lead, a mano o da un CSV ───────────────────────────

export type NuovoLead = {
  companyName: string
  contactName?: string | null
  contactEmail?: string | null
  contactPhone?: string | null
  stage?: string
  source?: string | null
  priority?: string | null
  notes?: string | null
}

export type EsitoCreazione =
  | { ok: true; id: string }
  | { ok: false; doppioni: { id: string; testo: string; certo: boolean }[] }

/** i campi su cui si cerca un doppione: sono pochi e bastano tutti e tre */
const CAMPI_DEDUP = 'id,company_name,contact_phone,contact_email,sheet_row_id,stage'

/**
 * Crea un lead, **dopo** aver guardato se c'è già.
 *
 * Non unisce e non decide: se trova qualcosa di simile si ferma e restituisce
 * cosa ha trovato e perché. È la regola dei clienti (§326) applicata qui, e
 * vale per lo stesso motivo — solo chi sta inserendo sa se «Rossi Srl» e
 * «Rossi S.r.l.» sono la stessa azienda o due fratelli in due capannoni.
 *
 * `forza` esiste ed è esplicito: chi ha letto l'elenco dei somiglianti e sa
 * che sono aziende diverse deve poter procedere, o il controllo diventa un
 * muro e si smette di usare la funzione.
 */
export async function creaLead(input: NuovoLead, forza = false): Promise<EsitoCreazione> {
  const { actor, access } = await requireSalesAccess()
  const db = createActorClient(actor)

  const nome = input.companyName.trim()
  if (!nome) throw new Error('Il nome azienda è obbligatorio')

  if (!forza) {
    /* Si leggono solo i candidati plausibili, non tutta la tabella: con
       cinquantacinque righe sarebbe uguale, con cinquemila no. */
    const { data, error } = await db.from('deals').select(CAMPI_DEDUP)
    if (error) dbError(error)
    const trovati = somiglianze(
      {
        companyName: nome,
        contactPhone: input.contactPhone,
        contactEmail: input.contactEmail,
      },
      (data ?? []) as unknown as Candidato[],
    )
    if (trovati.length) {
      return {
        ok: false,
        doppioni: trovati.map(s => ({
          id: s.esistente.id,
          testo: spiegaSomiglianza(s),
          certo: s.certo,
        })),
      }
    }
  }

  const fasi = await leggiFasi()
  const { data, error } = await db.from('deals').insert({
    title: nome,
    company_name: nome,
    contact_name: input.contactName?.trim() || null,
    contact_email: input.contactEmail?.trim() || null,
    contact_phone: input.contactPhone?.trim() || null,
    stage: faseDi(fasi, input.stage) ? input.stage! : chiaveIngresso(fasi),
    source: input.source?.trim() || null,
    priority: input.priority || null,
    notes: input.notes?.trim() || null,
    created_by: actor,
  }).select('id').single()
  if (error) dbError(error)
  const id = (data as { id: string }).id

  /* §430 — chi vede solo i suoi lead ne diventa owner creandolo: altrimenti
     lo salverebbe e non lo ritroverebbe più nell'elenco. */
  if (!vedeTutto(access)) {
    const { error: eOwner } = await db.from('deal_owners').insert({ deal_id: id, profile_id: actor })
    if (eOwner) dbError(eOwner)
  }

  refreshSales()
  return { ok: true, id }
}

export type RigaCsv = Record<string, string>

export type EsitoImport = {
  letti: number
  nuovi: number
  doppioni: { riga: number; azienda: string; testo: string }[]
  scartati: number
  errore?: string
}

/**
 * Importa un CSV esterno: inserisce **solo** le righe che non somigliano a
 * niente, e restituisce l'elenco di quelle saltate con il motivo.
 *
 * Non c'è un «forza» qui, ed è voluto: su una riga sola chi inserisce legge
 * e decide, su duecento righe non legge — e un «importa tutto lo stesso»
 * riempirebbe la tabella di doppioni in un clic, che è esattamente la cosa
 * che questa funzione dovrebbe impedire. Le righe saltate si guardano nel
 * riepilogo e si aggiungono a mano, una per una, con la decisione davanti.
 */
export async function importaLeadCsv(righe: NuovoLead[]): Promise<EsitoImport> {
  const { access, actor } = await requireSalesAccess()
  if (access !== 'admin' && access !== 'manager') {
    throw new Error('Solo admin e manager possono importare un CSV')
  }
  /* §433 — il file lo legge il browser, e al server arriva un elenco che
     chiunque può scrivere a mano: il tetto sta qui, non nel componente. Duemila
     righe sono dieci volte la lista più lunga vista finora. */
  if (!Array.isArray(righe) || righe.length > 2000) throw new Error('Al massimo duemila lead per file: dividilo in più parti')
  const corto = (v: unknown, max: number) => typeof v === 'string' ? v.slice(0, max) : null
  righe = righe.map(r => ({
    companyName: corto(r?.companyName, 300) ?? '',
    contactName: corto(r?.contactName, 300),
    contactEmail: corto(r?.contactEmail, 300),
    contactPhone: corto(r?.contactPhone, 60),
    source: corto(r?.source, 120),
    notes: corto(r?.notes, 5000),
    stage: typeof r?.stage === 'string' ? r.stage : undefined,
  }))
  const db = createActorClient(actor)

  const { data, error } = await db.from('deals').select(CAMPI_DEDUP)
  if (error) dbError(error)
  const esistenti = (data ?? []) as unknown as Candidato[]

  const esito: EsitoImport = { letti: righe.length, nuovi: 0, doppioni: [], scartati: 0 }
  const daInserire: NuovoLead[] = []

  righe.forEach((r, i) => {
    const nome = (r.companyName ?? '').trim()
    if (!nome) { esito.scartati++; return }
    /* Si confronta anche con quelle già accettate in **questo** giro: un CSV
       che contiene due volte la stessa azienda le inserirebbe entrambe, e il
       controllo avrebbe guardato solo il passato. */
    const contro = [...esistenti, ...daInserire.map((d, k) => ({
      id: `nuovo-${k}`,
      company_name: d.companyName,
      contact_phone: d.contactPhone ?? null,
      contact_email: d.contactEmail ?? null,
    }))]
    const trovati = somiglianze(
      { companyName: nome, contactPhone: r.contactPhone, contactEmail: r.contactEmail },
      contro,
    )
    if (trovati.length) {
      esito.doppioni.push({ riga: i + 2, azienda: nome, testo: spiegaSomiglianza(trovati[0]) })
      return
    }
    daInserire.push({ ...r, companyName: nome })
  })

  const fasi = await leggiFasi()
  if (daInserire.length) {
    const { error: eIns } = await db.from('deals').insert(daInserire.map(d => ({
      title: d.companyName,
      company_name: d.companyName,
      contact_name: d.contactName?.trim() || null,
      contact_email: d.contactEmail?.trim() || null,
      contact_phone: d.contactPhone?.trim() || null,
      stage: faseDi(fasi, d.stage) ? d.stage! : chiaveIngresso(fasi),
      source: d.source?.trim() || 'CSV',
      notes: d.notes?.trim() || null,
      created_by: actor,
    })))
    if (eIns) return { ...esito, errore: `Inserimento fallito: ${eIns.message}` }
    esito.nuovi = daInserire.length
  }

  refreshSales()
  return esito
}

// ── §378 · eliminare un lead, uno o molti ───────────────────────────────────

export type EsitoEliminazione = {
  eliminati: number
  /** quanti arrivavano dal foglio: sono quelli che il giro rimetterebbe */
  dalFoglio: number
}

/**
 * Elimina i lead scelti, e **prima** mette la lapide.
 *
 * L'ordine non è estetico. La riga che arriva dal foglio si riconosce dal
 * `sheet_row_id`, ed è la stessa chiave con cui il giro decide se inserire:
 * cancellata la riga, quella chiave non esiste più in `deals` e la notte
 * dopo il lead rientra come se fosse nuovo. Si scrive la lapide, poi si
 * cancella — se la cancellazione fallisce resta una lapide su una riga
 * ancora viva, che non fa danno (il giro la trova comunque in `deals`),
 * mentre l'ordine opposto riporta indietro quello che qualcuno ha tolto.
 *
 * Non è un cestino e lo dice: spariscono anche gli owner, le attività e la
 * scheda di handoff, per cascata. Quello che **non** sparisce è il cliente:
 * un lead convertito è una riga di CRM sopra un'anagrafica vera, e togliere
 * la prima non tocca la seconda — `client_id` è un riferimento, non un
 * possesso.
 *
 * Admin e manager, come l'import CSV (§377): chi può riempire l'elenco può
 * anche ripulirlo, e chi vede solo i propri lead no — eliminare è l'unica
 * operazione qui dentro che nessun'altra rimette a posto.
 */
export async function eliminaLead(ids: string[]): Promise<EsitoEliminazione> {
  const { access, actor } = await requireSalesAccess()
  if (access !== 'admin' && access !== 'manager') {
    throw new Error('Solo admin e manager possono eliminare un lead')
  }
  const unici = Array.from(new Set(ids))
  if (!unici.length) throw new Error('Nessun lead da eliminare')
  /* Un tetto perché l'azione è un endpoint (§329): senza, una sola chiamata
     svuota la tabella. Duecento è più di quante righe si selezionano
     guardandole, che è l'unico modo sensato di eliminarne tante. */
  if (unici.length > 200) throw new Error('Troppi lead in una volta: al massimo duecento')
  unici.forEach(uuid)

  const db = createActorClient(actor)

  const { data, error } = await db
    .from('deals').select('id,company_name,sheet_row_id').in('id', unici)
  if (error) dbError(error)
  const righe = (data ?? []) as { id: string; company_name: string | null; sheet_row_id: string | null }[]
  if (!righe.length) return { eliminati: 0, dalFoglio: 0 }

  const dalFoglio = righe.filter(r => r.sheet_row_id)
  if (dalFoglio.length) {
    const { error: eLapide } = await db.from('sales_sheet_ignored').upsert(
      dalFoglio.map(r => ({
        sheet_row_id: r.sheet_row_id as string,
        company_name: r.company_name,
        deleted_by: actor,
        deleted_at: new Date().toISOString(),
      })),
      { onConflict: 'sheet_row_id' },
    )
    /* Un messaggio suo: `dbError` manderebbe a cercare la 223, e qui manca
       la 239 — mandare a guardare la migration sbagliata costa più che non
       dire niente. */
    if (eLapide) {
      if (['42P01', 'PGRST205'].includes(eLapide.code ?? '')) {
        throw new Error('Manca la migration 239: senza, un lead eliminato tornerebbe al primo giro dal foglio.')
      }
      dbError(eLapide)
    }
  }

  const { error: eDelete } = await db.from('deals').delete().in('id', righe.map(r => r.id))
  if (eDelete) dbError(eDelete)

  refreshSales()
  return { eliminati: righe.length, dalFoglio: dalFoglio.length }
}

// ── §387 · unire due righe che sono la stessa azienda ───────────────────────

export type EsitoUnione = {
  /** i campi copiati sulla riga tenuta, con l'etichetta di Notion */
  portati: { campo: string; etichetta: string; valore: string }[]
  eliminati: number
  /** owner, attività, comandi e schede di passaggio spostati */
  spostati: number
  /** la riga del foglio è passata alla riga tenuta, invece di essere murata */
  ereditaFoglio: boolean
  /** id del foglio murati: il giro notturno non li rimetterà */
  murati: number
}

/**
 * Unisce più righe in una: la scelta sopravvive, le altre spariscono.
 *
 * **Non sovrascrive mai un campo pieno.** Si copiano solo i campi che la
 * riga tenuta ha vuoti e un'altra ha pieni — è la stessa regola che il
 * pannello mostra prima di premere, e l'unica per cui unire non può far
 * perdere niente di quello che si è deciso di tenere. Chi vuole il valore
 * dell'altra riga su un campo già pieno lo cambia a mano, guardandolo.
 *
 * **L'elenco dei campi lo ricalcola il server.** Il browser mostra la stessa
 * cosa, ma un file `'use server'` esporta un endpoint (§329): accettare una
 * mappa di campi da chi chiama vorrebbe dire lasciar scrivere su `client_id`
 * o `revision` passando dal nome giusto. Qui si riparte dalle righe vere e
 * si filtra su `CAMPI_SCRIVIBILI`.
 *
 * **La storia si sposta, non si perde**: owner, attività, comandi, preventivi
 * e la scheda di passaggio alla delivery passano alla riga tenuta. Senza,
 * unire sarebbe un modo elegante di cancellare il lavoro di qualcuno.
 *
 * **La riga del foglio si eredita quando si può.** Se la riga tenuta non ne
 * ha una e una di quelle eliminate sì, la prende: così il giro notturno
 * continua a riconoscere quella riga come già importata. Quando invece la
 * tenuta ce l'ha già, gli id delle altre si murano (§378) — o alle tre del
 * mattino il doppione appena unito tornerebbe dentro.
 */
export async function unisciLead(tieniId: string, eliminaIds: string[]): Promise<EsitoUnione> {
  const { access, actor } = await requireSalesAccess()
  if (access !== 'admin' && access !== 'manager') {
    throw new Error('Solo admin e manager possono unire due lead')
  }
  uuid(tieniId)
  const altriIds = Array.from(new Set(eliminaIds)).filter(id => id !== tieniId)
  if (!altriIds.length) throw new Error('Nessuna riga da unire')
  if (altriIds.length > 10) throw new Error('Troppe righe in una volta: al massimo dieci')
  altriIds.forEach(uuid)

  const db = createActorClient(actor)
  const { data, error } = await db.from('deals').select('*').in('id', [tieniId, ...altriIds])
  if (error) dbError(error)
  const righe = (data ?? []) as unknown as RigaConfronto[]
  const tieni = righe.find(r => r.id === tieniId)
  const altre = righe.filter(r => r.id !== tieniId)
  if (!tieni) throw new Error('La riga da tenere non esiste più')
  if (!altre.length) throw new Error('Le righe da unire non esistono più')

  /* Solo i campi vuoti sulla tenuta, e solo quelli scrivibili: `Added`,
     «Status dal foglio» e gli altri di sola lettura restano quelli della
     riga che sopravvive, perché sono la sua storia e non un dato da fondere. */
  const candidati = daPortareSu(await leggiFasi(), tieni, altre)
  const portati = candidati.filter(c => CAMPI_SCRIVIBILI.includes(c.campo))
  if (portati.length) {
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
    for (const c of portati) {
      const da = altre.find(r => r.id === c.da)
      if (da) patch[c.campo] = da[c.campo]
    }
    const { error: eUp } = await db.from('deals').update(patch).eq('id', tieniId)
    if (eUp) dbError(eUp)
  }

  /* La storia passa di mano. `deal_owners` ha la coppia come chiave, quindi
     un owner che c'è già su tutte e due farebbe fallire lo spostamento: si
     tolgono prima i doppioni. `sales_handoffs` ha `deal_id` come chiave
     primaria — una sola scheda per trattativa — quindi si sposta solo se la
     tenuta non ce l'ha. */
  let spostati = 0
  const sposta = async (tabella: string) => {
    const { data: r, error: e } = await db.from(tabella)
      .update({ deal_id: tieniId }).in('deal_id', altriIds).select('deal_id')
    if (e && !['42P01', 'PGRST205'].includes(e.code ?? '')) throw new Error(`${tabella}: ${e.message}`)
    spostati += (r ?? []).length
  }

  const { data: giaOwner } = await db.from('deal_owners').select('profile_id').eq('deal_id', tieniId)
  const suoi = new Set(((giaOwner ?? []) as { profile_id: string }[]).map(o => o.profile_id))
  if (suoi.size) {
    await db.from('deal_owners').delete().in('deal_id', altriIds).in('profile_id', Array.from(suoi))
  }
  await sposta('deal_owners')
  await sposta('deal_activities')
  await sposta('sales_commands')
  await sposta('quotes')
  await sposta('proposal_documents')

  const { data: haScheda } = await db.from('sales_handoffs').select('deal_id').eq('deal_id', tieniId).maybeSingle()
  if (!haScheda) {
    const { data: r } = await db.from('sales_handoffs')
      .update({ deal_id: tieniId }).in('deal_id', altriIds).select('deal_id').limit(1)
    spostati += (r ?? []).length
  }

  /* La provenienza dal foglio: si eredita se si può, si mura se no (§378). */
  const dalFoglio = altre.filter(r => typeof r.sheet_row_id === 'string' && r.sheet_row_id)
  let ereditaFoglio = false
  let murati = 0
  const miei = typeof tieni.sheet_row_id === 'string' && tieni.sheet_row_id ? 1 : 0

  const { error: eDel } = await db.from('deals').delete().in('id', altriIds)
  if (eDel) dbError(eDel)

  if (dalFoglio.length) {
    if (!miei) {
      const { error: eEr } = await db.from('deals')
        .update({ sheet_row_id: dalFoglio[0].sheet_row_id }).eq('id', tieniId)
      if (!eEr) ereditaFoglio = true
    }
    const daMurare = dalFoglio.slice(ereditaFoglio ? 1 : 0)
    if (daMurare.length) {
      const { error: eL } = await db.from('sales_sheet_ignored').upsert(
        daMurare.map(r => ({
          sheet_row_id: String(r.sheet_row_id),
          company_name: String(r.company_name ?? ''),
          deleted_by: actor,
          deleted_at: new Date().toISOString(),
        })), { onConflict: 'sheet_row_id' })
      if (!eL) murati = daMurare.length
    }
  }

  refreshSales()
  return { portati, eliminati: altre.length, spostati, ereditaFoglio, murati }
}


/* §523 — chi nomina il manager vendite: solo admin e super admin, e solo fra i commerciali */
export async function setSalesManager(profileId: string, enabled: boolean) {
  const actor = await requireSalesConfig()
  uuid(profileId)
  if (typeof enabled !== 'boolean') throw new Error('Permesso non valido')
  const db = createActorClient(actor)
  const { data: target, error } = await db.from('profiles').select('app_role,is_active').eq('id', profileId).single()
  if (error || !target || target.app_role !== 'commerciale' || target.is_active === false) throw new Error('Il manager vendite è un account «solo Commerciale» attivo')
  const result = await db.from('profile_permissions').upsert({
    profile_id: profileId, permission: 'is_sales_manager', granted: enabled, granted_by: actor,
  }, { onConflict: 'profile_id,permission' })
  if (result.error) dbError(result.error)
  refreshSales()
  revalidatePath('/impostazioni/commerciale')
  revalidatePath('/vendite', 'layout')
}
