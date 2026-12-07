import 'server-only'
import { requireLabAdmin } from '@/lib/lab-guard'
import { readLabRows } from '@/lib/lab-read'
import { loadLabBank } from '@/lib/lab-bank-load'
import { INVOICE_COLUMNS } from '@/lib/invoices-load'
import { toLabInvoices } from '@/lib/lab-invoices'
import { virtualRows } from '@/lib/lab-virtual-rows'
import { economicAccrual, economicCash, type EconomicsInput } from '@/lib/lab-economics'

export async function loadLabEconomics(month: string, today: string, ) {
  await requireLabAdmin()
  const observedAt = new Date().toISOString()
  try {
    const [recs, recItems] = await Promise.all([
      readLabRows('bank_invoice_reconciliations', 'id,status', today).catch(() => []), readLabRows('bank_invoice_reconciliation_items', 'reconciliation_id,tx_id,invoice_id,amount', today).catch(() => []),
    ])
    const live = new Set(recs.filter(r => r.status === 'active').map(r => String(r.id)))
    const reconciled = recItems.filter(i => live.has(String(i.reconciliation_id))).map(i => ({ tx_id: String(i.tx_id), invoice_id: String(i.invoice_id), amount: Number(i.amount) }))
    const [bank, months, clients, streams, installments, links, items, costCenters, config, partners, invoiceRows, payouts] = await Promise.all([
      loadLabBank(today), readLabRows('pl_months', 'id,month,payout_date', today), readLabRows('clients', 'id,display_name,company_name,sales_owner_id,sales_owner_name', today),
      readLabRows('revenue_streams', '*', today), readLabRows('revenue_installments', '*', today),
      readLabRows('revenue_stream_projects', 'stream_id,project_id', today), readLabRows('cost_items', '*', today),
      readLabRows('cost_centers', 'id,name', today),
      readLabRows('pl_config', '*', today), readLabRows('pl_partners', '*', today),
      readLabRows('invoices', `${INVOICE_COLUMNS},currency,withholding,paid_amount`, today),
      readLabRows('pl_payouts', '*', today),
    ])
    if (!bank.ok) throw new Error('Banca non disponibile')
    const invoices = toLabInvoices(invoiceRows)
    const derived = virtualRows({ streams: streams as never, installments: installments as never, links: links as never, invoices,
      items: items as never, oldMonths: months, today, from: '2026-01-01' })
    const input = { month, today, observedAt, months: derived.months, revenue: derived.revenue, costs: derived.costs, clients, streams, installments, links,
      items: [], costCenters, config, partners, invoices, accounts: bank.accounts, txs: bank.txs, allocations: [], legacy: [], payouts, reconciled } as unknown as EconomicsInput
    return { ok: true as const, observedAt, input, cash: economicCash(bank.accounts, bank.txs, month, today), accrual: economicAccrual(input) }
  } catch {
    return { ok: false as const, message: 'Una fonte banca, accordi, righe economiche o compensi non è disponibile. Totali n/d; nessuna modifica ai dati.' }
  }
}
