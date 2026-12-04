import { isVoided, partlyVoided } from '@/lib/invoices'
import type { InvoiceBankProof } from '@/lib/lab-invoice-bank'
import type { LabInvoice } from '@/lib/lab-invoices'

/* §559 — i crediti sono le fatture emesse ancora da incassare, lette dal raccordo con la banca.
   Prima la scheda sommava le righe di piano senza la spunta «pagato»: la spunta non si muove
   quando si raccorda un bonifico, e il numero restava gonfio di incassi già in banca. */
export type Receivables = {
  open: number; overdue: number; notDue: number
  openCount: number; overdueCount: number
  /** emesse che il raccordo non sa leggere (ritenute, rettifiche parziali, eccedenze): fuori dalla somma e dichiarate */
  unreadable: number
}
const cents = (n: number) => Math.round(n * 100)

export function receivables(invoices: LabInvoice[], proofs: Map<string, InvoiceBankProof>, today: string): Receivables {
  let open = 0, overdue = 0, openCount = 0, overdueCount = 0, unreadable = 0
  for (const doc of invoices) {
    if (doc.direction !== 'emessa' || doc.sign <= 0 || doc.currency !== 'EUR') continue
    if (doc.excludedReason || isVoided(doc)) continue
    const proof = proofs.get(doc.id)
    let due: number | null
    if (!proof) due = null
    else if (proof.state === 'senza_riscontro' || proof.state === 'in_attesa') due = proof.expected
    else if (proof.state === 'parziale') due = proof.residual
    else if (proof.state === 'coperta' || proof.state === 'pagata_esterna' || proof.state === 'importo_zero') due = 0
    else due = null
    if (partlyVoided(doc) && due != null && due > 0) due = null
    if (due == null) { unreadable++; continue }
    if (due <= 0) continue
    open += cents(due); openCount++
    if (doc.dueDate && doc.dueDate < today) { overdue += cents(due); overdueCount++ }
  }
  return { open: open / 100, overdue: overdue / 100, notDue: (open - overdue) / 100, openCount, overdueCount, unreadable }
}

/* §559 — i giorni per farsi pagare si misurano dalla fattura emessa al bonifico che l'ha incassata,
   non dalla riga di piano: il raccordo lega il movimento alla fattura, la riga di piano raramente. */
export function daysToCollect(invoices: LabInvoice[], proofs: Map<string, InvoiceBankProof>, accountIds: Set<string>, period: { from: string; to: string }, today: string): { avg: number | null; worst: number | null; count: number } {
  const days: number[] = []
  for (const doc of invoices) {
    if (doc.direction !== 'emessa' || doc.sign <= 0 || doc.currency !== 'EUR') continue
    for (const e of proofs.get(doc.id)?.entries ?? []) {
      if (e.signedAmount <= 0 || !accountIds.has(e.accountId) || e.date < period.from || e.date > period.to || e.date > today) continue
      const d = Math.round((Date.parse(e.date + 'T00:00:00Z') - Date.parse(doc.issuedOn + 'T00:00:00Z')) / 86400000)
      if (d >= 0 && d < 400) days.push(d)
    }
  }
  if (!days.length) return { avg: null, worst: null, count: 0 }
  return { avg: Math.round(days.reduce((a, b) => a + b, 0) / days.length), worst: Math.max(...days), count: days.length }
}

/* §559 — lo stato di pagamento di una fattura, letto dal raccordo con la banca (mai dalla data «pagata» del registro). */
export type PaymentStatus = 'pagata' | 'attesa' | 'verifica' | 'esclusa'
export function paymentStatus(doc: LabInvoice, proof: InvoiceBankProof | undefined): { status: PaymentStatus; open: number | null } {
  if (doc.sign <= 0 || doc.excludedReason || isVoided(doc)) return { status: 'esclusa', open: null }
  if (!proof || doc.currency !== 'EUR') return { status: 'verifica', open: null }
  if (proof.state === 'coperta' || proof.state === 'pagata_esterna' || proof.state === 'importo_zero') return { status: 'pagata', open: 0 }
  if (partlyVoided(doc)) return { status: 'verifica', open: null }
  if (proof.state === 'senza_riscontro' || proof.state === 'in_attesa') return { status: 'attesa', open: proof.expected }
  if (proof.state === 'parziale') return proof.residual == null ? { status: 'verifica', open: null } : { status: 'attesa', open: proof.residual }
  return { status: 'verifica', open: null }
}

export type StatusTotal = { count: number; amount: number }
export type StatusTotals = Record<'emessa' | 'ricevuta', { pagata: StatusTotal; attesa: StatusTotal; verifica: StatusTotal }>
export function statusTotals(invoices: LabInvoice[], proofs: Map<string, InvoiceBankProof>): StatusTotals {
  const z = () => ({ pagata: { count: 0, amount: 0 }, attesa: { count: 0, amount: 0 }, verifica: { count: 0, amount: 0 } })
  const t: StatusTotals = { emessa: z(), ricevuta: z() }
  for (const doc of invoices) {
    const { status, open } = paymentStatus(doc, proofs.get(doc.id))
    if (status === 'esclusa') continue
    const bucket = t[doc.direction][status]
    bucket.count++
    const amount = status === 'attesa' ? open : doc.currency === 'EUR' ? doc.total : null
    if (amount != null) bucket.amount = Math.round((bucket.amount + amount) * 100) / 100
  }
  return t
}

export type SortKey = 'scadenza' | 'emissione' | 'importo' | 'controparte' | 'numero'
export const SORT_LABELS: Record<SortKey, string> = { scadenza: 'Scadenza', emissione: 'Data di emissione', importo: 'Importo', controparte: 'Controparte', numero: 'Numero' }
export function sortInvoices<T extends { i: LabInvoice; open?: boolean }>(rows: T[], key: SortKey, desc: boolean): T[] {
  const by: Record<SortKey, (a: T, b: T) => number> = {
    scadenza: (a, b) => Number(!!b.open) - Number(!!a.open) || (a.i.dueDate ?? '9999').localeCompare(b.i.dueDate ?? '9999'),
    emissione: (a, b) => a.i.issuedOn.localeCompare(b.i.issuedOn),
    importo: (a, b) => a.i.sign * a.i.total - b.i.sign * b.i.total,
    controparte: (a, b) => a.i.counterpartyName.localeCompare(b.i.counterpartyName, 'it'),
    numero: (a, b) => a.i.number.localeCompare(b.i.number, 'it', { numeric: true }),
  }
  const f = by[key] ?? by.scadenza
  return [...rows].sort((a, b) => (desc ? -f(a, b) : f(a, b)) || a.i.id.localeCompare(b.i.id))
}
