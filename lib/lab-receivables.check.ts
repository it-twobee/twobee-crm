import { daysToCollect, paymentStatus, receivables, sortInvoices, statusTotals } from './lab-receivables'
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
const mix = [doc('a', { number: 'FPR 10/26', counterpartyName: 'Zeta', issuedOn: '2026-01-02', total: 300 }), doc('b', { number: 'FPR 9/26', counterpartyName: 'alfa', issuedOn: '2026-03-02', total: 100 }), doc('c', { direction: 'ricevuta', total: 50 }), doc('d', { sign: -1 }), doc('e', { total: 700 }), doc('f', { total: 80 })]
const mp = new Map([pr('a', 'coperta'), pr('b', 'parziale', { residual: 40, expected: 100 }), pr('c', 'senza_riscontro', { expected: 50 }), pr('d', 'coperta'), pr('e', 'da_verificare'), pr('f', 'pagata_esterna')])
const tt = statusTotals(mix, mp)
is('emesse pagate (a 300 + f 80)', tt.emessa.pagata, { count: 2, amount: 380 })
is('emesse in attesa (residuo 40)', tt.emessa.attesa, { count: 1, amount: 40 })
is('emesse da verificare', tt.emessa.verifica.count, 1)
is('ricevute non pagate', tt.ricevuta.attesa, { count: 1, amount: 50 })
is('nota di credito esclusa', paymentStatus(mix[3], mp.get('d')).status, 'esclusa')
const rws = mix.slice(0, 2).map(i => ({ i }))
is('ordina per numero (naturale)', sortInvoices(rws, 'numero', false).map(r => r.i.id), ['b', 'a'])
is('ordina per importo decrescente', sortInvoices(rws, 'importo', true).map(r => r.i.id), ['a', 'b'])
is('ordina per controparte', sortInvoices(rws, 'controparte', false).map(r => r.i.id), ['b', 'a'])
console.log(fail ? `${fail} controlli falliti` : 'Tutti i controlli passano'); process.exit(fail ? 1 : 0)
