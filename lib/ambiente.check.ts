/* La copia di test. Esegui: npx tsx lib/ambiente.check.ts */
import { readFileSync } from 'node:fs'
import { ammessoInTest, eTest } from './ambiente'

let fail = 0
const is = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(`${ok ? 'OK ' : 'NO '} ${label.padEnd(60)} ${JSON.stringify(got)}${ok ? '' : `  atteso ${JSON.stringify(want)}`}`)
}
is('test solo se lo dice la variabile', [eTest('test'), eTest('production'), eTest(''), eTest(undefined)], [true, false, false, false])
is('entra il super admin', ammessoInTest({ app_role: 'super_admin' }), true)
is('non entra un admin', ammessoInTest({ email: 'a@twobee.it', app_role: 'admin' }), false)
is('senza profilo non si entra', ammessoInTest(null), false)
is('il middleware lo applica', readFileSync('middleware.ts', 'utf8').includes('ammessoInTest'), true)
is('la variabile arriva al build', readFileSync('Dockerfile', 'utf8').includes('ARG NEXT_PUBLIC_AMBIENTE'), true)
const sql = readFileSync('scripts/ambiente-test/pulisci.sql', 'utf8')
is('la pulizia si ferma fuori dalla copia di test', sql.includes('_ambiente_test') && sql.includes('RAISE EXCEPTION'), true)
console.log(fail ? `\n${fail} controlli falliti` : '\nTutti i controlli passano')
if (fail) process.exit(1)
