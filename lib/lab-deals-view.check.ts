import { cleanIds, cleanPatch, dealCharts, isIsoDate, projectRows, stateOverview } from './lab-deals-view'
import type { RevenueStream, Installment } from './revenue'
let fail = 0
const is = (l: string, g: unknown, w: unknown) => { const ok = JSON.stringify(g) === JSON.stringify(w); if (!ok) fail++; console.log(`${ok ? 'OK ' : 'NO '} ${l.padEnd(56)} ${JSON.stringify(g)}${ok ? '' : ` atteso ${JSON.stringify(w)}`}`) }
const st = (id: string, o: Record<string, unknown> = {}) => ({ id, project_id: null, client_id: 'c1', label: id, billing: 'recurring', amount: 1000, status: 'attivo', start_date: '2026-04-01', end_date: null, ...o }) as unknown as RevenueStream
const today = '2026-12-04'
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const projects = [{ id: 'p1', name: 'Alfa', client_id: 'c1', deleted_at: null, start_date: '2026-04-01' }, { id: 'p2', name: 'Beta', client_id: 'c1', deleted_at: null, start_date: '2026-05-01' }, { id: 'p3', name: 'Gamma', client_id: 'c2', deleted_at: null }, { id: 'p4', name: 'Arch', client_id: 'c1', deleted_at: '2026-01-01' }]
const streams = [st('A', { project_id: 'p1' }), st('P', { billing: 'one_off', amount: 6000, project_id: 'p1' }), st('C', { status: 'concluso', client_id: 'c2', project_id: 'p3', amount: 500 }), st('B', { status: 'bozza', project_id: 'p2', amount: 999 })]
const coverage = new Map([['P', ['p1', 'p2']]])
const rows = projectRows(projects, streams, coverage, new Map([['P', new Map<string, number | null>([['p1', 0.75], ['p2', 0.25]])]]), new Map([['c1', 'Cliente Uno'], ['c2', 'Cliente Due']]), today)
is('i progetti archiviati non compaiono', rows.map(r => r.project.id), ['p3', 'p1', 'p2'])
is('quote scritte: 75/25 del pacchetto', rows.map(r => r.oneOff), [0, 4500, 1500])
is('canone solo sul progetto coperto, il concluso no', rows.map(r => r.monthly), [0, 1000, 0])
is('avvio ufficiale diverso dall’accordo', rows.map(r => r.startMismatch), [false, false, true])
is('stati', rows.map(r => r.state), ['concluso', 'attivo', 'attivo'])
const eq = projectRows(projects, streams, coverage, new Map(), new Map(), today)
is('senza quote: parti uguali', eq.map(r => r.oneOff), [3000, 3000, 0])
is('data ISO valida', [isIsoDate('2026-02-30'), isIsoDate('2026-07-01'), isIsoDate('2019-01-01'), isIsoDate('x')], [false, true, false, false])
is('id: vuoti, doppi e non validi', [cleanIds([]), cleanIds(['x']), cleanIds([U(1), U(1)])], ['Seleziona almeno un elemento', 'Selezione non valida', [U(1)]])
is('massiva: l’importo non si cambia', cleanPatch({ amount: 5 }, { amount: false }), 'L’importo si cambia un accordo per volta')
is('singola: importo valido', cleanPatch({ amount: 1500.456 }, { amount: true }), { amount: 1500.46 })
is('fine prima dell’avvio', cleanPatch({ start_date: '2026-06-01', end_date: '2026-05-01' }, { amount: true }), 'La fine non può precedere l’avvio')
is('stato inventato', cleanPatch({ status: 'boh' }, { amount: true }), 'Stato non valido')
is('data null = cancella', cleanPatch({ start_date: null }, { amount: true }), { start_date: null })
const ch = dealCharts({ streams, installments: [{ id: 'i', stream_id: 'A', due_month: '2026-06-01', amount: 500, invoiced: true, paid: false, label: null }] as Installment[], coverage, clients: new Map([['c1', 'Cliente Uno']]), today })
is('sei grafici', Object.keys(ch).length, 6)
is('pacchetti: solo gli accordi su più progetti', ch.pacchetti.rows.map(r => r.id), ['P'])
is('calendario: fatturato dichiarato', ch.calendario.rows[0].values, { due: 500, invoiced: 500, paid: 0 })
is('clienti: la bozza non conta (1000 + 0)', ch.clienti.rows.find(r => r.label === 'Cliente Uno')?.values, { monthly: 1000, oneOff: 6000 })
const fermi = [st('A', { project_id: 'p1' }), st('S', { status: 'sospeso', project_id: 'p1', amount: 700 })]
is('canone sospeso fuori dal progetto', projectRows(projects, fermi, new Map(), new Map(), new Map(), today).find(r => r.project.id === 'p1')?.monthly, 1000)
const chFermi = dealCharts({ streams: fermi, installments: [], coverage: new Map(), clients: new Map([['c1', 'Cliente Uno']]), today })
is('canone sospeso fuori da clienti e avvii', [chFermi.clienti.rows[0].values.monthly, chFermi.avvii.rows[0].values.monthly], [1000, 1000])
is('ma resta visibile nel grafico per stato', chFermi.stati.rows.find(r => r.id === 's-Sospeso')?.values.monthly, 700)
const ov = stateOverview(fermi, projectRows(projects, fermi, new Map(), new Map(), new Map(), today), new Map(), today)
is('panoramica: attivo e sospeso separati', ov.filter(r => r.metric === 'monthly').map(r => [r.state, r.item.amount]), [['attivo', 1000], ['sospeso', 700]])
is('panoramica: il progetto senza accordo non c’è', ov.filter(r => r.metric === 'progetti').map(r => r.item.id), ['p1'])
console.log(fail ? `${fail} controlli falliti` : 'Tutti i controlli passano'); process.exit(fail ? 1 : 0)
