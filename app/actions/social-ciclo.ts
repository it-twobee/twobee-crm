'use server'

import { revalidatePath } from 'next/cache'
import { createActorClient, createAdminClient } from '@/lib/supabase/admin'
import { requireBrand, requireCliente, requireSocial, requireSocialGestione, requireSocialSperimentale } from '@/lib/social-ped-server'
import { giornoValido, meseValido, nomeMese } from '@/lib/social-ped'
import { NOME_ADV, NOME_PASSO, STATI_ADV, linkReference, mancaAdv, nomeStato, periodoValido, statiDi, type PassoCiclo, type StatoPasso } from '@/lib/social-ciclo'
import { isStorageUuid } from '@/lib/storage/access'

/* §515 — reference, ciclo del mese e richieste ADV. Reference e conferme le
   scrive chi segue il cliente (o coordina); le richieste ADV le apre e le
   corregge chi coordina, e la SMM ne cambia lo stato. */
type Esito = { ok: true } | { ok: false; errore: string }
class Rifiuto extends Error {}

async function prova(fn: () => Promise<void>): Promise<Esito> {
  try {
    await fn()
    revalidatePath('/social'); revalidatePath('/workspace/social'); revalidatePath('/smm')
    return { ok: true }
  } catch (e) {
    const m = (e as Error).message
    // i rifiuti nostri e quelli delle guardie si dicono; il resto resta nei log
    if (e instanceof Rifiuto || /assegnato|Riservato|Accesso|Brand non disponibile/.test(m)) return { ok: false, errore: m }
    console.error('Social ciclo', m)
    return { ok: false, errore: 'Operazione non riuscita. Riprova.' }
  }
}
function controlla(r: { error: { code?: string; message: string } | null }) {
  if (!r.error) return
  if (['42P01', 'PGRST205'].includes(r.error.code ?? '')) throw new Rifiuto('Da attivare: manca la migration sul database')
  throw new Error(r.error.message)
}
const uuid = (v: unknown) => { if (!isStorageUuid(v)) throw new Rifiuto('Richiesta non valida'); return v as string }
const mese = (m: unknown) => { if (!meseValido(m)) throw new Rifiuto('Mese non valido'); return `${m}-01` }
const giorno = (g: unknown) => { if (!g) return null; if (!giornoValido(g)) throw new Rifiuto('Data non valida'); return g as string }
const testo = (v: unknown, max: number, nome: string) => {
  const t = typeof v === 'string' ? v.trim() : ''
  if (t.length > max) throw new Rifiuto(`${nome}: al massimo ${max} caratteri`)
  return t
}
async function scrittore(clientId: unknown) {
  const chi = await requireCliente(uuid(clientId))
  if (chi.capacita.sola_lettura) throw new Rifiuto('Accesso in sola lettura')
  return { chi, db: createActorClient(chi.userId) }
}
async function registro(db: ReturnType<typeof createActorClient>, client: string, period: string, frase: string, attore: string) {
  controlla(await db.from('social_cycle_log').insert({ client_id: client, period, testo: frase.slice(0, 2000), actor_id: attore }))
}

export async function aggiungiReference(projectId: string, v: { url: string; titolo: string; nota: string }) {
  return prova(async () => {
    const chi = await requireBrand(uuid(projectId))
    if (chi.capacita.sola_lettura) throw new Rifiuto('Accesso in sola lettura')
    let url: string
    try { url = linkReference(v?.url) } catch (e) { throw new Rifiuto((e as Error).message) }
    const titolo = testo(v.titolo, 160, 'Titolo') || new URL(url).hostname.replace(/^www\./, '')
    controlla(await createActorClient(chi.userId).from('social_references').insert({ project_id: projectId, url, title: titolo, note: testo(v.nota, 1000, 'Nota'), author_id: chi.userId }))
  })
}

export async function togliReference(id: string) {
  return prova(async () => {
    await requireSocial() // prima chi sei, poi si legge
    const r = await createAdminClient().from('social_references').select('project_id, author_id').eq('id', uuid(id)).maybeSingle()
    controlla(r)
    if (!r.data) throw new Rifiuto('Questa reference non c’è più')
    const chi = await requireBrand(r.data.project_id as string)
    if (chi.capacita.sola_lettura || (!chi.capacita.gestione && r.data.author_id !== chi.userId)) throw new Rifiuto('La toglie chi l’ha aggiunta, un admin o un manager')
    controlla(await createActorClient(chi.userId).from('social_references').delete().eq('id', id))
  })
}

export async function salvaPeriodo(clientId: string, periodo: string, dal: string | null, al: string | null) {
  return prova(async () => {
    await requireSocialSperimentale()
    const { chi, db } = await scrittore(clientId)
    const p = mese(periodo), inizio = giorno(dal), fine = giorno(al)
    const no = periodoValido(inizio, fine)
    if (no) throw new Rifiuto(no)
    controlla(await db.from('social_cycles').upsert({ client_id: clientId, period: p, start_date: inizio, end_date: fine, updated_by: chi.userId, updated_at: new Date().toISOString() }))
    await registro(db, clientId, p, inizio ? `Periodo di ${nomeMese(periodo)}: dal ${inizio} al ${fine}` : `Periodo di ${nomeMese(periodo)} tolto`, chi.userId)
  })
}

export async function salvaPasso(clientId: string, periodo: string, passo: PassoCiclo, v: { stato: StatoPasso; data: string | null; nota: string }) {
  return prova(async () => {
    await requireSocialSperimentale()
    if (!['script', 'shooting', 'pubblicazione'].includes(passo)) throw new Rifiuto('Il PED si aggiorna dalla sua scheda')
    if (!(statiDi(passo) as readonly string[]).includes(v?.stato)) throw new Rifiuto('Stato non valido')
    const { chi, db } = await scrittore(clientId)
    const p = mese(periodo)
    const prima = await db.from('social_cycle_checks').select('status, waiting_since').eq('client_id', clientId).eq('period', p).eq('step', passo).maybeSingle()
    controlla(prima)
    // l'attesa si conta da quando è cominciata, non dall'ultima correzione di una nota
    const attesa = v.stato !== 'attesa' ? null : prima.data?.status === 'attesa' ? prima.data.waiting_since : new Date().toISOString()
    controlla(await db.from('social_cycle_checks').upsert({
      client_id: clientId, period: p, step: passo, status: v.stato, day: giorno(v.data), note: testo(v.nota, 1000, 'Nota'),
      waiting_since: attesa, updated_by: chi.userId, updated_at: new Date().toISOString(),
    }))
    if ((prima.data?.status ?? 'da_fare') !== v.stato) await registro(db, clientId, p, `${NOME_PASSO[passo]}: ${nomeStato(passo, v.stato)}`, chi.userId)
  })
}

export type DatiAdv = { hook: string; promo: string; cta: string; nota: string; entro: string | null }
function campiAdv(v: DatiAdv) {
  const b = { hook: testo(v?.hook, 1000, 'Hook'), promo: testo(v?.promo, 2000, 'Idea promo'), cta: testo(v?.cta, 500, 'CTA') }
  const manca = mancaAdv(b)
  if (manca.length) throw new Rifiuto(`Completa: ${manca.join(', ')}`)
  return { ...b, note: testo(v.nota, 2000, 'Note'), due_date: giorno(v.entro) }
}

export async function richiediAdv(clientId: string, periodo: string, v: DatiAdv) {
  return prova(async () => {
    await requireSocialSperimentale()
    const chi = await requireSocialGestione()
    const db = createActorClient(chi.userId), p = mese(periodo), campi = campiAdv(v)
    controlla(await db.from('social_adv').insert({ client_id: uuid(clientId), period: p, ...campi, requested_by: chi.userId, updated_by: chi.userId }))
    await registro(db, clientId, p, `Richiesta ADV: ${campi.hook.slice(0, 80)}`, chi.userId)
    // la SMM del cliente lo viene a sapere dalla campanella
    const a = await db.from('social_assignments').select('smm_id, profiles:smm_id(app_role)').eq('client_id', clientId).maybeSingle()
    const smm = a.data as unknown as { smm_id: string | null; profiles: { app_role: string | null } | null } | null
    if (!smm?.smm_id || smm.smm_id === chi.userId) return
    const casa = smm.profiles?.app_role === 'smm' ? '/smm' : ['super_admin', 'founder', 'admin'].includes(smm.profiles?.app_role ?? '') ? '/social' : '/workspace/social'
    const n = await db.from('notifications').insert({
      user_id: smm.smm_id, profile_id: smm.smm_id, type: 'task_assigned', title: 'Nuova richiesta di video ADV', body: campi.hook.slice(0, 140),
      link: `${casa}?vista=ciclo&mese=${periodo}&scheda=${clientId}`,
    })
    if (n.error) console.error('Social: notifica ADV non mandata', n.error.message)
  })
}

export async function aggiornaAdv(id: string, v: { stato?: string; dati?: DatiAdv }) {
  return prova(async () => {
    await requireSocialSperimentale()
    await requireSocial() // prima chi sei, poi si legge
    const r = await createAdminClient().from('social_adv').select('client_id, period').eq('id', uuid(id)).maybeSingle()
    controlla(r)
    if (!r.data) throw new Rifiuto('Questa richiesta non c’è più')
    const { chi, db } = await scrittore(r.data.client_id)
    const patch: Record<string, unknown> = { updated_by: chi.userId, updated_at: new Date().toISOString() }
    if (v?.dati) {
      if (!chi.capacita.gestione) throw new Rifiuto('Il brief ADV lo corregge chi coordina')
      Object.assign(patch, campiAdv(v.dati))
    }
    if (v?.stato) {
      if (!(STATI_ADV as readonly string[]).includes(v.stato)) throw new Rifiuto('Stato non valido')
      if (v.stato === 'annullata' && !chi.capacita.gestione) throw new Rifiuto('Annulla chi coordina')
      patch.status = v.stato
    }
    controlla(await db.from('social_adv').update(patch).eq('id', id))
    if (v?.stato) await registro(db, r.data.client_id as string, r.data.period as string, `Richiesta ADV: ${NOME_ADV[v.stato as typeof STATI_ADV[number]]}`, chi.userId)
  })
}
