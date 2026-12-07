import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { requireEconomicsAdmin } from '@/lib/economics-guard'
import { requireLabAdmin } from '@/lib/lab-guard'
import { createActorClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

const uuid = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v)
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })

/* §538 — POST /api/economics/invoice-marks `{ invoiceId, status: 'pagata_esterna' | 'in_attesa' | null, source?, note? }`
   Una fattura che in banca non ha un movimento dice com'è: pagata da un'altra fonte, o in attesa.
   `null` toglie lo stato. Vale solo senza raccordi bancari: se ne arriva uno, vince la banca. */
export async function POST(request: Request) {
  let actor: string
  try { await requireEconomicsAdmin(); actor = await requireLabAdmin() } catch { return json({ message: 'Accesso non consentito.' }, 403) }
  const input = await request.json().catch(() => null) as { invoiceId?: unknown; status?: unknown; source?: unknown; note?: unknown } | null
  if (!input || !uuid(input.invoiceId)) return json({ message: 'Fattura non valida.' }, 400)
  const db = createActorClient(actor)
  if (input.status === null) {
    const { error } = await db.from('invoice_bank_marks').delete().eq('invoice_id', input.invoiceId)
    if (error) return json({ message: 'Stato non rimosso. Riprova.' }, 503)
  } else {
    if (input.status !== 'pagata_esterna' && input.status !== 'in_attesa') return json({ message: 'Stato non valido.' }, 400)
    const source = typeof input.source === 'string' ? input.source.trim().slice(0, 80) : ''
    const note = typeof input.note === 'string' ? input.note.trim().slice(0, 500) : ''
    if (input.status === 'pagata_esterna' && !source) return json({ message: 'Indica da quale fonte è stata pagata (contanti, carta, compensazione…).' }, 400)
    const { error } = await db.from('invoice_bank_marks').upsert({ invoice_id: input.invoiceId, status: input.status, source, note, marked_by: actor, marked_at: new Date().toISOString() })
    if (error) return json({ message: ['42P01', 'PGRST205'].includes(error.code) ? 'Stati delle fatture da attivare: manca la migration sul database.' : 'Stato non salvato. Riprova.' }, 503)
  }
  for (const path of ['/economics', '/economics/banca', '/economics/fatturazione', '/economics/verifiche', '/economics/raccordi', '/economics/abbina']) revalidatePath(path)
  return json({ ok: true })
}
