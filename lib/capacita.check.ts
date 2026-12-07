/* §533 — ruolo, capacità, ambito. Esegui: npx tsx lib/capacita.check.ts */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CAPACITA, ambitoPersone, puo, type Soggetto } from './capacita'

let fail = 0
const is = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(`${ok ? 'OK ' : 'NO '} ${label.padEnd(64)} ${JSON.stringify(got)}${ok ? '' : `  atteso ${JSON.stringify(want)}`}`)
}
const super_: Soggetto = { email: 'm.lucci@twobee.it', app_role: 'super_admin' }
const admin: Soggetto = { app_role: 'admin' }
const manager: Soggetto = { app_role: 'manager' }
const managerSocial: Soggetto = { app_role: 'manager', permessi: [] }
const it: Soggetto = { app_role: 'junior', permessi: ['is_it_manager'] }
const comm: Soggetto = { app_role: 'commerciale' }
const mv: Soggetto = { app_role: 'commerciale', permessi: ['is_sales_manager'] }

is('un responsabile gerarchico non legge i cedolini', puo(manager, 'hr.cedolini'), false)
is('né gli economics', puo(manager, 'economics.leggere'), false)
is('l\'admin sì', [puo(admin, 'hr.cedolini'), puo(admin, 'economics.leggere')], [true, true])
is('un manager social non entra in Vendite', puo(managerSocial, 'vendite.portale'), false)
is('l\'IT Manager riceve i feedback ma non vede l\'HR', [puo(it, 'feedback.it'), puo(it, 'hr.cedolini'), puo(it, 'hr.richieste.vedere')], [true, false, false])
is('il manager vendite governa e invita, non legge gli economics', [puo(mv, 'vendite.governare'), puo(mv, 'vendite.invitare'), puo(mv, 'economics.leggere')], [true, true, false])
is('un commerciale semplice non governa né invita', [puo(comm, 'vendite.portale'), puo(comm, 'vendite.governare'), puo(comm, 'vendite.invitare')], [true, false, false])
is('privacy e sicurezza sono del solo super admin', [puo(super_, 'privacy.pubblicare'), puo(admin, 'privacy.pubblicare'), puo(admin, 'sicurezza.governare')], [true, false, false])
is('il manager decide le richieste? no: le vede soltanto', [puo(manager, 'hr.richieste.vedere'), puo(manager, 'hr.richieste.decidere')], [true, false])

const unita = [{ id: 'top', lead_id: 'dir', parent_id: null }, { id: 'mkt', lead_id: 'm1', parent_id: 'top' }, { id: 'soc', lead_id: 'm2', parent_id: 'mkt' }, { id: 'dig', lead_id: 'm3', parent_id: 'top' }]
const membri = [{ unit_id: 'mkt', profile_id: 'a' }, { unit_id: 'soc', profile_id: 'b' }, { unit_id: 'dig', profile_id: 'c' }]
const m1 = ambitoPersone({ id: 'm1', app_role: 'manager' }, unita, membri)!
is('l\'ambito del manager: i suoi riporti e quelli delle aree sotto, più lui', Array.from(m1).sort(), ['a', 'b', 'm1', 'm2'])
is('non vede le persone di un\'altra area', m1.has('c'), false)
is('l\'admin ha ambito pieno', ambitoPersone({ id: 'x', app_role: 'admin' }, unita, membri), null)
is('chi non è manager vede solo sé stesso', Array.from(ambitoPersone({ id: 'z', app_role: 'junior' }, unita, membri)!), ['z'])

console.log('\n— Le pagine usano la capacità, non un controllo sui ruoli —')
const hr = readFileSync(join(process.cwd(), 'app/(dashboard)/hr/page.tsx'), 'utf8')
is('HR: le buste paga passano da puo(\'hr.cedolini\')', hr.includes("puo(") && hr.includes("'hr.cedolini'"), true)
is('HR: i riporti passano da ambitoPersone', hr.includes('ambitoPersone('), true)
is('ogni capacità ha un nome e chi la ha', CAPACITA.every(c => c.nome && c.chi), true)
console.log(fail ? `\n${fail} controlli falliti` : '\nTutti i controlli passano')
if (fail) process.exit(1)
