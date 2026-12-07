/* §519 — lo storico del cliente da fatture e incassi. Esegui: npx tsx lib/client-storico.check.ts */
import type { Invoice } from './invoices'
import { mesiFatturaAttesi, riscontri, storicoDaFatture } from './client-storico'

let fail = 0
const is = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(`${ok ? 'OK ' : 'NO '} ${label.padEnd(58)} ${JSON.stringify(got)}${ok ? '' : `  atteso ${JSON.stringify(want)}`}`)
}
const fat = (o: Partial<Invoice>): Invoice => ({
  id: 'x', direction: 'emessa', docType: 'TD01', number: '1', issuedOn: '2026-07-01', counterpartyName: 'C', counterpartyVat: null, clientId: 'c',
  taxable: 1000, vatAmount: 220, total: 1220, sign: 1, dueDate: '2026-07-16', paidOn: null, ...o,
})
const oggi = '2026-09-10'
const f = [
  fat({ id: 'a', number: '10', issuedOn: '2026-07-01', paidOn: '2026-07-20' }),
  fat({ id: 'b', number: '11', issuedOn: '2026-08-01', dueDate: '2026-08-16' }),
]
is('emesso e incassato per mese', storicoDaFatture(f, oggi).map(m => [m.month, m.amount, m.paid]), [['2026-07-01', 1000, 1000], ['2026-08-01', 1000, 0]])
is('senza fatture non si inventa uno storico', storicoDaFatture([], oggi), [])
const ce = [{ month: '2026-06-01', amount: 900, paid: 0 }, { month: '2026-07-01', amount: 1000, paid: 1000 }, { month: '2026-08-01', amount: 1000, paid: 0 }, { month: '2026-09-01', amount: 1000, paid: 0 }]
const r = riscontri(f, ce, oggi)
is('solo ciò che non ha riscontro', r.map(x => [x.kind, x.month]), [['non_incassata', '2026-08-01']])
const r2 = riscontri(f, [...ce, { month: '2026-05-01', amount: 500, paid: 0 }], oggi)
is('prima del primo documento non si accusa nessuno', r2.some(x => x.month < '2026-07-01'), false)
is('competenza senza fattura nel mese', riscontri([f[0]], ce, oggi).map(x => [x.kind, x.month]).filter(x => x[0] === 'senza_fattura'), [['senza_fattura', '2026-08-01']])
is('nessuna fattura: nessun riscontro da fare', riscontri([], ce, oggi), [])
// §528 — fatturazione trimestrale: il lavoro è mensile, la fattura no
const trim = [{ billing: 'recurring', status: 'attivo', start_date: '2026-04-01', end_date: null, invoice_every: 3 }]
is('trimestrale: attesa solo a inizio ciclo', Array.from(mesiFatturaAttesi(trim, [], '2026-11-10')).sort(), ['2026-04-01', '2026-07-01', '2026-10-01'])
is('mensile: ogni mese fino al precedente', Array.from(mesiFatturaAttesi([{ ...trim[0], invoice_every: 1 }], [], '2026-07-10')).length, 3)
const ft = [fat({ id: 'q1', issuedOn: '2026-04-01', paidOn: '2026-04-20' }), fat({ id: 'q2', issuedOn: '2026-07-01', paidOn: '2026-07-20' })]
const ceT = ['2026-04-01', '2026-05-01', '2026-06-01', '2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01'].map(m => ({ month: m, amount: 1000, paid: 0 }))
is('i mesi di mezzo di un trimestre non sono errori', riscontri(ft, ceT, '2026-11-10', trim).filter(x => x.kind === 'senza_fattura').map(x => x.month), ['2026-10-01'])
is('senza accordi resta la lettura per competenza', riscontri(ft, ceT, '2026-11-10').filter(x => x.kind === 'senza_fattura').length, 5)
console.log(fail ? `\n${fail} controlli falliti` : '\nTutti i controlli passano')
if (fail) process.exit(1)
