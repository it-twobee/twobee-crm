import { targetCoverage, type Allocation } from '@/lib/allocations'
import { isVoided, partlyVoided } from '@/lib/invoices'
import type { LabInvoice } from '@/lib/lab-invoices'
import type { LabBankTx } from '@/lib/lab-bank'
import type { LabConnectionData } from '@/lib/lab-connections'

export type DocumentBankTx = Pick<LabBankTx, 'id' | 'account_id' | 'booked_on' | 'amount' | 'source' | 'kind' | 'invoice_id' | 'revenue_line_id' | 'cost_line_id' | 'payslip_id' | 'hr_invoice_id' | 'transfer_pair_id'>
type Account = { id: string; currency: string; label: string }
export type InvoiceBankLink = { invoiceId: string; amount: number | null; via: string; issues: string[] }
export type BankDocumentProof = { txId: string; amount: number; currency: string | null; bank: boolean; links: InvoiceBankLink[]; attributed: number | null; unassigned: number | null; issues: string[] }
export type InvoiceBankProof = { invoiceId: string; currency: string; expected: number | null; paidKnown: number | null; residual: number | null;
  state: 'senza_riscontro' | 'da_verificare' | 'parziale' | 'coperta' | 'eccedente' | 'pagata_esterna' | 'in_attesa' | 'importo_zero'; mark: InvoiceBankMark | null; issues: string[];
  entries: { txId: string; accountId: string; account: string; date: string; amount: number; signedAmount: number; via: string }[]; referencedTxIds: string[]; references: { txId: string; accountId: string; account: string; date: string; amount: number; currency: string }[] }
/** §538 — lo stato di una fattura che in banca non ha (ancora) un movimento */
export type InvoiceBankMark = { invoice_id: string; status: 'pagata_esterna' | 'in_attesa'; source: string; note: string; marked_at: string }
export type SavedInvoiceShare = { id: string; reconciliation_id: string; tx_id: string; invoice_id: string; amount: number }
export type InvoiceBankResult = { transactions: Map<string, BankDocumentProof>; invoices: Map<string, InvoiceBankProof> }
const cents = (n: number) => Math.round(n * 100)
const sum = (xs: number[]) => xs.reduce((s, n) => s + cents(n), 0) / 100
/** La prova di pagamento nasce da un movimento bancario e da un riferimento esplicito alla fattura. */
export function invoiceBankReconciliation(documents: LabInvoice[], txs: DocumentBankTx[], accounts: Account[], refs: Pick<LabConnectionData, 'invoiceShares' | 'invoiceMarks'>, today: string): InvoiceBankResult {
  const documentsById = new Map(documents.map(i => [i.id, i]))
  const transactions = new Map<string, BankDocumentProof>(), invoices = new Map<string, InvoiceBankProof>()
  for (const doc of documents) {
    const issues: string[] = []
    /* §552 — una fattura ricevuta con ritenuta si paga al netto: lordo − ritenuta. È l'unico caso in cui il dovuto
       non è il totale; le ritenute sulle emesse (o incoerenti) restano da raccordare a mano. */
    const netOfWithholding = doc.direction === 'ricevuta' && doc.sign > 0 && doc.withholding > 0 && doc.withholding < doc.total
    if (doc.withholding !== 0 && !netOfWithholding) issues.push('Ritenute: saldo documentale da raccordare, nessuna sottrazione automatica')
    if (isVoided(doc) || partlyVoided(doc) || doc.excludedReason) issues.push('Documento rettificato o escluso: residuo da ricostruire, fatti bancari conservati')
    const expected = !issues.length && Number.isFinite(doc.total) && doc.total >= 0 ? Math.round((doc.total - (netOfWithholding ? doc.withholding : 0)) * 100) / 100 : null
    invoices.set(doc.id, { invoiceId: doc.id, currency: doc.currency, expected, paidKnown: null, residual: null, state: 'senza_riscontro', mark: (refs.invoiceMarks ?? []).find(m => m.invoice_id === doc.id) ?? null, issues, entries: [], referencedTxIds: [], references: [] })
  }
  for (const tx of txs) {
    const account = accounts.find(a => a.id === tx.account_id)
    const issues: string[] = [], candidates = new Map<string, { amount: number; via: string; issues: string[] }>()
    const add = (id: string, amount: number, via: string, ownIssues: string[] = []) => {
      const existing = candidates.get(id)
      if (existing) { existing.amount = sum([existing.amount, amount]); existing.issues.push(...ownIssues) }
      else candidates.set(id, { amount, via, issues: [...ownIssues] })
    }
    if (tx.invoice_id) add(tx.invoice_id, Math.abs(tx.amount), 'riferimento diretto')
    const saved = (refs.invoiceShares ?? []).filter(s => s.tx_id === tx.id)
    if (saved.length) {
      if (candidates.size) issues.push('Raccordi salvati e riferimenti precedenti sovrapposti: verifica le quote')
      if (saved.some(s => !Number.isFinite(s.amount) || s.amount <= 0) || cents(sum(saved.map(s => s.amount))) > cents(Math.abs(tx.amount))) issues.push('Quote salvate non compatibili con il movimento')
      for (const share of saved) add(share.invoice_id, share.amount, 'raccordo confermato')
    }
    if (!account) issues.push('Conto o valuta non disponibile')
    if (candidates.size && (tx.kind === 'giroconto' || tx.transfer_pair_id)) issues.push('Giroconto: non è un incasso o pagamento di fattura')
    if (candidates.size && tx.payslip_id) issues.push('Movimento riferito a un cedolino: attribuzione documentale da verificare')
    const bank = tx.source === 'banca' && tx.booked_on <= today
    const links: InvoiceBankLink[] = Array.from(candidates, ([id, candidate]) => {
      const doc = documentsById.get(id), why = [...issues, ...candidate.issues]
      if (!doc) why.push('Fattura riferita non disponibile')
      if (doc && Math.sign(tx.amount) !== (doc.direction === 'emessa' ? 1 : -1) * doc.sign) why.push('Verso bancario incompatibile con emessa/ricevuta o rimborso')
      if (doc && doc.currency !== account?.currency) why.push('Valuta del movimento diversa dalla fattura')
      if (!bank) why.push(tx.source !== 'banca' ? 'Registrazione manuale o derivata: non è un fatto bancario' : 'Movimento futuro non ancora osservato')
      const accepted = !why.length && Number.isFinite(candidate.amount) && candidate.amount > 0
      const proof = invoices.get(id)
      if (proof) {
        proof.referencedTxIds.push(tx.id)
        if (bank && account) proof.references.push({ txId: tx.id, accountId: tx.account_id, account: account.label, date: tx.booked_on, amount: tx.amount, currency: account.currency })
        if (accepted) proof.entries.push({ txId: tx.id, accountId: tx.account_id, account: account!.label, date: tx.booked_on,
          amount: candidate.amount, signedAmount: Math.sign(tx.amount) * candidate.amount, via: candidate.via })
        else if (bank) proof.issues.push(...why.map(w => `${tx.id}: ${w}`))
      }
      return { invoiceId: id, amount: accepted ? candidate.amount : null, via: candidate.via, issues: Array.from(new Set(why)) }
    })
    const attributed = bank && account ? sum(links.flatMap(l => l.amount == null ? [] : [l.amount])) : null
    transactions.set(tx.id, { txId: tx.id, amount: tx.amount, currency: account?.currency ?? null, bank, links,
      attributed, unassigned: attributed != null && !issues.length && links.every(l => !l.issues.length) ? Math.round((Math.abs(tx.amount) - attributed) * 100) / 100 : null, issues: Array.from(new Set(issues)) })
  }
  for (const doc of documents) {
    const proof = invoices.get(doc.id)!
    proof.issues = Array.from(new Set(proof.issues))
    if (proof.entries.length) proof.paidKnown = sum(proof.entries.map(e => e.amount))
    const allocs: Allocation[] = proof.entries.map((e, n) => ({ id: String(n), txId: e.txId, target: 'ricavo', targetId: doc.id, amount: e.amount, evidence: 'certificata' }))
    const coverage = proof.expected == null ? null : targetCoverage(proof.expected, 'ricavo', doc.id, allocs)
    proof.residual = proof.paidKnown != null && coverage && !proof.issues.length && coverage.state !== 'eccedente' ? coverage.remaining : null
    /* senza un movimento in banca, lo stato scelto a mano dice com'è la fattura; con un raccordo vince la banca */
    // una fattura da 0,00 € (crediti, omaggi) non aspetta nessun pagamento: non è «senza riscontro» né «coperta»
    proof.state = proof.issues.length ? 'da_verificare' : proof.expected === 0 && !proof.entries.length ? 'importo_zero' : !proof.entries.length ? (proof.mark?.status ?? 'senza_riscontro') : !coverage ? 'da_verificare' : coverage.state === 'coperto' ? 'coperta' : coverage.state === 'eccedente' ? 'eccedente' : 'parziale'
  }
  return { transactions, invoices }
}

/** Aggregation by BANK date, never by invoice issue date or a paid flag. */
export function invoiceBankCash(result: InvoiceBankResult, ids: string[]) {
  const entries = Array.from(new Set(ids)).flatMap(id => result.invoices.get(id)?.currency === 'EUR' ? result.invoices.get(id)!.entries : [])
  const months = Array.from(new Set(entries.map(e => `${e.date.slice(0, 7)}-01`))).sort()
  return { incoming: entries.some(e => e.signedAmount > 0) ? sum(entries.filter(e => e.signedAmount > 0).map(e => e.amount)) : null,
    outgoing: entries.some(e => e.signedAmount < 0) ? sum(entries.filter(e => e.signedAmount < 0).map(e => e.amount)) : null,
    rows: months.map(month => ({ id: month, date: month, label: month.slice(0, 7),
      href: `/economics/banca?m=${month}#dati-prove`, values: {
        incoming: sum(entries.filter(e => e.date.startsWith(month.slice(0, 7)) && e.signedAmount > 0).map(e => e.amount)),
        outgoing: sum(entries.filter(e => e.date.startsWith(month.slice(0, 7)) && e.signedAmount < 0).map(e => e.amount)),
      } })) }
}
