/* §516 — il calendario del flusso mensile. Esegui: npx tsx lib/social-calendario.check.ts */
import { TAPPE, eventiDelMese, giornoDi, griglia, meseAccanto } from './social-calendario'

let fail = 0
const is = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(`${ok ? 'OK ' : 'NO '} ${label.padEnd(60)} ${JSON.stringify(got)}${ok ? '' : `  atteso ${JSON.stringify(want)}`}`)
}
is('gennaio 2027: pubblicazione il primo lunedì', giornoDi('2027-01', 'pubblicazione'), '2027-01-04')
is('seconda settimana', giornoDi('2027-01', 'realizzazione'), '2027-01-11')
is('quarta settimana', giornoDi('2027-01', 'shooting'), '2027-01-25')
is('un festivo scivola avanti (8 dicembre)', giornoDi('2026-12', 'realizzazione') > '2026-12-13' || giornoDi('2026-12', 'realizzazione') === '2026-12-14', true)
const ev = eventiDelMese('2027-01', [{ id: 'c', nome: 'Cliente' }], [{ id: 's', nome: 'Smm' }, { id: 't', nome: 'Altra' }], [])
is('un brainstorming per SMM', ev.filter(e => e.tappa === 'brainstorming').length, 2)
is('le altre tappe una per cliente', ev.filter(e => e.tappa !== 'brainstorming').length, TAPPE.length - 1)
const spostato = eventiDelMese('2027-01', [{ id: 'c', nome: 'Cliente' }], [], [{ period: '2027-01', kind: 'shooting', subject_id: 'c', day: '2027-01-28', done: true, note: 'ok' }])
is('la modifica vince sulla regola', spostato.find(e => e.tappa === 'shooting'), { mese: '2027-01', tappa: 'shooting', soggetto: { id: 'c', nome: 'Cliente' }, giorno: '2027-01-28', fatto: true, nota: 'ok', spostato: true })
is('si va avanti di anno', [meseAccanto('2026-12', 1), meseAccanto('2027-01', -1)], ['2027-01', '2026-12'])
const g = griglia('2027-02')
is('griglia a settimane intere', [g.length % 7, g[0] <= '2027-02-01', g.includes('2027-02-28')], [0, true, true])
console.log(fail ? `\n${fail} controlli falliti` : '\nTutti i controlli passano')
if (fail) process.exit(1)
