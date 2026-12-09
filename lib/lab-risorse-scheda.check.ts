import { schedaRisorsa } from './lab-risorse-scheda'
let fail = 0
const is = (n: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) { fail++; console.error('✗', n, got, want) } }
const person = { id: 'p1', full_name: 'Mario Rossi', contract_kind: 'indeterminato', gross_year: 26000, months: 14, fte: 1, hired_on: '2025-01-01', is_active: true, status: 'attiva', tfr_opening: 0 }
const slip = (month: string, x: Record<string, unknown> = {}) => ({ id: `s${month}`, person_id: 'p1', month, total_earnings: 1857.14, net_paid: 1500, irpef: 150, surcharges: 20, employee_contrib: 170, employer_contrib: 500, inail: 30, tfr_accrued: 137, thirteenth: 0, fourteenth: 0, other_employer: 0, contributory_base: 1857.14, taxable_base: 1687, rounding: 0, ...x })
const params = { year: 2026, inps_employer_pct: 0.3, inail_pct: 0.01 }

const s = schedaRisorsa(person, [slip('2026-10-01'), slip('2026-11-01'), slip('2026-12-01', { thirteenth: 1857.14 })], [params], [], '2026-11-01')
is('stato ok', s.stato, 'ok')
is('lordo mese', s.mese.lordo, 1857.14)
is('netto mese', s.mese.netto, 1500)
is('cumulato: due mesi a novembre', [s.anniCedolini, s.anno.lordo], [2, 3714.28])
is('dicembre non entra nel cumulato di novembre', s.anno.tredicesima, 0)
is('contributi azienda noti', s.mese.contributiAzienda, 500)

const no = schedaRisorsa(person, [slip('2026-10-01')], [params], [], '2026-11-01')
is('senza cedolino del mese', [no.stato, no.mese.lordo, no.mese.netto], ['senza_cedolino', null, null])
is('ma il cumulato resta', no.anno.lordo, 1857.14)

const nullo = schedaRisorsa(person, [slip('2026-11-01', { employer_contrib: null })], [params], [], '2026-11-01')
is('oneri azienda mancanti = n/d, non zero', [nullo.mese.contributiAzienda, nullo.mese.costoStimato], [null, true])

const senzaParams = schedaRisorsa(person, [slip('2026-11-01')], [], [], '2026-11-01')
is('senza parametri dell’anno: costo n/d e maturati n/d', [senzaParams.mese.costo, senzaParams.maturati], [null, null])

const dup = schedaRisorsa(person, [slip('2026-11-01'), { ...slip('2026-11-01'), id: 'altro' }], [params], [], '2026-11-01')
is('due cedolini nello stesso mese', [dup.stato, dup.mese.lordo], ['piu_cedolini', null])

const prof = schedaRisorsa({ ...person, contract_kind: 'piva_ordinario' }, [], [params], [], '2026-11-01')
is('professionista: non ha scheda cedolino', prof.stato, 'non_dipendente')
if (fail) { console.error(`${fail} falliti`); process.exit(1) }
console.log('Tutti i controlli passano.')
