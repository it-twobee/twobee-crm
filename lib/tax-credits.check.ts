/* Conto crediti d'imposta. Esegui: npx tsx lib/tax-credits.check.ts */
import { contoCrediti, type TaxCredit, type TaxCreditUse } from './tax-credits'
let fail = 0
const is = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(`${ok ? 'OK ' : 'NO '} ${label.padEnd(64)} ${JSON.stringify(got)}${ok ? '' : `  atteso ${JSON.stringify(want)}`}`)
}
const c = (id: string, amount: number, extra: Partial<TaxCredit> = {}): TaxCredit => ({ id, assignedOn: '2026-12-01', grantor: 'iCura', kind: '', amount, expiresOn: null, ...extra })
const u = (id: string, amount: number, extra: Partial<TaxCreditUse> = {}): TaxCreditUse => ({ id, creditId: null, usedOn: '2026-12-10', amount, ...extra })
const oggi = '2026-12-15'

is('senza utilizzi il saldo è la cessione', contoCrediti([c('a', 13176)], [], oggi).saldo, 13176)
is('un utilizzo riduce il saldo', contoCrediti([c('a', 13176)], [u('x', 4000)], oggi).saldo, 9176)
is('saldo = entrate − utilizzi', (() => { const a = contoCrediti([c('a', 100), c('b', 50)], [u('x', 30)], oggi); return [a.entrate, a.utilizzi, a.saldo] })(), [150, 30, 120])
const sc = contoCrediti([c('a', 1000, { expiresOn: '2026-12-01', assignedOn: '2026-01-01' }), c('b', 1000)], [u('x', 400, { usedOn: '2026-06-01' })], oggi)
is('quota non usata di un credito scaduto non è utilizzabile', [sc.scaduto, sc.utilizzabile], [600, 1000])
is('l\'utilizzo va prima al credito che scade prima', sc.rows.map(r => [r.id, r.used]), [['a', 400], ['b', 0]])
const fin = contoCrediti([c('a', 1000, { expiresOn: '2026-12-31' })], [], oggi)
is('in scadenza entro 90 giorni', [fin.inScadenza, fin.rows[0].expiringSoon], [1000, true])
is('senza scadenza non scade mai', contoCrediti([c('a', 1000)], [], '2030-01-01').rows[0].expired, false)
const sco = contoCrediti([c('a', 100)], [u('x', 150)], oggi)
is('un utilizzo oltre il disponibile resta scoperto', [sco.scoperto, sco.saldo], [50, -50])
is('un utilizzo non finisce su un credito non ancora ceduto', contoCrediti([c('a', 100, { assignedOn: '2026-12-20' })], [u('x', 30, { usedOn: '2026-12-10' })], oggi).scoperto, 30)
console.log(fail ? `\n${fail} controlli falliti` : '\nTutti i controlli passano')
if (fail) process.exit(1)
