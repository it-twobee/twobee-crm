'use server'

import { revalidatePath } from 'next/cache'
import { requireEconomicsAdmin } from '@/lib/economics-guard'
import { requireLabAdmin } from '@/lib/lab-guard'
import { createAdminClient, createActorClient } from '@/lib/supabase/admin'
import { check, type F24Doc, type F24Line } from '@/lib/f24'
import { markPaid } from '@/app/actions/f24'
import { romeToday } from '@/lib/lab-bank'

/**
 * §577 — Un F24 pagato con i crediti d'imposta: in banca non esce niente, quindi la banca non lo può dire.
 * Lo conferma una persona, e il conto crediti lo vede da solo: la pagina «Crediti d'imposta» conta come utilizzo
 * ogni modello con `paid_via = 'crediti'` e una data di pagamento (stessa regola, nessun doppio inserimento).
 */
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
type Esito = { ok: true } | { ok: false; message: string }

function rev() { for (const p of ['/economics/risorse', '/economics/crediti-imposta', '/economics/iva', '/economics']) revalidatePath(p) }

async function leggi(docId: string) {
  const db = createAdminClient()
  const [head, lines, allocs] = await Promise.all([
    db.from('f24_documents').select('id,due_date,paid_on,paid_via,total,doc_ref').eq('id', docId).maybeSingle(),
    db.from('f24_lines').select('id,codice,label,kind,amount,period').eq('doc_id', docId),
    db.from('payment_allocations').select('id,superseded').eq('f24_id', docId),
  ])
  if (head.error || lines.error || allocs.error) throw Error('Modello non leggibile. Riprova.')
  if (!head.data) throw Error('Modello F24 non trovato.')
  return { head: head.data as Record<string, unknown>, lines: (lines.data ?? []) as Record<string, unknown>[], banca: ((allocs.data ?? []) as { superseded: boolean | null }[]).some(a => !a.superseded) }
}

export async function confermaF24PagatoConCrediti(docId: string, paidOn: string): Promise<Esito> {
  try {
    await requireLabAdmin()
    const actor = await requireEconomicsAdmin()
    if (!uuid.test(docId)) throw Error('Modello non valido.')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn) || Number.isNaN(Date.parse(paidOn))) throw Error('Indica la data in cui hai compensato il modello.')
    if (paidOn > romeToday()) throw Error('La data di compensazione non può essere futura.')
    const { head, lines, banca } = await leggi(docId)
    if (banca) throw Error('Questo modello ha già un pagamento raccordato in banca: non può essere anche pagato con i crediti.')
    if (head.paid_on && head.paid_via !== 'crediti') throw Error('Il modello risulta già pagato (data nel registro). Togli prima quella data se è sbagliata.')
    const doc: F24Doc = { dueDate: String(head.due_date), paidOn: null, total: Number(head.total), lines: lines.map(l => ({ codice: String(l.codice), label: String(l.label), kind: l.kind as F24Line['kind'], amount: Number(l.amount), period: l.period ? String(l.period) : null })) }
    const c = check(doc)
    if (!c.ok) throw Error(c.why)
    if (!(doc.total > 0)) throw Error('Il totale da versare è zero: non c’è niente da compensare.')
    const { error } = await createActorClient(actor).from('f24_documents').update({ paid_via: 'crediti', updated_at: new Date().toISOString() }).eq('id', docId)
    if (error) throw Error('Salvataggio non riuscito. Riprova.')
    await markPaid(docId, paidOn)
    rev()
    return { ok: true }
  } catch (e) { return { ok: false, message: e instanceof Error ? e.message : 'Operazione non riuscita.' } }
}

export async function annullaF24PagatoConCrediti(docId: string): Promise<Esito> {
  try {
    await requireLabAdmin()
    const actor = await requireEconomicsAdmin()
    if (!uuid.test(docId)) throw Error('Modello non valido.')
    const { head } = await leggi(docId)
    if (head.paid_via !== 'crediti') throw Error('Questo modello non risulta pagato con i crediti.')
    await markPaid(docId, null)
    const { error } = await createActorClient(actor).from('f24_documents').update({ paid_via: 'banca', updated_at: new Date().toISOString() }).eq('id', docId)
    if (error) throw Error('Annullamento non riuscito. Riprova.')
    rev()
    return { ok: true }
  } catch (e) { return { ok: false, message: e instanceof Error ? e.message : 'Operazione non riuscita.' } }
}
