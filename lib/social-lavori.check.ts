/* §512 — che cosa è lavoro social. Esegui: npx tsx lib/social-lavori.check.ts */
import { perimetroSocial, progettiDi, taskSocial, puoCreareIn, puoLavorareTask, puoVedereTask } from './social-lavori'
import { SOCIAL_SERVICE_TYPE } from './social'

let fail = 0
const is = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(`${ok ? 'OK ' : 'NO '} ${label.padEnd(60)} ${JSON.stringify(got)}${ok ? '' : `  atteso ${JSON.stringify(want)}`}`)
}
const progetti = [{ id: 's', service_type: SOCIAL_SERVICE_TYPE }, { id: 'l', service_type: 'lead_generation' }]
const profili = [{ id: 'a', app_role: 'smm' }, { id: 'm', app_role: 'manager' }]
const p = perimetroSocial(progetti, profili, [{ task_id: 't5', profile_id: 'a' }, { task_id: 't6', profile_id: 'm' }])
is('nello spazio social solo i progetti social', progettiDi(progetti, 'social').map(x => x.id), ['s'])
is('negli elenchi generali tutti gli altri', progettiDi(progetti, 'lavoro').map(x => x.id), ['l'])
is('task di progetto social, di chiunque', taskSocial({ id: 't1', project_id: 's', assignee_id: 'm' }, p), true)
is('task non social di una SMM', taskSocial({ id: 't2', project_id: 'l', assignee_id: 'a' }, p), true)
is('task senza progetto di una SMM', taskSocial({ id: 't3', assignee_id: 'a' }, p), true)
is('task di altri, non social', taskSocial({ id: 't4', project_id: 'l', assignee_id: 'm' }, p), false)
is('SMM fra gli assegnatari', taskSocial({ id: 't5', project_id: 'l', assignee_id: 'm' }, p), true)
is('senza assegnatario e senza progetto resta in Task', taskSocial({ id: 't7' }, p), false)
const chi = { io: 'a', progettiVisibili: new Set(['s']) }
const mia = { project_id: 'l', assignee_id: 'm', assegnatari: ['a'] }
const altrui = { project_id: 's', assignee_id: 'm', assegnatari: [] }
const fuori = { project_id: 'x', assignee_id: 'm', assegnatari: [] }
is('la mia si vede e si lavora anche fuori dal social', [puoVedereTask(mia, chi), puoLavorareTask(mia, chi)], [true, true])
is('di un collega su un mio progetto: si vede, non si tocca', [puoVedereTask(altrui, chi), puoLavorareTask(altrui, chi)], [true, false])
is('di un progetto non assegnato: niente', [puoVedereTask(fuori, chi), puoLavorareTask(fuori, chi)], [false, false])
is('senza progetto e non mia: niente', puoVedereTask({ assignee_id: 'm', assegnatari: [] }, chi), false)
is('creo solo nei progetti dei miei clienti', [puoCreareIn('s', chi), puoCreareIn('x', chi), puoCreareIn(null, chi)], [true, false, false])

console.log(fail ? `\n${fail} controlli falliti` : '\nTutti i controlli passano')
if (fail) process.exit(1)
