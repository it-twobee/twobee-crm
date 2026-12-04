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
