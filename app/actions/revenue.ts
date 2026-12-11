'use server'

import { createAdminClient, createActorClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { requireEconomicsAdmin as requireAdmin } from '@/lib/economics-guard'
import { buildSchedule, type RevenueStream, type ScheduleSpec } from '@/lib/revenue'
import {
  realignLines, moveInstallmentLine, syncInstallmentAmount, dropInstallmentLines,
} from '@/lib/pl-realign'
import { shiftMonth, monthLabel } from '@/lib/pl'
import { canValidate, canUnvalidate, type StreamState } from '@/lib/stream-validation'
import { gruppoDi } from '@/lib/client-group'

const PL_PATH = '/economics'


/**
 * Lo stesso contratto si modifica da due posti — la scheda del progetto e
 * l'economics del cliente — e da un terzo si legge (il conto economico).
 * Chi chiama dice da dove sta guardando, così si aggiornano tutte e tre.
 */
export type RevCtx = { projectId?: string | null; clientId?: string | null }

function rev(ctx: RevCtx) {
  if (ctx.projectId) revalidatePath(`/progetti/${ctx.projectId}`)
  if (ctx.clientId) revalidatePath(`/clienti/${ctx.clientId}`)
  revalidatePath('/economics')
  revalidatePath('/clienti')
}

export type StreamInput = {
  label: string
  project_id?: string | null
  client_id?: string | null
  service_type?: string | null
  service_subtype?: string | null
  price_source?: 'standard' | 'custom'
  kind?: 'growth' | 'digital'
  billing?: 'recurring' | 'one_off'
  amount?: number
  vat_rate?: number
  /** §528 — ogni quanti mesi si fattura un canone */
  invoice_every?: 1 | 2 | 3 | 6 | 12
  start_date?: string | null
  end_date?: string | null
  status?: 'bozza' | 'attivo' | 'sospeso' | 'concluso'
  sales_owner_id?: string | null
  /** §343: il nome di chi ha portato il cliente e nel tool non c'è */
  sales_owner_name?: string | null
  activates_after_id?: string | null
  /** §174: come si paga, non solo quanto — «30gg d.f.f.m.», «40/30/30 a SAL» */
  payment_terms?: string | null
  /**
   * §330: la provvigione di questo accordo si divide fra i soci in parti uguali.
   * Il commerciale resta quello scritto — è il riferimento del cliente — cambia
   * solo dove finisce il 15% (o il 6% del digital). Sta sull'accordo e non sulla
   * singola rata perché è dell'accordo: una scelta da rifare a mano su ogni rata
   * è una scelta che prima o poi qualcuno dimentica, e il mese in cui la
   * dimentica il numero resta plausibile.
   */
  sales_split?: boolean
  note?: string | null
}

export async function addStream(input: StreamInput, ctx: RevCtx) {
  const uid = await requireAdmin()
  const admin = createAdminClient()
  // senza progetto il cliente è l'unica ancora: il trigger non ha da dove dedurlo
  const client_id = input.project_id ? undefined : (input.client_id ?? ctx.clientId ?? null)
  const { data, error } = await admin.from('revenue_streams')
    .insert({ ...input, created_by: uid, ...(client_id !== undefined ? { client_id } : {}) })
    .select('*').single()
  if (error) throw new Error(error.message)
  rev(ctx)
  return data
}

export async function updateStream(id: string, patch: Partial<StreamInput>, ctx: RevCtx) {
  await requireAdmin()

  /* §306 — **la barriera sta qui, non nella select.** Lo stato di un accordo si
     cambiava da una tendina senza nessun controllo: si poteva riportare in bozza
     un contratto con rate già incassate — e da lì il canone sparisce
     dall'economics mentre i soldi restano in cassa senza niente che li spieghi —
     o attivare una manutenzione il cui progetto è ancora in corso, scavalcando
     `activateStream` che quel controllo lo faceva. Una regola che vive in un
     percorso e non nell'altro non è una regola. */
  if (patch.status) await guardStatus(id, patch.status)

  // staccare un contratto da un progetto non deve lasciarlo senza cliente
  const extra = patch.project_id === null && !patch.client_id && ctx.clientId
    ? { client_id: ctx.clientId }
    : {}
  /* Una sola porta per «quali progetti copre»: se il progetto cambia, la copertura
     multipla del ponte non vale più — resterebbe un accordo che dice due cose. */
  if (patch.project_id !== undefined) {
    const { data: cur } = await createAdminClient().from('revenue_streams').select('project_id').eq('id', id).maybeSingle()
    if ((cur?.project_id ?? null) !== (patch.project_id ?? null)) {
      const d = await createAdminClient().from('revenue_stream_projects').delete().eq('stream_id', id)
      if (d.error) throw new Error(d.error.message)
    }
  }
  const { error } = await createAdminClient().from('revenue_streams')
    .update({ ...patch, ...extra, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) throw new Error(error.message)

  /* §207 — il conto economico non rilegge il contratto: se lo è copiato quando
     il mese è stato preparato. Portare «Tipo» da growth a digital senza toccare
     i mesi già aperti lascia in giro righe che pagano il 15% su un lavoro al 6%,
     e la pagina che le mostra ha un lucchetto che rimanda proprio a qui. I mesi
     chiusi restano come sono: sono una fotografia. */
  const realigned = await realignLines({ streamIds: [id] })

  rev(ctx)
  return { realigned }
}

/**
 * §306 — Il cambio di stato passa dalla stessa regola dei due gesti dedicati.
 *
 * Solo le due transizioni che possono fare danno sono controllate: verso
 * `attivo` (un accordo senza importo, o una manutenzione il cui lavoro è in
 * corso) e verso `bozza` (un accordo che ha già prodotto). `sospeso` e
 * `concluso` non toccano quello che è già stato scritto — chiudono il futuro,
 * non riscrivono il passato.
 */
async function guardStatus(id: string, next: StreamState) {
  const admin = createAdminClient()
  const { data: s } = await admin.from('revenue_streams')
    .select('status, amount, activates_after_id').eq('id', id).maybeSingle()
  if (!s) return
  const cur = String(s.status) as StreamState
  if (cur === next) return

  if (next === 'attivo') {
    let parent: { label: string; status: StreamState } | null = null
    if (s.activates_after_id) {
      const { data: p } = await admin.from('revenue_streams')
        .select('status, label').eq('id', s.activates_after_id).maybeSingle()
      if (p) parent = { label: String(p.label), status: String(p.status) as StreamState }
    }
    /* Da `sospeso` ad `attivo` è una ripresa, non una validazione: la regola
       vale sul passaggio dalla bozza, dove l'accordo non è ancora venduto. */
    if (cur === 'bozza') {
      const v = canValidate({ status: cur, amount: Number(s.amount ?? 0), parent })
      if (!v.can) throw new Error(`${v.why}. ${v.how}`)
    }
    return
  }

  if (next === 'bozza') {
    const { data: inst } = await admin.from('revenue_installments').select('id').eq('stream_id', id)
    const ids = ((inst ?? []) as { id: string }[]).map(x => x.id)
    let materialized = 0, paid = 0, closedMonth: string | null = null
    if (ids.length) {
      const { data: lines } = await admin.from('pl_revenue_lines')
        .select('paid, month_id').in('installment_id', ids)
      const rows = (lines ?? []) as { paid: boolean; month_id: string }[]
      materialized = rows.length
      paid = rows.filter(r => r.paid).length
      if (rows.length) {
        const { data: months } = await admin.from('pl_months')
          .select('month, status').in('id', Array.from(new Set(rows.map(r => r.month_id))))
        const chiuso = ((months ?? []) as { month: string; status: string }[])
          .filter(m => m.status === 'chiuso').map(m => m.month).sort()[0]
        closedMonth = chiuso ? monthLabel(chiuso.slice(0, 10)).toLowerCase() : null
      }
    }
    const v = canUnvalidate({
      status: cur, amount: Number(s.amount ?? 0), materialized, paid, closedMonth,
    })
    if (!v.can) throw new Error(`${v.why}. ${v.how}`)
  }
}

export async function deleteStream(id: string, ctx: RevCtx) {
  await requireAdmin()
  const { error } = await createAdminClient().from('revenue_streams').delete().eq('id', id)
  if (error) throw new Error(error.message)
  rev(ctx)
}

/**
 * Rate di un lavoro a corpo. Sostituisce quelle esistenti: un piano di
 * fatturazione si rifà intero, non si somma a quello vecchio.
 *
 * `mode` 'even' divide in parti uguali su `count` mesi, 'percent' segue le
 * percentuali date (40/30/30). In entrambi i casi l'ultima rata assorbe
 * l'arrotondamento, così la somma fa esattamente il totale del contratto.
 */
export async function generateInstallments(streamId: string, spec: ScheduleSpec, ctx: RevCtx) {
  await requireAdmin()
  const admin = createAdminClient()

  const { data: s, error: e0 } = await admin.from('revenue_streams')
    .select('amount, billing').eq('id', streamId).single()
  if (e0) throw new Error(e0.message)
  if (s.billing !== 'one_off') throw new Error('Le rate valgono solo sui lavori a corpo')

  const drafts = buildSchedule(Number(s.amount), spec)
  if (!drafts.length) throw new Error('Piano vuoto: controlla le percentuali')

  /* §209 — un piano di fatturazione si rifà intero, e le righe già materializzate
     dalle rate vecchie devono sparire con loro: `installment_id` è SET NULL,
     quindi resterebbero nel mese come ricavo senza contratto, sommate a quelle
     nuove. Il mese fatturerebbe due volte lo stesso lavoro. */
  const { data: old } = await admin.from('revenue_installments')
    .select('id').eq('stream_id', streamId)
  await dropInstallmentLines(((old ?? []) as { id: string }[]).map(i => i.id))

  const { error: eDel } = await admin.from('revenue_installments').delete().eq('stream_id', streamId)
  if (eDel) throw new Error(eDel.message)

  const { error } = await admin.from('revenue_installments').insert(
    drafts.map((d, i) => ({ stream_id: streamId, ...d, sort_order: i * 10 })),
  )
  if (error) throw new Error(error.message)
  rev(ctx)
  return drafts.length
}

/**
 * Una rata in più, a mano. I piani veri non stanno sempre in uno schema: un
 * cliente chiede di spostare un pezzo a gennaio e basta, e deve poterlo fare
 * senza rifare tutto il piano.
 */
export async function addInstallment(streamId: string, ctx: RevCtx) {
  await requireAdmin()
  const admin = createAdminClient()

  const { data: rows } = await admin.from('revenue_installments')
    .select('due_month, sort_order').eq('stream_id', streamId).order('due_month')
  const last = rows?.[rows.length - 1]
  const nextMonth = last
    ? shiftMonth(last.due_month.slice(0, 8) + '01', 1)
    : new Date().toISOString().slice(0, 8) + '01'

  const { error } = await admin.from('revenue_installments').insert({
    stream_id: streamId, due_month: nextMonth, label: 'Nuova rata', amount: 0,
    sort_order: ((last?.sort_order ?? 0) + 10),
  })
  if (error) throw new Error(error.message)
  rev(ctx)
}

export async function updateInstallment(
  id: string,
  patch: Partial<{ due_month: string; label: string | null; amount: number; invoiced: boolean; paid: boolean }>,
  ctx: RevCtx,
) {
  await requireAdmin()
  const { error } = await createAdminClient().from('revenue_installments').update(patch).eq('id', id)
  if (error) throw new Error(error.message)

  /* §209 — la riga del conto economico segue la rata. Spostare la scadenza e
     lasciare la riga dov'era sbaglia **due** mesi: quello che la perde continua
     a contarla, quello che la riceve non la vede. E sul digital sposta anche il
     margine, perché il subappalto si toglie dalla rata dello stesso mese. */
  const moved = patch.due_month ? await moveInstallmentLine(id) : null
  if (patch.amount !== undefined) await syncInstallmentAmount(id, patch.amount)

  rev(ctx)
  if (moved?.moved) revalidatePath(PL_PATH)
  return moved
}

export async function deleteInstallment(id: string, ctx: RevCtx) {
  await requireAdmin()
  // prima la riga del mese: il vincolo è SET NULL, e una riga senza più la sua
  // rata resterebbe a fatturare nel conto economico senza che nessuno la trovi
  await dropInstallmentLines([id])
  const { error } = await createAdminClient().from('revenue_installments').delete().eq('id', id)
  if (error) throw new Error(error.message)
  rev(ctx)
  revalidatePath(PL_PATH)
}

/**
 * §306 — Valida un accordo: da 'bozza' ad 'attivo'.
 *
 * Ogni contratto nasce in bozza, e la bozza **non entra mai** — non fa canone,
 * non genera righe nel mese, non conta nel valore venduto del lavoro (§186). È
 * la regola giusta, ma finché questo gesto esisteva solo per le manutenzioni in
 * attesa del loro progetto, un accordo scritto normalmente restava invisibile a
 * tutto l'economics **per sempre**: l'importo nella scheda, il conto economico
 * che non ne sapeva niente, e nessuno dei due che diceva perché.
 *
 * Il controllo sta qui e non nel database: validare un accordo è una decisione
 * commerciale, non un effetto collaterale della chiusura di un progetto.
 */
export async function activateStream(id: string, ctx: RevCtx) {
  await requireAdmin()
  const admin = createAdminClient()

  const { data: s, error } = await admin.from('revenue_streams')
    .select('activates_after_id, status, amount').eq('id', id).single()
  if (error) throw new Error(error.message)

  let parent: { label: string; status: StreamState } | null = null
  if (s.activates_after_id) {
    const { data: p } = await admin.from('revenue_streams')
      .select('status, label').eq('id', s.activates_after_id).single()
    if (p) parent = { label: String(p.label), status: String(p.status) as StreamState }
  }

  const v = canValidate({
    status: String(s.status) as StreamState, amount: Number(s.amount ?? 0), parent,
  })
  if (!v.can) throw new Error(`${v.why}. ${v.how}`)

  const { error: eUp } = await admin.from('revenue_streams')
    .update({ status: 'attivo', updated_at: new Date().toISOString() }).eq('id', id)
  if (eUp) throw new Error(eUp.message)
  rev(ctx)
}

/**
 * §306 — Riporta un accordo in bozza.
 *
 * Serve quando un accordo è stato validato per sbaglio, o quando il cliente si
 * tira indietro prima di pagare. Non serve — e non si può — per riscrivere la
 * storia: una rata **incassata** ha dei soldi dietro, e un mese **chiuso** ha
 * già distribuito i compensi calcolati su quel ricavo.
 *
 * Le rate già materializzate nel mese non bloccano, ma restano dove sono: chi
 * riporta in bozza le trova ancora lì, e va detto prima — o il mese continua a
 * fatturare un contratto che non è più venduto.
 */
export async function unvalidateStream(id: string, ctx: RevCtx): Promise<{ warn?: string }> {
  await requireAdmin()
  const admin = createAdminClient()

  const { data: s, error } = await admin.from('revenue_streams')
    .select('status, amount').eq('id', id).single()
  if (error) throw new Error(error.message)

  /* Quanto ha già prodotto: le righe di ricavo che portano una sua rata, e in
     quali mesi stanno. È la sola cosa che decide se si può tornare indietro. */
  const { data: inst } = await admin.from('revenue_installments').select('id').eq('stream_id', id)
  const ids = ((inst ?? []) as { id: string }[]).map(x => x.id)
  let materialized = 0, paid = 0, closedMonth: string | null = null
  if (ids.length) {
    const { data: lines } = await admin.from('pl_revenue_lines')
      .select('paid, month_id').in('installment_id', ids)
    const rows = (lines ?? []) as { paid: boolean; month_id: string }[]
    materialized = rows.length
    paid = rows.filter(r => r.paid).length
    if (rows.length) {
      const { data: months } = await admin.from('pl_months')
        .select('month, status').in('id', Array.from(new Set(rows.map(r => r.month_id))))
      const chiuso = ((months ?? []) as { month: string; status: string }[])
        .filter(m => m.status === 'chiuso').map(m => m.month).sort()[0]
      closedMonth = chiuso ? monthLabel(chiuso.slice(0, 10)).toLowerCase() : null
    }
  }

  const v = canUnvalidate({
    status: String(s.status) as StreamState, amount: Number(s.amount ?? 0),
    materialized, paid, closedMonth,
  })
  if (!v.can) throw new Error(`${v.why}. ${v.how}`)

  const { error: eUp } = await admin.from('revenue_streams')
    .update({ status: 'bozza', updated_at: new Date().toISOString() }).eq('id', id)
  if (eUp) throw new Error(eUp.message)
  rev(ctx)
  return v.warn ? { warn: v.warn } : {}
}

/** Prezzo di listino di un servizio: alimenta il default in fase di quotazione. */
export async function setServicePrice(id: string, price: number | null, unit: 'mese' | 'una_tantum') {
  await requireAdmin()
  const { error } = await createAdminClient().from('service_catalog')
    .update({ standard_price: price, price_unit: unit }).eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/impostazioni/catalogo')
}

export type { RevenueStream }

/* §531 — la ripartizione di un accordo su più progetti, nel ponte che il motore legge
   già (`revenue_stream_projects`). Si scelgono i progetti coperti; le quote sono
   percentuali e, se scritte, devono fare 100% su tutti i progetti scelti. Nessuna
   quota = parti uguali. Un solo progetto = l'accordo sta lì per intero. */
/** I progetti di un cliente (non eliminati): per scegliere quale collegare a un accordo. */
/** gli id del gruppo fiscale di un cliente: il capofila e i collegati (lui solo, se non è collegato a nessuno) */
async function idGruppo(db: ReturnType<typeof createAdminClient>, clientId: string): Promise<string[]> {
  const { data, error } = await db.from('clients').select('id, fiscal_parent_id')
  // senza la colonna (migration non applicata) il gruppo è il cliente stesso: com'era
  if (error) return [clientId]
  return gruppoDi(clientId, (data ?? []) as { id: string; fiscal_parent_id: string | null }[])
}

export async function progettiDelCliente(clientId: string): Promise<{ id: string; name: string; status: string | null }[]> {
  await requireAdmin()
  if (!/^[0-9a-f-]{36}$/i.test(clientId)) return []
  /* §585 — un accordo può coprire i progetti di tutti i clienti che condividono l'anagrafica fiscale
     (Sartoria Condotti e Condotti & Co): si offrono i progetti dell'intero gruppo. */
  const gruppo = await idGruppo(createAdminClient(), clientId)
  const { data, error } = await createAdminClient().from('projects').select('id, name, status').in('client_id', gruppo).is('deleted_at', null).order('name')
  return error ? [] : ((data ?? []) as { id: string; name: string; status: string | null }[])
}

export async function leggiRipartizione(streamId: string): Promise<{ project_id: string; percent: number | null }[]> {
  await requireAdmin()
  const { data, error } = await createAdminClient().from('revenue_stream_projects').select('project_id, share_pct').eq('stream_id', streamId)
  if (error) return []
  return ((data ?? []) as { project_id: string; share_pct: number | string | null }[])
    .map(r => ({ project_id: r.project_id, percent: r.share_pct === null ? null : Math.round(Number(r.share_pct) * 10000) / 100 }))
}

export async function salvaRipartizione(streamId: string, scelte: { project_id: string; percent: number | null }[], ctx: RevCtx) {
  await requireAdmin()
  const uuidOk = (v: string) => /^[0-9a-f-]{36}$/i.test(v)
  if (!uuidOk(streamId)) throw new Error('Accordo non valido')
  if (!scelte.length) throw new Error('Scegli almeno un progetto')
  if (scelte.some(q => !uuidOk(q.project_id))) throw new Error('Progetto non valido')
  if (new Set(scelte.map(q => q.project_id)).size !== scelte.length) throw new Error('Un progetto compare due volte')
  const scritte = scelte.filter(q => q.percent !== null)
  if (scritte.length && scritte.length !== scelte.length) throw new Error('Scrivi la quota di tutti i progetti scelti, o di nessuno (parti uguali)')
  if (scritte.some(q => !Number.isFinite(q.percent) || (q.percent as number) < 0 || (q.percent as number) > 100)) throw new Error('Quota non valida')
  if (scritte.length && Math.abs(scritte.reduce((t, q) => t + (q.percent as number), 0) - 100) > 0.51) throw new Error('Le quote devono fare 100%')
  await applicaCopertura(createAdminClient(), streamId, scelte)
  rev(ctx)
}


type Db = ReturnType<typeof createAdminClient>
type Scelta = { project_id: string; percent: number | null }

/* La copertura si scrive in un posto solo: un progetto → `project_id` e il ponte
   vuoto; più progetti → il ponte, e `project_id` resta uno dei coperti (il primo se
   quello di prima è uscito). Senza questo i due campi si contraddicevano e il
   motore leggeva uno, il margine l'altro. */
async function applicaCopertura(db: Db, streamId: string, scelte: Scelta[]) {
  const { data: cur } = await db.from('revenue_streams').select('project_id').eq('id', streamId).maybeSingle()
  const del = await db.from('revenue_stream_projects').delete().eq('stream_id', streamId)
  if (del.error) throw new Error('Salvataggio non riuscito')
  if (scelte.length > 1) {
    const ins = await db.from('revenue_stream_projects').insert(scelte.map(q => ({
      stream_id: streamId, project_id: q.project_id,
      share_pct: q.percent !== null ? Math.round(q.percent * 100) / 10000 : null,
    })) as never)
    if (ins.error) throw new Error(ins.error.message)
  }
  const principale = scelte.some(q => q.project_id === cur?.project_id) ? cur?.project_id : scelte[0].project_id
  if (principale !== cur?.project_id) {
    const up = await db.from('revenue_streams').update({ project_id: principale, updated_at: new Date().toISOString() }).eq('id', streamId)
    if (up.error) throw new Error(up.error.message)
  }
}

/**
 * Il contrario di «collega»: il progetto esce dall'accordo. Non si tocca il prezzo di nessun altro:
 * se il progetto aveva una quota > 0 e le altre sono scritte, le quote andrebbero rifatte e lo chiede
 * (Dettagli → Ripartizione). L'ultimo progetto di un accordo non si scollega: l'accordo resterebbe orfano.
 */
export async function scollegaProgettoAccordo(projectId: string, streamId: string) {
  const uid = await requireAdmin()
  const uuidOk = (v: string) => /^[0-9a-f-]{36}$/i.test(v)
  if (!uuidOk(projectId) || !uuidOk(streamId)) throw new Error('Riferimento non valido')
  const db = createActorClient(uid)
  const [{ data: s }, { data: bridge }] = await Promise.all([
    db.from('revenue_streams').select('client_id, project_id').eq('id', streamId).maybeSingle(),
    db.from('revenue_stream_projects').select('project_id, share_pct').eq('stream_id', streamId),
  ])
  if (!s) throw new Error('Accordo non trovato')
  const cur = (bridge ?? []) as { project_id: string; share_pct: number | string | null }[]
  const coperti = cur.length > 1 ? cur.map(r => r.project_id) : s.project_id ? [s.project_id] : []
  if (!coperti.includes(projectId)) throw new Error('Il progetto non è collegato a questo accordo')
  if (coperti.length < 2) throw new Error('È l\'unico progetto dell\'accordo: per toglierlo sposta o elimina l\'accordo')
  const quota = (id: string) => { const v = cur.find(r => r.project_id === id)?.share_pct; return v == null ? null : Number(v) }
  const restano = coperti.filter(id => id !== projectId)
  const scritte = cur.some(r => r.share_pct !== null)
  if (scritte && (quota(projectId) ?? 0) > 0) throw new Error('Il progetto ha una quota del prezzo: rifai le quote in Dettagli → Ripartizione prima di scollegarlo')
  await applicaCopertura(db, streamId, restano.map(id => ({ project_id: id, percent: scritte && quota(id) !== null ? Math.round((quota(id) as number) * 10000) / 100 : null })))
  rev({ projectId, clientId: s.client_id })
  return { progetti: restano.length }
}

export type AccordoDelCliente = {
  id: string; label: string; billing: 'recurring' | 'one_off'; amount: number; status: string
  projects: { id: string; name: string; percent: number | null }[]
}

/** Gli accordi del cliente che un progetto nuovo può raggiungere (non i conclusi), con i progetti già coperti. */
export async function accordiDelCliente(clientId: string): Promise<AccordoDelCliente[]> {
  await requireAdmin()
  if (!/^[0-9a-f-]{36}$/i.test(clientId)) return []
  const db = createAdminClient()
  const { data: streams } = await db.from('revenue_streams')
    .select('id, label, billing, amount, status, project_id')
    .eq('client_id', clientId).neq('status', 'concluso').order('created_at')
  const list = (streams ?? []) as { id: string; label: string; billing: 'recurring' | 'one_off'; amount: number | string; status: string; project_id: string | null }[]
  if (!list.length) return []
  const { data: bridge } = await db.from('revenue_stream_projects')
    .select('stream_id, project_id, share_pct').in('stream_id', list.map(s => s.id))
  const rows = (bridge ?? []) as { stream_id: string; project_id: string; share_pct: number | string | null }[]
  const ids = Array.from(new Set([...rows.map(r => r.project_id), ...list.map(s => s.project_id).filter((x): x is string => !!x)]))
  const names = new Map<string, string>()
  if (ids.length) {
    const { data: ps } = await db.from('projects').select('id, name').in('id', ids)
    for (const p of (ps ?? []) as { id: string; name: string }[]) names.set(p.id, p.name)
  }
  return list.map(s => {
    const own = rows.filter(r => r.stream_id === s.id)
    const projects = own.length > 1
      ? own.map(r => ({ id: r.project_id, name: names.get(r.project_id) ?? 'Progetto', percent: r.share_pct === null ? null : Math.round(Number(r.share_pct) * 10000) / 100 }))
      : s.project_id ? [{ id: s.project_id, name: names.get(s.project_id) ?? 'Progetto', percent: null }] : []
    return { id: s.id, label: s.label, billing: s.billing, amount: Number(s.amount), status: s.status, projects }
  })
}

/**
 * Un progetto rientra in un accordo che il cliente ha già.
 *
 * Senza `quote` le parti sono uguali; ma se l'accordo ha già quote scritte, aggiungere
 * un progetto le farebbe sballare e il motore le rifiuterebbe (§531): in quel caso le
 * quote di tutti vanno dichiarate. Il progetto e l'accordo devono essere dello stesso cliente.
 */
export async function collegaProgettoAccordo(projectId: string, streamId: string, quote?: Scelta[], incluso = false) {
  const uid = await requireAdmin()
  const uuidOk = (v: string) => /^[0-9a-f-]{36}$/i.test(v)
  if (!uuidOk(projectId) || !uuidOk(streamId)) throw new Error('Riferimento non valido')
  const db = createActorClient(uid)
  const [{ data: p }, { data: s }] = await Promise.all([
    db.from('projects').select('client_id').eq('id', projectId).maybeSingle(),
    db.from('revenue_streams').select('client_id, project_id').eq('id', streamId).maybeSingle(),
  ])
  if (!p?.client_id || !s?.client_id) throw new Error('Il progetto e l\'accordo devono essere dello stesso cliente')
  // §585 — «stesso cliente» vuol dire stessa anagrafica fiscale: i progetti di un cliente collegato valgono
  if (!(await idGruppo(createAdminClient(), s.client_id as string)).includes(p.client_id as string)) throw new Error('Il progetto e l\'accordo devono essere dello stesso cliente o di clienti con la stessa anagrafica fiscale')

  const { data: bridge } = await db.from('revenue_stream_projects').select('project_id, share_pct').eq('stream_id', streamId)
  const cur = (bridge ?? []) as { project_id: string; share_pct: number | string | null }[]
  const esistenti = cur.length > 1 ? cur.map(r => r.project_id) : s?.project_id ? [s.project_id] : []
  const tutti = esistenti.includes(projectId) ? esistenti : [...esistenti, projectId]

  let scelte: Scelta[]
  if (quote?.length) {
    if (quote.length !== tutti.length || tutti.some(id => !quote.some(q => q.project_id === id))) throw new Error('Le quote devono coprire tutti i progetti dell\'accordo')
    const scritte = quote.filter(q => q.percent !== null)
    if (scritte.length !== quote.length || Math.abs(quote.reduce((t, q) => t + (q.percent as number), 0) - 100) > 0.51) throw new Error('Le quote devono fare 100%')
    scelte = quote
  } else if (incluso) {
    // incluso nel pacchetto: il prezzo resta ai progetti già coperti, il nuovo entra con quota 0
    const scritte = cur.length > 1 && cur.every(r => r.share_pct !== null)
    const base = esistenti.filter(id => id !== projectId)
    if (!base.length) throw new Error('L\'accordo non ha un progetto a cui lasciare il prezzo')
    const pct = (id: string, i: number) => scritte ? Math.round(Number(cur.find(r => r.project_id === id)?.share_pct ?? 0) * 10000) / 100
      : i === base.length - 1 ? Math.round((100 - Math.floor(10000 / base.length) / 100 * (base.length - 1)) * 100) / 100 : Math.floor(10000 / base.length) / 100
    scelte = [...base.map((project_id, i) => ({ project_id, percent: pct(project_id, i) })), { project_id: projectId, percent: 0 }]
  } else {
    if (cur.some(r => r.share_pct !== null)) throw new Error('L\'accordo ha quote scritte: indica la quota di ogni progetto')
    scelte = tutti.map(project_id => ({ project_id, percent: null }))
  }
  await applicaCopertura(db, streamId, scelte)
  rev({ projectId, clientId: p.client_id })
  return { progetti: tutti.length }
}
