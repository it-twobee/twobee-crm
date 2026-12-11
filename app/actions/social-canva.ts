'use server'

import { revalidatePath } from 'next/cache'
import { createActorClient, createAdminClient } from '@/lib/supabase/admin'
import { requireCliente } from '@/lib/social-ped-server'
import { linkReference } from '@/lib/social-ciclo'
import { isStorageUuid } from '@/lib/storage/access'

/* §583 — la cartella «Canva» di un cliente: link, non file. Lo scrive e lo legge chi segue il cliente
   (requireCliente rilegge assegnazione e ruolo a ogni chiamata, §329); toglie chi l'ha aggiunto o chi coordina. */
export const TIPI_CANVA = ['ped', 'template', 'brand_kit', 'altro'] as const
export type LinkCanva = { id: string; kind: typeof TIPI_CANVA[number]; title: string; url: string; author_id: string | null; created_at: string }
type Esito = { ok: true } | { ok: false; errore: string }

const uuid = (v: unknown) => { if (!isStorageUuid(v)) throw new Error('Richiesta non valida'); return v as string }
const ko = (e: unknown): { ok: false; errore: string } => ({ ok: false, errore: (e as Error).message.startsWith('Da attivare') || /assegnato|Riservato|Accesso|non valid|Incolla|Titolo|sola lettura|chi l/.test((e as Error).message) ? (e as Error).message : 'Operazione non riuscita. Riprova.' })
const manca = (r: { error: { code?: string; message: string } | null }) => {
  if (!r.error) return
  if (['42P01', 'PGRST205'].includes(r.error.code ?? '')) throw new Error('Da attivare: manca la migration sul database')
  throw new Error(r.error.message)
}

export async function elencoCanva(clientId: string): Promise<{ ok: true; link: LinkCanva[] } | { ok: false; errore: string }> {
  try {
    await requireCliente(uuid(clientId))
    const r = await createAdminClient().from('social_canva_links').select('id, kind, title, url, author_id, created_at').eq('client_id', clientId).order('created_at', { ascending: false })
    manca(r)
    return { ok: true, link: (r.data ?? []) as LinkCanva[] }
  } catch (e) { return ko(e) }
}

export async function aggiungiCanva(clientId: string, v: { kind: string; title: string; url: string }): Promise<Esito> {
  try {
    const chi = await requireCliente(uuid(clientId))
    if (chi.capacita.sola_lettura) throw new Error('Accesso in sola lettura')
    if (!TIPI_CANVA.includes(v?.kind as never)) throw new Error('Tipo non valido')
    const url = linkReference(v.url)
    const title = (typeof v.title === 'string' ? v.title.trim() : '') || new URL(url).hostname.replace(/^www\./, '')
    if (title.length > 160) throw new Error('Titolo: al massimo 160 caratteri')
    manca(await createActorClient(chi.userId).from('social_canva_links').insert({ client_id: clientId, kind: v.kind, title, url, author_id: chi.userId }))
    revalidatePath('/smm/documenti')
    return { ok: true }
  } catch (e) { return ko(e) }
}

export async function togliCanva(id: string): Promise<Esito> {
  try {
    const r = await createAdminClient().from('social_canva_links').select('client_id, author_id').eq('id', uuid(id)).maybeSingle()
    manca(r)
    if (!r.data) throw new Error('Questo link non c’è più')
    const chi = await requireCliente(r.data.client_id as string)
    if (chi.capacita.sola_lettura || (!chi.capacita.gestione && r.data.author_id !== chi.userId)) throw new Error('Lo toglie chi l’ha aggiunto, un admin o un manager')
    manca(await createActorClient(chi.userId).from('social_canva_links').delete().eq('id', id))
    revalidatePath('/smm/documenti')
    return { ok: true }
  } catch (e) { return ko(e) }
}
