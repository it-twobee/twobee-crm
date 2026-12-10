'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireDealAccess } from '@/lib/sales-guard'
import { uuid } from '@/lib/sales'
import { buildObjectKey, deleteObject, putObject } from '@/lib/storage/s3'

/**
 * §581 — le proposte economiche in PDF sulla scheda del lead.
 *
 * Chi richiama deve vedere **cosa è stato proposto e a che prezzo**: il preventivo si mostra in call
 * e prima non restava da nessuna parte. Solo PDF, controllato sui primi byte e non sul nome, con un
 * tetto: un file `'use server'` è un endpoint (§329) e il nome lo scrive chi chiama.
 */
export type Proposta = { id: string; nome: string; dimensione: number; nota: string | null; caricata: string; autore: string | null }
const MAX = 15 * 1024 * 1024

export async function elencoProposte(dealId: string): Promise<{ proposte: Proposta[]; mancaMigration?: boolean }> {
  await requireDealAccess(dealId)
  const db = createAdminClient()
  const { data, error } = await db.from('sales_proposals').select('id,file_name,size_bytes,note,created_at,uploaded_by')
    .eq('deal_id', dealId).order('created_at', { ascending: false })
  if (error) {
    if (['42P01', 'PGRST205'].includes(error.code ?? '')) return { proposte: [], mancaMigration: true }
    throw new Error('Proposte non leggibili')
  }
  const ids = Array.from(new Set((data ?? []).map(r => r.uploaded_by as string | null).filter((x): x is string => !!x)))
  const { data: pr } = ids.length ? await db.from('profiles').select('id,full_name').in('id', ids) : { data: [] as { id: string; full_name: string | null }[] }
  const nome = new Map((pr ?? []).map(p => [p.id as string, p.full_name as string | null]))
  return {
    proposte: (data ?? []).map(r => ({
      id: r.id as string, nome: r.file_name as string, dimensione: r.size_bytes as number, nota: (r.note as string | null) ?? null,
      caricata: r.created_at as string, autore: r.uploaded_by ? nome.get(r.uploaded_by as string) ?? null : null,
    })),
  }
}

export async function caricaProposta(dealId: string, formData: FormData): Promise<{ ok: true } | { ok: false; errore: string }> {
  try {
    const { actor } = await requireDealAccess(dealId)
    const file = formData.get('file')
    if (!(file instanceof File) || file.size === 0) return { ok: false, errore: 'Scegli un file PDF' }
    if (file.size > MAX) return { ok: false, errore: 'Il PDF supera i 15 MB' }
    const buf = Buffer.from(await file.arrayBuffer())
    if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') return { ok: false, errore: 'Il file non è un PDF' }
    const nota = String(formData.get('nota') ?? '').trim().slice(0, 500) || null
    const nome = file.name.split(/[\\/]/).pop()!.slice(-200) || 'proposta.pdf'
    const chiave = buildObjectKey('misc', nome, `vendite_${dealId}`)
    await putObject(chiave, buf, 'application/pdf')
    const { error } = await createAdminClient().from('sales_proposals').insert({
      deal_id: dealId, file_key: chiave, file_name: nome, size_bytes: buf.length, note: nota, uploaded_by: actor,
    })
    if (error) {
      try { await deleteObject(chiave) } catch { /* il file orfano non apre niente: nessuna riga lo cita */ }
      return { ok: false, errore: ['42P01', 'PGRST205'].includes(error.code ?? '') ? 'Manca la migration delle proposte sul database' : 'Salvataggio non riuscito' }
    }
    revalidatePath('/vendite', 'layout')
    return { ok: true }
  } catch (e) { return { ok: false, errore: e instanceof Error ? e.message : 'Caricamento non riuscito' } }
}

export async function eliminaProposta(id: string): Promise<{ ok: true } | { ok: false; errore: string }> {
  try {
    uuid(id)
    const db = createAdminClient()
    const { data: riga } = await db.from('sales_proposals').select('deal_id,file_key').eq('id', id).maybeSingle()
    if (!riga) return { ok: false, errore: 'Proposta non trovata' }
    await requireDealAccess(riga.deal_id)
    const { error } = await db.from('sales_proposals').delete().eq('id', id)
    if (error) return { ok: false, errore: 'Eliminazione non riuscita' }
    try { await deleteObject(riga.file_key as string) } catch { /* la riga non c'è più: il file non è raggiungibile */ }
    revalidatePath('/vendite', 'layout')
    return { ok: true }
  } catch (e) { return { ok: false, errore: e instanceof Error ? e.message : 'Eliminazione non riuscita' } }
}
