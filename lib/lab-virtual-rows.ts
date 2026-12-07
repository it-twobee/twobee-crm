/**
 * Le righe del mese **derivate**, non scritte. Il vecchio conto economico teneva a mano righe di ricavo, righe di
 * costo e mesi preparati; qui le stesse righe nascono da accordi, fatture e fornitori del progetto, nello stesso
 * formato che il motore dei compensi già legge — così il motore resta e la fonte cambia.
 *
 *  · ricavi: le scadenze degli accordi (`linesForMonth`) con la fattura emessa che le copre, quando la somma torna
 *    esattamente (`matchInvoicesToLines`). Una scadenza senza fattura certa resta senza: non conta come incassata.
 *  · costi: le fatture ricevute del mese dei fornitori di un progetto (`supplierCosts`). Nessun preventivo.
 *  · mesi: uno per ogni mese con scadenze, aperto; l'unica cosa che si porta dal passato è la data di erogazione
 *    scelta a mano (`payout_date`).
 * Dove una impostazione viveva sulla riga e non ha un'altra casa (fondo rischio digital) il default è spento.
 */
import { linesForMonth, type Coverage, type Installment, type RevenueStream } from '@/lib/revenue'
import { matchInvoicesToLines } from '@/lib/invoice-line-match'
import { supplierCosts } from '@/lib/project-supplier-costs'
import type { LabInvoice } from '@/lib/lab-invoices'

type Row = Record<string, unknown>
const idx = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1
const key = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-01`

export function virtualRows(a: {
  streams: RevenueStream[]; installments: Installment[]; links: { stream_id: string; project_id: string }[]
  invoices: LabInvoice[]; items: { id: string; project_id: string | null; supplier: string | null; is_active: boolean }[]
  oldMonths: Row[]; today: string; from?: string
}): { months: Row[]; revenue: Row[]; costs: Row[] } {
  const coverage: Coverage = new Map()
  for (const l of a.links) coverage.set(l.stream_id, [...(coverage.get(l.stream_id) ?? []), l.project_id])
  const sold = a.streams.filter(s => s.status === 'attivo' || s.status === 'concluso')
  const oldByMonth = new Map(a.oldMonths.map(m => [String(m.month).slice(0, 10), m]))
  const starts = [...sold.filter(s => s.start_date).map(s => idx(s.start_date!)), ...a.installments.map(i => idx(i.due_month))]
  const last = idx(a.today) + 1
  const first = Math.max(a.from ? idx(a.from) : -Infinity, starts.length ? Math.min(...starts) : last)
  const monthId = (m: string) => `v:${m}`
  const months: Row[] = [], rev: { row: Row; month: string; amount: number }[] = []
  for (let i = first; i <= last; i++) {
    const month = key(i)
    const lines = linesForMonth(sold, a.installments, month, coverage)
    const old = oldByMonth.get(month)
    if (!lines.length && !old) continue
    months.push({ id: monthId(month), month, status: 'aperto', payout_date: old?.payout_date ?? null })
    for (const l of lines) rev.push({ month, amount: l.amount_net, row: {
      id: `v:${l.stream_id}:${l.installment_id ?? month}`, month_id: monthId(month), client_id: l.client_id, label: l.label,
      plan_amount: l.amount_net, invoices: 0, amount_net: l.amount_net, vat_rate: l.vat_rate, invoice_sent: false, paid: false, kind: l.kind,
      sales_owner_id: l.sales_owner_id, sales_owner: null, sales_origin: null, project_id: l.project_id, stream_id: l.stream_id, installment_id: l.installment_id,
      origin: 'contratto', risk_fund: false, pass_through: l.pass_through === true, invoice_id: null, terms: null, due_date: null, paid_on: null,
      carried_at: null, carried_from: null, carry_count: 0, sales_split: l.sales_split === true } })
  }
  const emesse = a.invoices.filter(i => i.direction === 'emessa' && i.sign > 0 && !i.excludedReason && i.clientId)
  const matched = matchInvoicesToLines(emesse.map(i => ({ id: i.id, clientId: i.clientId, issuedOn: i.issuedOn, taxable: i.taxable, number: i.number })),
    rev.map(r => ({ id: String(r.row.id), clientId: (r.row.client_id as string) ?? null, month: r.month, amount: r.amount })))
  const byLine = new Map<string, string>()
  for (const p of matched.pairs) for (const id of p.lineIds) byLine.set(id, p.invoiceId)
  const revenue = rev.map(r => { const inv = byLine.get(String(r.row.id)); return inv ? { ...r.row, invoice_id: inv, invoice_sent: true } : r.row })

  const projects = Array.from(new Set(a.items.filter(i => i.project_id && i.is_active).map(i => i.project_id as string)))
  const received = a.invoices.filter(i => i.direction === 'ricevuta').map(i => ({ id: i.id, number: i.number, issuedOn: i.issuedOn, counterparty: i.counterpartyName, taxable: i.taxable, sign: i.sign, paidOn: i.paidOn, excluded: !!i.excludedReason }))
  const costs: Row[] = []
  for (const m of months) for (const p of projects) {
    for (const c of supplierCosts(p, String(m.month), received, a.items).actuals) costs.push({
      id: `v:${c.id}:${p}`, month_id: m.id, center_id: null, cost_item_id: null, project_id: p, partner_id: null, deductible_pct: 1, vat_deductible_pct: 1,
      category: c.category, label: c.label, cost_type: c.cost_type, budget: c.actual, actual: c.actual, paid: c.paid,
      vat_applied: false, vat_rate: 0.22, invoice_id: c.id, installment_id: null, terms: null, due_date: null, paid_on: null,
      carried_at: null, carried_from: null, carry_count: 0 })
  }
  return { months, revenue, costs }
}
