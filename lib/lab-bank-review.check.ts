import assert from 'node:assert/strict'
import { bankReviewRows } from '@/lib/lab-bank-review'
import type { LabBankTx, LabBankAccount } from '@/lib/lab-bank'
import type { LabConnectionData } from '@/lib/lab-connections'
import type { LabInvoice } from '@/lib/lab-invoices'
import type { InvoiceBankResult } from '@/lib/lab-invoice-bank'
const account: LabBankAccount = { id: 'a', label: 'Banca', bank_name: null, opening_balance: 0, opening_date: '2026-01-01', currency: 'EUR', is_active: true, is_primary: true }
const tx = (id: string, more: Partial<LabBankTx> = {}): LabBankTx => ({ id, account_id: 'a', booked_on: '2026-11-01', amount: -100, source: 'banca', kind: 'pagamento', description: 'Pagamento', counterparty: 'Fornitore', value_on: null, doc_ref: null, invoice_id: null, revenue_line_id: null, cost_line_id: null, matched_at: null, no_match_needed: false, ...more })
const refs: LabConnectionData = { revenue: [], costs: [{ id: 'c', category: 'Personale' }], months: [], allocations: [{ tx_id: 'batch', cost_line_id: 'c', amount: 40 }, { tx_id: 'batch', cost_line_id: 'other', amount: 60 }], legacy: [], slips: [], hrInvoices: [], pdfs: [], salaryLinks: [], people: [{ full_name: 'Gabriele Saraiello' }], f24: [], f24Lines: [], settlements: [], payouts: [] }
const rows = [tx('normal'), tx('cashback', { amount: 12, description: 'Cashback' }), tx('vivid', { amount: 12, counterparty: 'Vivid Money', description: 'Vivid Money GmbH' }), tx('salary', { counterparty: 'Gabriele Saraiello' }), tx('tax', { kind: 'imposta' }), tx('transfer', { kind: 'giroconto' }), tx('hidden', { hidden_reason: 'Personale' }), tx('manual', { source: 'manuale' }), tx('declared', { source: 'derivato' }), tx('future', { booked_on: '2027-01-01' }), tx('batch'), tx('wrong', { counterparty: 'Annalisa Smiraglia', description: 'Bonifico Annalisa Smiraglia', invoice_id: 'i' })]
const proof: InvoiceBankResult = { invoices: new Map(), transactions: new Map(rows.map(r => [r.id, { txId: r.id, amount: r.amount, currency: 'EUR', bank: true, links: r.id === 'wrong' ? [{ invoiceId: 'i', amount: 100, via: 'diretto', issues: [] }] : [], attributed: r.id === 'wrong' ? 100 : 0, unassigned: r.id === 'wrong' ? 0 : 100, issues: [] }])) }
const documents = [{ id: 'i', counterpartyName: 'Gabriele Saraiello', number: '7/2026', sign: 1 }] as LabInvoice[]
const reviewed = bankReviewRows(rows, [account], documents, refs, proof, [], '2026-11-17')
assert.equal(reviewed.length, rows.length - 3)
assert.equal(new Set(reviewed.map(r => r.id)).size, reviewed.length)
const by = (id: string) => reviewed.find(r => r.id === id)!
assert.equal(by('normal').category, 'fatture')
assert.equal(by('cashback').category, 'rimborsi')
assert.equal(by('vivid').category, 'rimborsi')
assert.ok(by('vivid').why.some(w => w.includes('non assumiamo')))
assert.equal(by('salary').category, 'risorse')
assert.equal(by('tax').category, 'fisco')
assert.equal(by('transfer').category, 'trasferimenti')
assert.equal(by('hidden').category, 'esclusi')
assert.equal(by('batch').category, 'risorse')
assert.ok(by('batch').why.some(w => w.includes('più destinazioni')))
// §568 — collegata per intero: il nome diverso resta scritto ma non è lavoro da fare
assert.equal(by('wrong').status, 'collegato')
assert.ok(by('wrong').why.some(w => w.includes('beneficiario')))
assert.equal(rows.length, 12)
// §568 — spiegato per intero senza fattura: fuori dalla lista; spiegato a metà: ci resta
const due = [tx('f24', { kind: 'imposta' }), tx('meta', { kind: 'imposta' }), tx('distinta', { kind: 'stipendio' }), tx('parte'), tx('mista')]
const quote = { ...refs, allocations: [{ tx_id: 'f24', f24_id: 'f', amount: 100 }, { tx_id: 'meta', f24_id: 'f', amount: 60 }], salaryLinks: [{ tx_id: 'distinta', amount: 100 }, { tx_id: 'mista', amount: 40 }] } as LabConnectionData
const meta = (id: string) => ({ txId: id, amount: -100, currency: 'EUR', bank: true, links: [{ invoiceId: 'i', amount: 60, via: 'diretto' as const, issues: [] }], attributed: 60, unassigned: 40, issues: [] })
const prova: InvoiceBankResult = { invoices: new Map(), transactions: new Map(due.map(r => [r.id, r.id === 'parte' || r.id === 'mista' ? meta(r.id) : { txId: r.id, amount: -100, currency: 'EUR', bank: true, links: [], attributed: 0, unassigned: 100, issues: [] }])) }
const stato = (nota?: number) => new Map(bankReviewRows(due, [account], documents, quote, prova, [], '2026-11-17', nota ? new Map([['parte', { amount: nota, note: 'IVA rimborsata' }]]) : new Map()).map(r => [r.id, r]))
assert.equal(stato().get('f24')!.status, 'altra_causale')
assert.equal(stato().get('meta')!.status, 'da_verificare')
assert.equal(stato().get('distinta')!.status, 'altra_causale')
assert.equal(stato().get('mista')!.status, 'collegato')
assert.equal(stato().get('parte')!.status, 'parziale')
assert.equal(stato().get('parte')!.residual, 40)
assert.equal(stato(40).get('parte')!.status, 'collegato')
assert.equal(stato(39).get('parte')!.status, 'parziale')
console.log('Tutti i controlli passano')
