/* §520 — dati obbligatori del profilo. Esegui: npx tsx lib/profilo-completo.check.ts */
import { datiMancanti } from './profilo-completo'

let fail = 0
const is = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(`${ok ? 'OK ' : 'NO '} ${label.padEnd(50)} ${JSON.stringify(got)}${ok ? '' : `  atteso ${JSON.stringify(want)}`}`)
}
is('completo', datiMancanti({ full_name: 'Anna Rossi', phone: '+39 333 1234567' }), [])
is('manca il cognome', datiMancanti({ full_name: 'Anna', phone: '3331234567' }), ['nome e cognome'])
is('manca il telefono', datiMancanti({ full_name: 'Anna Rossi', phone: null }), ['telefono'])
is('manca tutto', datiMancanti({ full_name: ' ', phone: '' }), ['nome e cognome', 'telefono'])
is('senza profilo non si dice niente', datiMancanti(null), [])
console.log(fail ? `\n${fail} controlli falliti` : '\nTutti i controlli passano')
if (fail) process.exit(1)
