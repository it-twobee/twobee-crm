import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { requireEconomicsAdmin } from '@/lib/economics-guard'
import { requireLabAdmin } from '@/lib/lab-guard'
import { createActorClient } from '@/lib/supabase/admin'
import { isCreditNote, isDebitNote } from '@/lib/invoices'

export const dynamic = 'force-dynamic'

const uuid = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v)
const day = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
const amount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1e9
const text = (v: unknown, max: number) => typeof v === 'string' ? v.trim().slice(0, max) : ''
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
const FONTE = 'Cessione crediti d’imposta'
const marker = (creditId: string) => `cessione:${creditId}`

/* POST /api/economics/tax-credits
   · { op:'create', assignedOn, grantor, kind?, amount, expiresOn?, note?, invoiceIds?: string[] }
       registra la cessione e chiude come «pagata da fonte esterna» le fatture indicate (importo = totale lordo);
   · { op:'delete', id }       toglie la cessione e i segni che aveva messo alle fatture;
   · { op:'use', usedOn, amount, note?, creditId? }   compensazione a mano;
   · { op:'delete_use', id }. */
export async function POST(request: Request) {
  let actor: string
  try { await requireEconomicsAdmin(); actor = await requireLabAdmin() } catch { return json({ message: 'Accesso non consentito.' }, 403) }
  const b = await request.json().catch(() => null) as Record<string, unknown> | null
  if (!b) return json({ message: 'Richiesta non valida.' }, 400)
  const db = createActorClient(actor)
  const missing = (e: { code?: string } | null) => e && ['42P01', 'PGRST205', '42703'].includes(e.code ?? '')
  const fail = (e: { code?: string } | null) => json({ message: missing(e) ? 'Crediti d’imposta da attivare: manca la migration sul database.' : 'Operazione non riuscita. Riprova.' }, 503)

  if (b.op === 'create') {
    if (!day(b.assignedOn) || !amount(b.amount)) return json({ message: 'Data e importo sono obbligatori.' }, 400)
    const grantor = text(b.grantor, 120)
    if (!grantor) return json({ message: 'Indica chi ha ceduto il credito.' }, 400)
    if (b.expiresOn != null && b.expiresOn !== '' && !day(b.expiresOn)) return json({ message: 'Scadenza non valida.' }, 400)
    const ids = Array.isArray(b.invoiceIds) ? Array.from(new Set(b.invoiceIds.filter(uuid))) : []
    let fatture: { id: string; total: number }[] = []
    if (ids.length) {
      const { data, error } = await db.from('invoices').select('id, total, sign, direction, excluded_reason, doc_type').in('id', ids)
      if (error) return fail(error)
      const ok = (data ?? []) as { id: string; total: unknown; sign: number; direction: string; excluded_reason: string | null; doc_type: string | null }[]
      if (ok.length !== ids.length || ok.some(f => f.direction !== 'emessa' || f.sign !== 1 || f.excluded_reason || isCreditNote(String(f.doc_type ?? '')) || isDebitNote(String(f.doc_type ?? '')))) return json({ message: 'Si possono chiudere solo fatture emesse aperte, non note di credito o di debito.' }, 400)
      fatture = ok.map(f => ({ id: f.id, total: Number(f.total) }))
    }
    const { data: credit, error } = await db.from('tax_credits').insert({
      assigned_on: b.assignedOn, grantor, kind: text(b.kind, 120), amount: b.amount,
      expires_on: b.expiresOn ? b.expiresOn : null, note: text(b.note, 500), created_by: actor,
    }).select('id').single()
    if (error || !credit) return fail(error)
    const creditId = (credit as { id: string }).id
    if (fatture.length) {
      const link = await db.from('tax_credit_invoices').insert(fatture.map(f => ({ credit_id: creditId, invoice_id: f.id, amount: f.total })))
      if (link.error) { await db.from('tax_credits').delete().eq('id', creditId); return json({ message: link.error.code === '23505' ? 'Una delle fatture è già chiusa con un’altra cessione.' : 'Fatture non collegate. Riprova.' }, link.error.code === '23505' ? 409 : 503) }
      const marks = await db.from('invoice_bank_marks').upsert(fatture.map(f => ({ invoice_id: f.id, status: 'pagata_esterna', source: FONTE, note: `${marker(creditId)} · ${grantor} del ${b.assignedOn}`, marked_by: actor, marked_at: new Date().toISOString() })))
      if (marks.error) { await db.from('tax_credits').delete().eq('id', creditId); return json({ message: 'Fatture non segnate come pagate. Riprova.' }, 503) }
    }
    revalidate(); return json({ ok: true, id: creditId })
  }

  if (b.op === 'delete') {
    if (!uuid(b.id)) return json({ message: 'Cessione non valida.' }, 400)
    const { data: links } = await db.from('tax_credit_invoices').select('invoice_id').eq('credit_id', b.id)
    const invoiceIds = ((links ?? []) as { invoice_id: string }[]).map(l => l.invoice_id)
    // si tolgono solo i segni messi da questa cessione: un segno scritto a mano per altro resta
    if (invoiceIds.length) await db.from('invoice_bank_marks').delete().in('invoice_id', invoiceIds).like('note', `${marker(b.id)}%`)
    const { error } = await db.from('tax_credits').delete().eq('id', b.id)
    if (error) return fail(error)
    revalidate(); return json({ ok: true })
  }

  if (b.op === 'use') {
    if (!day(b.usedOn) || !amount(b.amount)) return json({ message: 'Data e importo sono obbligatori.' }, 400)
    if (b.creditId != null && b.creditId !== '' && !uuid(b.creditId)) return json({ message: 'Credito non valido.' }, 400)
    const { error } = await db.from('tax_credit_uses').insert({ used_on: b.usedOn, amount: b.amount, note: text(b.note, 500), credit_id: b.creditId || null, created_by: actor })
    if (error) return fail(error)
    revalidate(); return json({ ok: true })
  }

  if (b.op === 'delete_use') {
    if (!uuid(b.id)) return json({ message: 'Utilizzo non valido.' }, 400)
    const { error } = await db.from('tax_credit_uses').delete().eq('id', b.id)
    if (error) return fail(error)
    revalidate(); return json({ ok: true })
  }
  return json({ message: 'Operazione non riconosciuta.' }, 400)
}

function revalidate() {
  for (const path of ['/economics/crediti-imposta', '/economics/fatturazione', '/economics/iva', '/economics/risorse', '/clienti']) revalidatePath(path)
}
