import { NextResponse } from 'next/server'
import { createHash } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { requireEconomicsAdmin } from '@/lib/economics-guard'
import { requireLabAdmin } from '@/lib/lab-guard'
import { createActorClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
const uuid = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v)
const MAX = 25
/** un comando per voce, sempre lo stesso per lo stesso gruppo: rimandare la richiesta non duplica niente */
const itemCommand = (batch: string, key: string) => { const h = createHash('sha256').update(`${batch}:${key}`).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}` }

/* §539 — POST /api/economics/reconciliations/review
   `{ command, operation: 'verify' | 'cancel' | 'unlink_legacy', note?, items: [...] }`
   Il riesame in blocco: ogni voce passa dalla stessa funzione del database del popup, che controlla
   versione, stato e fonti. Una voce che non regge non ferma le altre: l'esito dice quali. */
export async function POST(request: Request) {
  let actor: string
  try { await requireEconomicsAdmin(); actor = await requireLabAdmin() } catch { return json({ message: 'Accesso non consentito.' }, 403) }
  const input = await request.json().catch(() => null) as { command?: unknown; operation?: unknown; note?: unknown; items?: unknown } | null
  if (!input || !uuid(input.command) || !['verify', 'cancel', 'unlink_legacy'].includes(String(input.operation)) || !Array.isArray(input.items) || !input.items.length || input.items.length > MAX) {
    return json({ message: `Scegli da 1 a ${MAX} voci.` }, 400)
  }
  const operation = input.operation as 'verify' | 'cancel' | 'unlink_legacy'
  const note = typeof input.note === 'string' ? input.note.trim().slice(0, 1000) : ''
  const client = createActorClient(actor)
  const done: string[] = [], failed: { key: string; message: string }[] = []
  for (const raw of input.items as Record<string, unknown>[]) {
    const legacy = operation === 'unlink_legacy'
    if (legacy ? !uuid(raw?.movementId) || !uuid(raw?.invoiceId) : !uuid(raw?.id) || !Number.isInteger(raw?.version) || (raw.version as number) < 1) { failed.push({ key: String(raw?.id ?? raw?.movementId ?? '?'), message: 'Voce non valida.' }); continue }
    const key = legacy ? `${raw.movementId}:${raw.invoiceId}` : String(raw.id)
    const command = itemCommand(input.command as string, `${operation}:${key}`)
    const payload = legacy
      ? { movements: [], invoices: [], pairs: [], note: note || 'Collegamento storico rimosso dal riesame in blocco.', adoptMovement: raw.movementId, adoptInvoice: raw.invoiceId, batch: input.command }
      : { movements: [], invoices: [], pairs: [], note: note || (operation === 'verify' ? 'Verificato nel riesame in blocco.' : 'Rimosso dal riesame in blocco.'), batch: input.command }
    const { error } = await client.rpc('save_bank_invoice_reconciliation', { p_id: legacy ? command : raw.id, p_version: legacy ? 0 : raw.version, p_command: command, p_operation: operation, p_payload: payload })
    if (error) failed.push({ key, message: error.code === 'PGRST202' ? 'Registro dei raccordi da attivare sul database.' : error.message })
    else done.push(key)
  }
  for (const path of ['/economics/raccordi', '/economics/banca', '/economics/fatturazione', '/economics/verifiche', '/economics/conto-economico', '/economics/iva']) revalidatePath(path)
  return json({ done: done.length, failed, message: `${done.length} ${operation === 'verify' ? 'verificati' : 'rimossi'}${failed.length ? ` · ${failed.length} non riusciti: ${failed[0].message}` : ''}` })
}
