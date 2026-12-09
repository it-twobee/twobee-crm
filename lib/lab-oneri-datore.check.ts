import { oneriDatore } from './lab-oneri-datore'
import { resourceChecks } from './lab-resources-audit'
let fail = 0
const is = (n: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) { fail++; console.error('✗', n, got, want) } }
const people = [
  { id: 'm', full_name: 'Michele', contract_kind: 'indeterminato' },
  { id: 's', full_name: 'Sabrina', contract_kind: 'apprendistato' },
]
const slip = (id: string, person: string, base: number, emp: number, month = '2026-06-01', extra: Record<string, unknown> = {}) => ({ id, person_id: person, month, contributory_base: base, employee_contrib: emp, employer_contrib: null, total_earnings: base, net_paid: 0, ...extra })
const slips = [slip('a', 'm', 1730, 246.62), slip('b', 's', 1409, 0)]
const params = [{ year: 2026 }]
const f24 = [{ id: 'h', month: '2026-06-01', inps: 802, total: 802 }]
const r = oneriDatore(people, slips, params, f24, [], [], '2026-06-01')
const m = r.find(x => x.personId === 'm')!, s = r.find(x => x.personId === 's')!
is('Michele: 802 − 246,62 − 43,82 = 511,56 (29,57%)', [m.employer, m.fonte], [511.56, 'f24'])
is('Sabrina apprendista: aliquota di legge', [s.employer, s.fonte], [43.82, 'legge'])

const fuori = oneriDatore(people, slips, params, [{ id: 'h', month: '2026-06-01', inps: 1500, total: 1500 }], [], [], '2026-06-01')
is('INPS fuori banda (conguagli/sanzioni): n/d, non spalmato', fuori.find(x => x.personId === 'm')!.employer, null)
is('senza F24 del mese: n/d col motivo', oneriDatore(people, slips, params, [], [], [], '2026-06-01').find(x => x.personId === 'm')!.perche, 'Nessun F24 con l’INPS di questo mese.')
is('senza parametri dell’anno: n/d', oneriDatore(people, slips, [], f24, [], [], '2026-06-01')[0].employer, null)
const daRighe = oneriDatore(people, slips, params, [], [{ doc_id: 'd1', kind: 'inps', period: '2026-06-01', amount: 802 }], [{ id: 'd1' }], '2026-06-01')
is('senza riepilogo hr_f24: usa le righe INPS del modello', daRighe.find(x => x.personId === 'm')!.employer, 511.56)

// il riscontro: con l'F24 che spiega, il «da vedere» sparisce; senza, resta e dice perché
const base = { people, slips, hrInvoices: [], pdfs: [], originals: [], f24: [], f24Lines: [], hrF24: f24, params, allocations: [], txs: [], invoices: [], paidByInvoice: new Map<string, number>(), today: '2026-12-09' }
const c = resourceChecks(base).find(x => x.id === 'cedolini-datore')!
is('riscontro ok quando l’F24 spiega', c.status, 'ok')
const c2 = resourceChecks({ ...base, hrF24: [] }).find(x => x.id === 'cedolini-datore')!
is('riscontro da vedere quando manca l’F24', [c2.status, c2.items.length], ['warn', 1])
if (fail) { console.error(`${fail} falliti`); process.exit(1) }
console.log('Tutti i controlli passano.')
