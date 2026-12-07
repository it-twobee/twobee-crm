import { NextResponse } from 'next/server'
import { createHash } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { requireEconomicsAdmin } from '@/lib/economics-guard'
import { requireLabAdmin } from '@/lib/lab-guard'
import { createActorClient } from '@/lib/supabase/admin'
import { romeToday } from '@/lib/lab-bank'
import { loadLabReconciliations } from '@/lib/lab-reconciliations-load'
import { matchingPlan } from '@/lib/lab-matching'

export const dynamic = 'force-dynamic'
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
const uuid = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v)
const MAX = 50
const itemCommand = (batch: string, key: string) => { const h = createHash('sha256').update(`${batch}:${key}`).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}` }

/* §547 — POST /api/economics/reconciliations/batch `{ command, basis, items: [{ movements, invoices, note? }] }`
   Più raccordi preparati nel popup, salvati insieme. Le fonti si leggono una volta, la base si controlla
   una volta, e ogni raccordo passa dalla stessa funzione del database del salvataggio singolo (quote,
   residui, versi, valute). Si salvano in sequenza: un raccordo può usare i residui lasciati dal precedente
   (più movimenti per più fatture, §554). Ognuno è atomico; se uno non
   regge, gli altri vengono salvati e l'esito dice quali. Rimandare la richiesta non duplica niente. */
export async function POST(request: Request) {
  let actor: string
  try { await requireEconomicsAdmin(); actor = await requireLabAdmin() } catch { return json({ message: 'Accesso non consentito.' }, 403) }
  const input = await request.json().catch(() => null) as { command?: unknown; basis?: unknown; items?: unknown } | null
  if (!input || !uuid(input.command) || typeof input.basis !== 'string' || !/^[a-f0-9]{64}$/.test(input.basis) || !Array.isArray(input.items) || !input.items.length || input.items.length > MAX) {
    return json({ message: `Scegli da 1 a ${MAX} raccordi.` }, 400)
  }
  const items = input.items as { movements?: unknown; invoices?: unknown; note?: unknown }[]
  for (const it of items) {
    if (!Array.isArray(it.movements) || !Array.isArray(it.invoices) || !it.movements.every(uuid) || !it.invoices.every(uuid)) return json({ message: 'Selezione non valida.' }, 400)
  }
  try {
    const data = await loadLabReconciliations(romeToday())
    if (!data.ready) return json({ message: data.setupMessage ?? 'Registro dei raccordi non attivo.' }, 503)
    if (data.basis !== input.basis) return json({ message: 'I dati sono cambiati. Ricarica le fonti e ricontrolla la coda.' }, 409)
    const client = createActorClient(actor)
    // §554 — i raccordi si salvano in sequenza: ognuno consuma i residui lasciati dal precedente (più movimenti per più fatture)
    let wm = data.movements.map(m => ({ ...m })), wd = data.invoices.map(d => ({ ...d }))
    const saved: number[] = [], failed: { index: number; message: string }[] = []
    for (let i = 0; i < items.length; i++) {
      const it = items[i], movements = it.movements as string[], invoices = it.invoices as string[]
      const plan = matchingPlan(wm, wd, movements, invoices)
      if (plan.issues.length) { failed.push({ index: i, message: plan.issues[0] }); continue }
      const note = typeof it.note === 'string' && it.note.trim() ? it.note.trim().slice(0, 1000) : 'Raccordo guidato'
      const intent = createHash('sha256').update(JSON.stringify({ command: input.command, i, movements, invoices })).digest('hex')
      const command = itemCommand(input.command as string, `${i}:${movements.join(',')}:${invoices.join(',')}`)
      const payload = { movements, invoices, pairs: plan.pairs, note, adoptMovement: null, adoptInvoice: null, intent, batch: input.command }
      const { error } = await client.rpc('save_bank_invoice_reconciliation', { p_id: command, p_version: 0, p_command: command, p_operation: 'save', p_payload: payload })
      if (error) { failed.push({ index: i, message: error.message }); continue }
      saved.push(i)
      for (const pair of plan.pairs) {
        wm = wm.map(m => m.id === pair.movementId ? { ...m, available: Math.max(0, Math.round(((m.available ?? 0) - pair.amount) * 100) / 100) } : m)
        wd = wd.map(d => d.id === pair.documentId ? { ...d, remaining: Math.max(0, Math.round(((d.remaining ?? 0) - pair.amount) * 100) / 100) } : d)
      }
      wm = wm.map(m => m.available === 0 && !m.why ? { ...m, why: 'attribuito' } : m)
      wd = wd.map(d => d.remaining === 0 && !d.why ? { ...d, why: 'coperta' } : d)
    }
    for (const path of ['/economics', '/economics/banca', '/economics/fatturazione', '/economics/verifiche', '/economics/raccordi', '/economics/abbina', '/economics/conto-economico', '/economics/iva']) revalidatePath(path)
    return json({ saved: saved.length, failed, message: `${saved.length} raccordi salvati${failed.length ? ` · ${failed.length} non riusciti: ${failed[0].message}` : ''}.` })
  } catch { return json({ message: 'Salvataggio non completato. Ricarica e controlla il registro prima di riprovare.' }, 503) }
}
