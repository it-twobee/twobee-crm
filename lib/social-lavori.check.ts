/* §512, §514 — che cosa è lavoro social, e chi lo tocca. Esegui: npx tsx lib/social-lavori.check.ts */
import { diSocial, passa, senzaResponsabile, progettiSocial, puoAssegnareTask, puoCreareIn, puoLavorareTask, puoVedereTask, senzaSocial } from './social-lavori'
import { SOCIAL_SERVICE_TYPE } from './social'

let fail = 0
const is = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(`${ok ? 'OK ' : 'NO '} ${label.padEnd(60)} ${JSON.stringify(got)}${ok ? '' : `  atteso ${JSON.stringify(want)}`}`)
}
const progetti = [{ id: 's', service_type: SOCIAL_SERVICE_TYPE }, { id: 'l', service_type: 'lead_generation' }]
const social = progettiSocial(progetti)
is('negli elenchi generali niente social', senzaSocial(progetti).map(p => p.id), ['l'])
is('solo la task di un progetto social è social', [diSocial({ project_id: 's' }, social), diSocial({ project_id: 'l' }, social), diSocial({}, social)], [true, false, false])

const smm = { io: 'a', progettiVisibili: new Set(['s']), gestione: false, solaLettura: false }
const capo = { ...smm, io: 'c', gestione: true }
const mia = { project_id: 'l', assignee_id: 'm', assegnatari: ['a'] }
const altrui = { project_id: 's', assignee_id: 'm', assegnatari: [] }
const fuori = { project_id: 'x', assignee_id: 'm', assegnatari: [] }
is('la mia si vede e si lavora anche fuori dal social', [puoVedereTask(mia, smm), puoLavorareTask(mia, smm)], [true, true])
is('di un collega su un mio progetto: si vede, non si tocca', [puoVedereTask(altrui, smm), puoLavorareTask(altrui, smm)], [true, false])
const libera = { project_id: 's', assignee_id: null, assegnatari: [] }
is('senza responsabile su un mio progetto: la lavoro; fuori dai miei no', [senzaResponsabile(libera), puoLavorareTask(libera, smm), puoLavorareTask({ ...libera, project_id: 'x' }, smm)], [true, true, false])
is('di un progetto non assegnato: niente', [puoVedereTask(fuori, smm), puoLavorareTask(fuori, smm)], [false, false])
is('chi governa lavora quelle dei suoi progetti', [puoLavorareTask(altrui, capo), puoLavorareTask(fuori, capo)], [true, false])
is('assegna solo chi governa, sui progetti social', [puoAssegnareTask(altrui, capo), puoAssegnareTask(altrui, smm), puoAssegnareTask(mia, capo)], [true, false, false])
is('sola lettura non scrive', [puoLavorareTask(mia, { ...smm, solaLettura: true }), puoCreareIn('s', { ...smm, solaLettura: true })], [false, false])
is('creo solo nei progetti del mio perimetro', [puoCreareIn('s', smm), puoCreareIn('x', smm), puoCreareIn(null, smm)], [true, false, false])

const t = (due_date: string | null, status = 'da_fare', assignee_id: string | null = null) => ({ due_date, status, assignee_id, assegnatari: [] })
is('in ritardo', [passa(t('2026-11-29'), 'ritardo', '2026-11-30'), passa(t('2026-11-29', 'completato'), 'ritardo', '2026-11-30')], [true, false])
is('sette giorni', [passa(t('2026-12-07'), 'settimana', '2026-11-30'), passa(t('2026-12-08'), 'settimana', '2026-11-30')], [true, false])
is('senza assegnatario', [passa(t(null), 'senza', '2026-11-30'), passa(t(null, 'da_fare', 'm'), 'senza', '2026-11-30')], [true, false])
console.log(fail ? `\n${fail} controlli falliti` : '\nTutti i controlli passano')
if (fail) process.exit(1)
