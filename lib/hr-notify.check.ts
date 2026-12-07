/* §520 — chi riceve l'avviso di una richiesta HR. Esegui: npx tsx lib/hr-notify.check.ts */
import { destinatariRichiesta, type PersonaHr } from './hr-notify'

let fail = 0
const is = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(`${ok ? 'OK ' : 'NO '} ${label.padEnd(58)} ${JSON.stringify(got)}${ok ? '' : `  atteso ${JSON.stringify(want)}`}`)
}
const p = (id: string, app_role: string, extra: Partial<PersonaHr> = {}): PersonaHr => ({ id, email: `${id}@x.it`, app_role, is_active: true, ...extra })
const profili = [p('sa', 'super_admin', { email: 'm.lucci@twobee.it' }), p('ad', 'admin'), p('m1', 'manager'), p('m2', 'manager'), p('j', 'junior'), p('off', 'admin', { is_active: false })]
const unita = [{ id: 'u1', lead_id: 'm1' }, { id: 'u2', lead_id: 'm2' }]
const membri = [{ unit_id: 'u1', profile_id: 'j' }]
is('admin e super admin sempre; manager solo se è il suo responsabile', destinatariRichiesta('j', profili, unita, membri), ['sa', 'ad', 'm1'])
is('un manager senza riporto non riceve niente', destinatariRichiesta('j', profili, unita, membri).includes('m2'), false)
is('mai a chi scrive', destinatariRichiesta('ad', profili, unita, membri).includes('ad'), false)
is('un account disattivato non riceve', destinatariRichiesta('j', profili, unita, membri).includes('off'), false)
is('senza unità: solo gli admin', destinatariRichiesta('j', profili, unita, []), ['sa', 'ad'])
const gerarchia = [{ id: 'top', lead_id: 'm2', parent_id: null }, { id: 'u1', lead_id: 'm1', parent_id: 'top' }]
is('il responsabile dell\'unità sopra risponde anche di quelle sotto', destinatariRichiesta('j', profili, gerarchia, membri), ['sa', 'ad', 'm1', 'm2'])
console.log(fail ? `\n${fail} controlli falliti` : '\nTutti i controlli passano')
if (fail) process.exit(1)
