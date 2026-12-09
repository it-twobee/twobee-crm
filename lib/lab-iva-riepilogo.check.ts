import { ivaRiepilogo } from './lab-iva-riepilogo'
import type { VatQuarter } from './lab-resources-analytics'
let fail = 0
const is = (n: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) { fail++; console.error('✗', n, got, want) } }
const q = (key: string, x: Partial<VatQuarter>): VatQuarter => ({ key, label: key, sales: 0, purchases: 0, balance: 0, paid: null, gap: null, deadline: '2099-01-01', state: 'da_versare', docIds: [], ...x })
const today = '2026-12-09'
const r = ivaRiepilogo([
  q('2026-T1', { balance: 3000, paid: 3000, gap: 0, state: 'versata', deadline: '2026-05-16', docIds: ['a'] }),
  q('2026-T2', { balance: 2500, deadline: '2026-08-20' }),
  q('2026-T3', { balance: 1800, deadline: '2026-11-16' }),
  q('2026-T4', { balance: 900, deadline: '2027-03-16' }),
  q('2025-T4', { balance: -400, deadline: '2026-03-16', state: 'credito' }),
], today)
is('versata', r.versata, 3000)
is('scaduta: T2 + T3', r.scadutaDaVersare, 4300)
is('da versare (non scaduta): niente, T4 è ancora aperto', r.daVersare, 0)
is('T4 in corso: stima, non debito', r.inCorsoStima, 900)
is('credito non è debito', r.aCredito, 400)
is('prossima scadenza = T4', r.prossima?.key, '2026-T4')
is('ordine: dal più recente', r.righe.map(x => x.key), ['2026-T4', '2026-T3', '2026-T2', '2026-T1', '2025-T4'])
is('stati', r.righe.map(x => x.stato), ['in_corso', 'scaduta', 'scaduta', 'versata', 'a_credito'])
const dopo = ivaRiepilogo([q('2026-T3', { balance: 1800, deadline: '2026-11-16' })], '2026-11-01')
is('T3 chiuso al 30/9, non ancora scaduto = da versare', dopo.righe[0].stato, 'da_versare')
if (fail) { console.error(`${fail} falliti`); process.exit(1) }
console.log('Tutti i controlli passano.')
