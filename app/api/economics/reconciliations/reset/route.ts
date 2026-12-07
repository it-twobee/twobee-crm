import { NextResponse } from 'next/server'
import { createHash } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { requireEconomicsAdmin } from '@/lib/economics-guard'
import { requireLabAdmin } from '@/lib/lab-guard'
import { createActorClient, createAdminClient } from '@/lib/supabase/admin'
import { annullaAbbinamento } from '@/app/actions/reconcile'
import { deallocate } from '@/app/actions/allocations'
import { loadLabReconciliations } from '@/lib/lab-reconciliations-load'
import { romeToday } from '@/lib/lab-bank'
import { eTest } from '@/lib/ambiente'

export const dynamic = 'force-dynamic'
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
const uuid = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v)
const itemCommand = (batch: string, key: string) => { const h = createHash('sha256').update(`${batch}:${key}`).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}` }
const BUDGET_MS = 40_000

/* §544 — POST /api/economics/reconciliations/reset `{ command, conferma: 'SCOLLEGA TUTTO' }`
   Ricomincia da zero i raccordi banca–fatture: i raccordi del registro si annullano (la cronologia resta) e
   i vecchi collegamenti diretti movimento→fattura si tolgono, insieme ai legami che passano da una riga del
   conto economico con fattura (quote e agganci). Non tocca compensi, F24, distinte né cedolini. **Solo nella copia di test**: in produzione
   azzerare tutti i raccordi non è un gesto da fare con un pulsante. Si ripete finché `rimasti` è zero. */
export async function POST(request: Request) {
  if (!eTest()) return json({ message: 'Disponibile solo nella copia di test.' }, 403)
  let actor: string
  try { await requireEconomicsAdmin(); actor = await requireLabAdmin() } catch { return json({ message: 'Accesso non consentito.' }, 403) }
  const input = await request.json().catch(() => null) as { command?: unknown; conferma?: unknown } | null
  if (!input || !uuid(input.command) || input.conferma !== 'SCOLLEGA TUTTO') return json({ message: 'Conferma mancante.' }, 400)
  const started = Date.now(), client = createActorClient(actor)
  let annullati = 0, scollegati = 0; const problemi: string[] = []
  try {
    const data = await loadLabReconciliations(romeToday())
    if (!data.ready) return json({ message: data.setupMessage ?? 'Registro dei raccordi non attivo.' }, 503)
    for (const r of data.records.filter(r => r.status === 'active')) {
      if (Date.now() - started > BUDGET_MS) break
      const command = itemCommand(input.command as string, `cancel:${r.id}:${r.version}`)
      const { error } = await client.rpc('save_bank_invoice_reconciliation', { p_id: r.id, p_version: r.version, p_command: command, p_operation: 'cancel', p_payload: { movements: [], invoices: [], pairs: [], note: 'Ricominciato da zero.', batch: input.command } })
      if (error) problemi.push(error.message); else annullati++
    }
    for (const l of data.legacy) {
      if (Date.now() - started > BUDGET_MS) break
      const command = itemCommand(input.command as string, `legacy:${l.movementId}:${l.invoiceId}`)
      const { error } = await client.rpc('save_bank_invoice_reconciliation', { p_id: command, p_version: 0, p_command: command, p_operation: 'unlink_legacy', p_payload: { movements: [], invoices: [], pairs: [], note: 'Ricominciato da zero.', adoptMovement: l.movementId, adoptInvoice: l.invoiceId, batch: input.command } })
      if (!error) { scollegati++; continue }
      // il movimento ha anche riferimenti economici: il collegamento alla fattura si toglie lo stesso, il resto non si tocca
      const direct = await client.from('bank_transactions').update({ invoice_id: null }).eq('id', l.movementId).eq('invoice_id', l.invoiceId)
      if (direct.error) problemi.push(direct.error.message); else scollegati++
    }
    /* i legami movimento→fattura che passano da una riga del conto economico che ha una fattura: quote e righe-quota
       (come «Togli quota»), e l'aggancio diretto del movimento (come «Annulla abbinamento»). La riga torna da pagare. */
    const admin = createAdminClient()
    const lineIds = async () => {
      const [r, c] = await Promise.all([admin.from('pl_revenue_lines').select('id').not('invoice_id', 'is', null), admin.from('pl_cost_lines').select('id').not('invoice_id', 'is', null)])
      return { ric: new Set((r.data ?? []).map(x => x.id as string)), cos: new Set((c.data ?? []).map(x => x.id as string)) }
    }
    const { ric, cos } = await lineIds()
    const all = [...Array.from(ric), ...Array.from(cos)]
    let righe = 0
    if (all.length) {
      const list = `(${all.join(',')})`
      const quote = (await admin.from('payment_allocations').select('id').or(`revenue_line_id.in.${list},cost_line_id.in.${list}`)).data ?? []
      for (const q of quote) { if (Date.now() - started > BUDGET_MS) break; try { await deallocate(q.id as string); righe++ } catch (e) { problemi.push(e instanceof Error ? e.message : 'quota non tolta') } }
      const aggancio = (await admin.from('bank_transactions').select('id, revenue_line_id, cost_line_id').or(`revenue_line_id.in.${list},cost_line_id.in.${list}`)).data ?? []
      for (const t of aggancio) {
        if (Date.now() - started > BUDGET_MS) break
        const line = (t.revenue_line_id && ric.has(t.revenue_line_id as string) ? ['ricavo', t.revenue_line_id] : t.cost_line_id && cos.has(t.cost_line_id as string) ? ['costo', t.cost_line_id] : null) as ['ricavo' | 'costo', string] | null
        if (!line) continue
        try { await annullaAbbinamento(t.id as string, line[1], line[0]); righe++ } catch (e) { problemi.push(e instanceof Error ? e.message : 'abbinamento non tolto') }
      }
      const resto = (await admin.from('bank_tx_lines').select('id, tx_id, revenue_line_id, cost_line_id').or(`revenue_line_id.in.${list},cost_line_id.in.${list}`)).data ?? []
      for (const t of resto) {
        if (Date.now() - started > BUDGET_MS) break
        const line = (t.revenue_line_id && ric.has(t.revenue_line_id as string) ? ['ricavo', t.revenue_line_id] : ['costo', t.cost_line_id]) as ['ricavo' | 'costo', string]
        try { await annullaAbbinamento(t.tx_id as string, line[1], line[0]); righe++ } catch (e) { problemi.push(e instanceof Error ? e.message : 'quota non tolta') }
      }
    }
    const after = await loadLabReconciliations(romeToday())
    const left = all.length ? await Promise.all([
      admin.from('payment_allocations').select('id', { count: 'exact', head: true }).or(`revenue_line_id.in.(${all.join(',')}),cost_line_id.in.(${all.join(',')})`),
      admin.from('bank_transactions').select('id', { count: 'exact', head: true }).or(`revenue_line_id.in.(${all.join(',')}),cost_line_id.in.(${all.join(',')})`),
      admin.from('bank_tx_lines').select('id', { count: 'exact', head: true }).or(`revenue_line_id.in.(${all.join(',')}),cost_line_id.in.(${all.join(',')})`),
    ]) : []
    const rimasti = after.records.filter(r => r.status === 'active').length + after.legacy.length + left.reduce((n, x) => n + (x.count ?? 0), 0)
    for (const path of ['/economics/raccordi', '/economics/banca', '/economics/fatturazione', '/economics/verifiche', '/economics/conto-economico', '/economics/iva']) revalidatePath(path)
    return json({ annullati, scollegati, righe, rimasti, problemi: problemi.slice(0, 3), message: `${annullati} raccordi annullati · ${scollegati} collegamenti diretti tolti · ${righe} legami con righe del conto economico${rimasti ? ` · ne restano ${rimasti}` : ''}.` })
  } catch { return json({ message: 'Operazione non completata. Ricarica e riprova.' }, 503) }
}
