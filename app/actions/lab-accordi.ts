'use server'

import { revalidatePath } from 'next/cache'
import { requireEconomicsAdmin } from '@/lib/economics-guard'
import { requireLabAdmin } from '@/lib/lab-guard'
import { createActorClient, createAdminClient } from '@/lib/supabase/admin'
import { salvaRipartizione, updateStream } from '@/app/actions/revenue'
import { cleanIds, cleanPatch, isIsoDate, isUuid } from '@/lib/lab-deals-view'

/* §561 — Accordi nel Lab: le scritture della seconda vista («Per progetto») e della modifica di un accordo.
   Non c'è una regola nuova: ogni gesto passa dalle azioni di Economics (`updateStream`, `salvaRipartizione`), che
   hanno già le loro barriere (stato dell'accordo, quote al 100%, allineamento delle righe dei mesi aperti). Qui si
   aggiunge solo ciò che serve a farle girare su più elementi: i permessi (super admin del Lab **e** dominio
   economico), la validazione degli ingressi e il resoconto elemento per elemento — una massiva che si ferma al
   primo errore lascia metà dei progetti cambiati senza dirlo. */
type Esito = { ok: true; fatti: number; saltati: { id: string; errore: string }[] } | { ok: false; errore: string }
const ricarica = () => { revalidatePath('/lab/accordi'); revalidatePath('/lab/progetti'); revalidatePath('/economics') }
const messaggio = (e: unknown) => e instanceof Error ? e.message : 'Operazione non riuscita'

async function applica(ids: string[], patch: ReturnType<typeof cleanPatch> & object): Promise<Esito> {
  const db = createAdminClient()
  const { data, error } = await db.from('revenue_streams').select('id, client_id, project_id').in('id', ids)
  if (error) return { ok: false, errore: 'Accordi non disponibili. Riprova.' }
  const noti = new Map((data ?? []).map(r => [String(r.id), r as { id: string; client_id: string | null; project_id: string | null }]))
  const saltati: { id: string; errore: string }[] = []
  let fatti = 0
  for (const id of ids) {
    const s = noti.get(id)
    if (!s) { saltati.push({ id, errore: 'Accordo non trovato' }); continue }
    try { await updateStream(id, patch, { clientId: s.client_id, projectId: s.project_id }); fatti++ }
    catch (e) { saltati.push({ id, errore: messaggio(e) }) }
  }
  ricarica()
  return { ok: true, fatti, saltati }
}

/** Un accordo: stato, avvio, fine, importo. */
export async function salvaAccordoLab(id: string, patch: unknown): Promise<Esito> {
  try {
    await requireLabAdmin(); await requireEconomicsAdmin()
    if (!isUuid(id)) return { ok: false, errore: 'Accordo non valido' }
    const p = cleanPatch(patch, { amount: true })
    if (typeof p === 'string') return { ok: false, errore: p }
    return await applica([id], p)
  } catch (e) { return { ok: false, errore: messaggio(e) } }
}

/** Più accordi insieme: stato e date, mai l'importo. */
export async function salvaAccordiMassivo(ids: unknown, patch: unknown): Promise<Esito> {
  try {
    await requireLabAdmin(); await requireEconomicsAdmin()
    const lista = cleanIds(ids)
    if (typeof lista === 'string') return { ok: false, errore: lista }
    const p = cleanPatch(patch, { amount: false })
    if (typeof p === 'string') return { ok: false, errore: p }
    return await applica(lista, p)
  } catch (e) { return { ok: false, errore: messaggio(e) } }
}

/** La partenza ufficiale di uno o più progetti (`projects.start_date`). */
export async function avvioProgetti(projectIds: unknown, data: unknown): Promise<Esito> {
  try {
    const uid = await requireLabAdmin(); await requireEconomicsAdmin()
    const lista = cleanIds(projectIds)
    if (typeof lista === 'string') return { ok: false, errore: lista }
    if (data !== null && !isIsoDate(data)) return { ok: false, errore: 'Data di avvio non valida' }
    const db = createActorClient(uid)
    const { data: righe, error } = await db.from('projects').update({ start_date: data }).in('id', lista).is('deleted_at', null).select('id')
    if (error) return { ok: false, errore: 'Salvataggio non riuscito. Riprova.' }
    const fatti = new Set((righe ?? []).map(r => String(r.id)))
    ricarica(); revalidatePath('/progetti')
    return { ok: true, fatti: fatti.size, saltati: lista.filter(id => !fatti.has(id)).map(id => ({ id, errore: 'Progetto non trovato o archiviato' })) }
  } catch (e) { return { ok: false, errore: messaggio(e) } }
}

/** I progetti coperti da un accordo (il pacchetto). Quote in % o, se assenti, parti uguali. */
export async function pacchettoAccordo(streamId: unknown, scelte: unknown): Promise<Esito> {
  try {
    await requireLabAdmin(); await requireEconomicsAdmin()
    if (!isUuid(streamId)) return { ok: false, errore: 'Accordo non valido' }
    if (!Array.isArray(scelte)) return { ok: false, errore: 'Scegli almeno un progetto' }
    const pulite = scelte.map(s => ({ project_id: String((s as { project_id?: unknown })?.project_id ?? ''), percent: (s as { percent?: unknown })?.percent == null ? null : Number((s as { percent: unknown }).percent) }))
    if (pulite.length > 100 || pulite.some(s => !isUuid(s.project_id))) return { ok: false, errore: 'Selezione non valida' }
    const db = createAdminClient()
    const { data: s } = await db.from('revenue_streams').select('client_id, project_id').eq('id', streamId).maybeSingle()
    if (!s) return { ok: false, errore: 'Accordo non trovato' }
    const ctx = { clientId: s.client_id as string | null, projectId: s.project_id as string | null }
    await salvaRipartizione(streamId, pulite, ctx)
    /* §531 — con un solo progetto, `coveredProjects` torna a leggere `project_id`: deve coincidere con la scelta.
       Con più progetti, il principale resta quello scritto purché sia fra i coperti. */
    const ids = pulite.map(p => p.project_id)
    if (!ctx.projectId || !ids.includes(ctx.projectId)) await updateStream(streamId, { project_id: ids[0] }, ctx)
    ricarica()
    return { ok: true, fatti: ids.length, saltati: [] }
  } catch (e) { return { ok: false, errore: messaggio(e) } }
}
