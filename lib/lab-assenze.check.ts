import { giorniLavorativi, saldoAssenze } from './lab-assenze'
let fail = 0
const is = (n: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) { fail++; console.error('✗', n, got, want) } }
// 2026-12-07 è lunedì
is('lun–ven', giorniLavorativi('2026-12-07', '2026-12-13', '2026-01-01', '2026-12-31'), 5)
is('weekend escluso', giorniLavorativi('2026-12-12', '2026-12-13', '2026-01-01', '2026-12-31'), 0)
is('ristretto alla finestra', giorniLavorativi('2026-12-07', '2026-12-18', '2026-12-10', '2026-12-31'), 7)
const c = { annual_vacation_days: 26, annual_leave_hours: 56 }
const req = [
  { type: 'ferie', status: 'approved', start_date: '2026-08-03', end_date: '2026-08-14' },
  { type: 'ferie', status: 'approved', start_date: '2026-12-21', end_date: '2026-12-24' },
  { type: 'ferie', status: 'pending', start_date: '2026-11-02', end_date: '2026-11-02' },
  { type: 'ferie', status: 'rejected', start_date: '2026-03-02', end_date: '2026-03-06' },
  { type: 'permesso', status: 'approved', start_date: '2026-05-04', end_date: '2026-05-04', is_full_day: false, start_time: '10:00:00', end_time: '12:30:00' },
  { type: 'permesso', status: 'approved', start_date: '2026-06-10', end_date: '2026-06-10', is_full_day: true },
  { type: 'ferie', status: 'approved', start_date: '2025-08-04', end_date: '2025-08-08' },
]
const s = saldoAssenze(c, req, '2026-12-01', '2026-12-09')
is('ferie godute = 10 (agosto)', s.ferie.goduto, 10)
is('ferie programmate = 4 (21–24 dic)', s.ferie.programmato, 4)
is('ferie residue', s.ferie.residuo, 12)
is('maturato a dicembre = pieno diritto', s.ferie.maturato, 26)
is('permessi: 2,5 h + 8 h', s.permessi.goduto, 10.5)
is('permessi residui', s.permessi.residuo, 45.5)
is('richiesta in attesa contata a parte', s.inAttesa, 1)
const m = saldoAssenze(c, req, '2026-06-01', '2026-12-09')
is('giugno: ferie godute solo fino a fine giugno', m.ferie.goduto, 0)
is('giugno: maturato pro rata 6/12', m.ferie.maturato, 13)
const nc = saldoAssenze(null, req, '2026-12-01', '2026-12-09')
is('senza contratto il diritto è n/d, il goduto no', [nc.ferie.dirittoAnno, nc.ferie.residuo, nc.ferie.goduto], [null, null, 10])
if (fail) { console.error(`${fail} falliti`); process.exit(1) }
console.log('Tutti i controlli passano.')
