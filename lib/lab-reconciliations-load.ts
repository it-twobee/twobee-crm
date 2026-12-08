import 'server-only'
import { bankReviewRows } from '@/lib/lab-bank-review'
import { createAdminClient } from '@/lib/supabase/admin'
import { createHash } from 'node:crypto'
import { requireLabAdmin } from '@/lib/lab-guard'
import { loadLabBank } from '@/lib/lab-bank-load'
import { loadLabConnections } from '@/lib/lab-connections-load'
import { readLabRows } from '@/lib/lab-read'
import { loadLabInvoiceRecords } from '@/lib/lab-invoice-records-load'
import { loadLabReconciliationStore } from '@/lib/lab-reconciliations-store'
import { invoiceBankReconciliation } from '@/lib/lab-invoice-bank'
import { costLineOnlyMovement, matchingSources } from '@/lib/lab-matching'
import type { ReconciliationData } from '@/lib/lab-reconciliation-types'
export async function loadLabReconciliations(today: string, editId?: string, adoptMovement?: string, focusMovement?: string): Promise<ReconciliationData> {
  await requireLabAdmin()
  const [bank, refs, documents, store] = await Promise.all([loadLabBank(today), loadLabConnections(today), loadLabInvoiceRecords(today), loadLabReconciliationStore(today)])
  if (!bank.ok || !refs || !documents || store.error) throw new Error(store.error ?? 'Una fonte banca o fatture non è disponibile. Ricarica prima di procedere.')
  const edit = editId ? store.heads.find(h => h.id === editId && h.status === 'active') : null
  if (editId && !edit) throw new Error('Il raccordo è stato modificato o rimosso. Ricarica il registro.')
  const active = new Set(store.heads.filter(h => h.status === 'active' && h.id !== editId).map(h => h.id))
  const shares = store.items.filter(i => active.has(i.reconciliation_id))
  const adoptId = adoptMovement ?? (!editId ? bank.txs.find(t => t.id === focusMovement && t.invoice_id)?.id : undefined)
  const adopt = adoptId ? bank.txs.find(t => t.id === adoptId && t.invoice_id) : null
  if (adoptMovement && !adopt) throw new Error('Il raccordo storico è cambiato: ricarica i dati.')
  const txs = bank.txs.map(t => adopt?.id === t.id ? { ...t, invoice_id: null } : t)
  const adjusted = { ...refs, invoiceShares: shares }
  const proof = invoiceBankReconciliation(documents, txs, bank.accounts, adjusted, today)
  const sources = matchingSources(bank.accounts, txs, documents, adjusted, proof, today)
  const complexMovements = new Set<string>()
  for (const movement of sources.movements) {
    const tx = txs.find(t => t.id === movement.id)!
    const costOnly = costLineOnlyMovement(tx, refs)
    const parts = [...refs.allocations.filter(a => a.tx_id === tx.id), ...refs.legacy.filter(a => a.tx_id === tx.id)]
    // il motivo, detto in chiaro: «ha riferimenti economici» non dice quali, e senza non si sa cosa scollegare
    const motivi = [
      tx.kind === 'finanziamento' && 'è un finanziamento',
      tx.revenue_line_id && 'è collegato a una riga di ricavo, ma un movimento bancario si collega solo alle fatture',
      tx.cost_line_id && !costOnly && 'è collegato a una riga di costo, ma un movimento bancario si collega solo alle fatture',
      (tx.payslip_id || tx.hr_invoice_id || refs.salaryLinks.some(a => a.tx_id === tx.id)) && 'è collegato a uno stipendio o a una fattura di una risorsa',
      !costOnly && parts.some(a => a.payout_id) && 'ha una quota assegnata a un compenso dei soci',
      !costOnly && parts.some(a => a.f24_id) && 'ha una quota assegnata a un F24',
      !costOnly && parts.some(a => a.revenue_line_id) && 'ha una quota assegnata a una riga di ricavo, ma un movimento bancario si collega solo alle fatture',
      !costOnly && parts.some(a => a.cost_line_id) && 'ha una quota assegnata a una riga di costo, ma un movimento bancario si collega solo alle fatture',
    ].filter((m): m is string => typeof m === 'string')
    if (!costOnly && parts.length && !motivi.some(m => m.startsWith('ha una quota'))) motivi.push('ha quote già assegnate')
    if (motivi.length) {
      complexMovements.add(tx.id)
      movement.available = null; movement.why = `Non si raccorda a una fattura: ${motivi.join(' e ')}. Per usarlo, scollegalo qui sotto: «Il collegamento è sbagliato?».`
    }
  }
  for (const document of sources.invoices) {
    if (document.remaining === 0) continue
    const lineIds = new Set([...refs.revenue, ...refs.costs].filter(r => r.invoice_id === document.id).map(r => r.id))
    if (txs.some(t => t.invoice_id === document.id && complexMovements.has(t.id)) || refs.hrInvoices.some(r => r.invoice_id === document.id && txs.some(t => t.hr_invoice_id === r.id)) || txs.some(t => lineIds.has(t.revenue_line_id) || lineIds.has(t.cost_line_id)) || [...refs.allocations, ...refs.legacy].some(a => lineIds.has(a.revenue_line_id) || lineIds.has(a.cost_line_id))) {
      document.remaining = null; document.why = 'Ha quote economiche storiche: apri le prove prima di modificarne i pagamenti.'
    }
  }
  // le buste paga (netto pagato): una distinta di bonifici paga anche i dipendenti, e quella parte non è una fattura
  const names = new Map(refs.people.map(x => [String(x.id), String(x.full_name ?? '')]))
  const payslips = (await readLabRows('hr_payslips', 'id,person_id,month,net_paid', today).catch(() => []))
    .filter(x => Number(x.net_paid) > 0 && typeof x.month === 'string')
    .map(x => ({ id: String(x.id), label: `${(names.get(String(x.person_id)) ?? 'Dipendente').split(' ')[0]} · busta ${String(x.month).slice(0, 7)}`, date: String(x.month), net: Number(x.net_paid) }))
  const hash = createHash('sha256')
  hash.write(JSON.stringify({ ...sources, heads: store.heads.map(h => [h.id, h.version, h.status]), shares, adopt: adopt ? [adopt.id, adopt.invoice_id] : null }))
  const basis = hash.digest('hex')
  // §568 — senza la tabella dei residui giustificati la lista è quella di prima
  const notes = await createAdminClient().from('bank_residual_notes').select('tx_id, amount, note').limit(5000)
  const justified = new Map((notes.data ?? []).map(n => [String(n.tx_id), { amount: Number(n.amount), note: String(n.note) }]))
  return { review: bankReviewRows(bank.txs, bank.accounts, documents, adjusted, proof, sources.movements, today, justified), payslips, legacy: bank.txs.filter(t => t.source === 'banca' && t.invoice_id).map(t => ({ movementId: t.id, invoiceId: t.invoice_id! })), ready: store.ready, setupMessage: store.ready ? null : 'Il registro raccordi deve essere attivato sul database prima di salvare.', ...sources, basis, editId: edit?.id ?? null, version: edit?.version ?? 0, adoptMovement: adopt?.id ?? null, adoptInvoice: adopt?.invoice_id ?? null, pairs: edit ? store.items.filter(i => i.reconciliation_id === edit.id).map(i => ({ movementId: i.tx_id, documentId: i.invoice_id, amount: i.amount })) : [], records: store.heads.map(h => ({ ...h, items: store.items.filter(i => i.reconciliation_id === h.id) })), events: store.events }
}
