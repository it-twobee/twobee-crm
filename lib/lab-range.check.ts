import { parseOverviewRange, monthsBetween } from '@/lib/lab-range'
let n = 0
const eq = (a: unknown, b: unknown, msg: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error('FAIL', msg, a, b); process.exit(1) } n++ }
const today = '2026-12-05'
const y = parseOverviewRange({}, today)
eq([y.mode, y.from, y.to, y.upTo, y.months.length], ['mese', '2026-12-01', '2026-12-31', '2026-12-05', 1], 'predefinito: il mese in corso')
const t2 = parseOverviewRange({ p: 't2', a: '2026' }, today)
eq([t2.from, t2.to, t2.months], ['2026-04-01', '2026-06-30', ['2026-04-01', '2026-05-01', '2026-06-01']], 'secondo trimestre')
eq(parseOverviewRange({ p: 't4' }, today).months.length, 3, 'il quarto trimestre include dicembre in corso')
eq(parseOverviewRange({ p: 't1', a: '2027' }, today).started, false, 'periodo futuro non iniziato')
eq(parseOverviewRange({ m: '2026-03' }, today).mode, 'mese', 'il vecchio ?m= apre il mese')
const l = parseOverviewRange({ p: 'libero', dal: '2026-02-10', al: '2026-04-20' }, today)
eq([l.mode, l.months.length, l.issue], ['libero', 3, null], 'intervallo libero')
eq(parseOverviewRange({ p: 'libero', dal: '2026-05-10', al: '2026-04-20' }, today).issue !== null, true, 'intervallo invertito segnalato')
eq(parseOverviewRange({ p: 'libero', dal: '2026-02-31', al: '2026-04-20' }, today).mode, 'anno', 'data inesistente: torna all’anno')
eq(monthsBetween('2025-11-15', '2026-02-01'), ['2025-11-01', '2025-12-01', '2026-01-01', '2026-02-01'], 'a cavallo d’anno')
console.log(`Tutti i controlli passano (${n})`)
