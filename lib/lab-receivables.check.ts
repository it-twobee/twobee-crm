import { daysToCollect, receivables } from './lab-receivables'
import type { InvoiceBankProof } from './lab-invoice-bank'
import type { LabInvoice } from './lab-invoices'
let fail = 0
const is = (l: string, g: unknown, w: unknown) => { const ok = JSON.stringify(g) === JSON.stringify(w); if (!ok) fail++; console.log(`${ok ? 'OK ' : 'NO '} ${l.padEnd(52)} ${JSON.stringify(g)}${ok ? '' : ` atteso ${JSON.stringify(w)}`}`) }
const doc = (id: string, o: Record<string, unknown> = {}) => ({ id, direction: 'emessa', sign: 1, currency: 'EUR', total: 1000, taxable: 820, dueDate: '2026-11-01', excludedReason: null, rectifiedAmount: 0, ...o }) as unknown as LabInvoice
const pr = (id: string, state: string, o: Record<string, unknown> = {}) => [id, { invoiceId: id, state, expected: 1000, residual: null, ...o }] as [string, InvoiceBankProof]
const today = '2026-12-04'
const r = receivables(
  [doc('a'), doc('b', { dueDate: '2026-12-20' }), doc('c'), doc('d'), doc('e'), doc('f', { rectifiedAmount: 820 }), doc('g', { direction: 'ricevuta' }), doc('h'), doc('i', { excludedReason: 'x' }), doc('l')],
  new Map([pr('a', 'senza_riscontro'), pr('b', 'senza_riscontro'), pr('c', 'coperta'), pr('d', 'parziale', { residual: 400 }), pr('e', 'pagata_esterna'), pr('f', 'senza_riscontro'), pr('g', 'senza_riscontro'), pr('h', 'da_verificare'), pr('i', 'senza_riscontro'), pr('l', 'importo_zero', { expected: 0 })]),
  today)
is('aperto', r.open, 2400); is('scaduto (a 1000 + d 400)', r.overdue, 1400); is('non scaduto', r.notDue, 1000)
is('conteggi', [r.openCount, r.overdueCount], [3, 2]); is('illeggibili dichiarate', r.unreadable, 1)
const e = (date: string, o: Record<string, unknown> = {}) => ({ txId: 't', accountId: 'a', account: 'A', date, amount: 1000, signedAmount: 1000, via: 'x', ...o })
const ds = daysToCollect([doc('a', { issuedOn: '2026-10-01' }), doc('b', { issuedOn: '2026-10-10' }), doc('c', { issuedOn: '2026-10-01', direction: 'ricevuta' })],
  new Map([pr('a', 'coperta', { entries: [e('2026-10-31')] }), pr('b', 'coperta', { entries: [e('2026-11-09'), e('2026-12-30'), e('2026-11-09', { accountId: 'z' })] }), pr('c', 'coperta', { entries: [e('2026-11-09')] })]),
  new Set(['a']), { from: '2026-01-01', to: '2026-12-31' }, today)
is('giorni: media 30 e 30, la futura e le altre fuori', ds, { avg: 30, worst: 30, count: 2 })
console.log(fail ? `${fail} controlli falliti` : 'Tutti i controlli passano'); process.exit(fail ? 1 : 0)
