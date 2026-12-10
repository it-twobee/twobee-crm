import { conta, filtra, FILTRI_VUOTI, intervallo, ordina, perCampagna, perFatturato, perMotivo, sezioneDi, type RigaGrowth } from './growth'
import type { Fase } from './sales-stages'

let ko = 0
const is = (n: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) { ko++; console.error('✗', n, JSON.stringify(got), '≠', JSON.stringify(want)) } }
const F = (chiave: string, ruolo: Fase['ruolo']): Fase => ({ chiave, etichetta: chiave, ruolo, tinta: 'neutro', ordine: 1, attiva: true })
const fasi = [F('n', 'nuovo'), F('c', 'in_corso'), F('p', 'sospeso'), F('v', 'vinto'), F('x', 'perso')]

is('nuovo → nuovi', sezioneDi(fasi, 'n'), 'nuovi')
is('in corso → in contatto', sezioneDi(fasi, 'c'), 'contatto')
is('sospeso (pending) → in contatto, non perso', sezioneDi(fasi, 'p'), 'contatto')
is('vinto → acquisiti', sezioneDi(fasi, 'v'), 'acquisiti')
is('perso → persi', sezioneDi(fasi, 'x'), 'persi')
is('fase sconosciuta → fuori, non inventata', sezioneDi(fasi, 'zzz'), null)
is('rinominare la chiave non cambia la sezione', sezioneDi([F('chiuso_vinto', 'vinto')], 'chiuso_vinto'), 'acquisiti')

const R = (id: string, azienda: string, sezione: RigaGrowth['sezione'], arrivo: string | null, campagna: string, rango: number | null = null, motivo: string | null = null): RigaGrowth =>
  ({ id, azienda, sezione, arrivo, campagna, piattaforma: null, fatturato: rango === null ? null : `r${rango}`, fatturatoRango: rango, motivo })
const righe = [
  R('1', 'Alfa', 'nuovi', '2026-12-09', 'Lancio', 4),
  R('2', 'Èbano', 'contatto', '2026-12-01', 'Lancio', 2),
  R('3', 'Gamma', 'acquisiti', '2026-11-20', 'Scaling', 3),
  R('4', 'Delta', 'persi', '2026-11-02', 'Scaling', null, 'Prezzo'),
  R('5', 'Zeta', 'persi', null, 'Senza campagna', 1, 'Prezzo'),
]
const oggi = '2026-12-10'

is('intervallo oggi', intervallo('oggi', oggi), { dal: oggi, al: oggi })
is('ultimi 7 giorni include oggi: 6 giorni indietro', intervallo('7', oggi), { dal: '2026-12-04', al: oggi })
is('mese corrente', intervallo('mese', oggi), { dal: '2026-12-01', al: oggi })
is('mese scorso a cavallo d’anno', intervallo('mese_scorso', '2027-01-15'), { dal: '2026-12-01', al: '2026-12-31' })
is('anno', intervallo('anno', oggi), { dal: '2026-01-01', al: oggi })
is('personalizzato invertito si raddrizza', intervallo('custom', oggi, '2026-12-05', '2026-12-01'), { dal: '2026-12-01', al: '2026-12-05' })
is('personalizzato con data non valida: senza quel limite', intervallo('custom', oggi, '2026-13-45', '2026-12-01'), { dal: null, al: '2026-12-01' })

is('da sempre tiene anche il lead senza data', filtra(righe, FILTRI_VUOTI, oggi).length, 5)
is('un periodo esclude il lead senza data', filtra(righe, { ...FILTRI_VUOTI, periodo: '30' }, oggi).map(r => r.id), ['1', '2', '3'])
is('estremi inclusi', filtra(righe, { ...FILTRI_VUOTI, periodo: 'custom', dal: '2026-11-20', al: '2026-12-01' }, oggi).map(r => r.id), ['2', '3'])
is('ricerca senza accenti e maiuscole', filtra(righe, { ...FILTRI_VUOTI, q: 'EBANO' }, oggi).map(r => r.id), ['2'])
is('ricerca per campagna', filtra(righe, { ...FILTRI_VUOTI, q: 'scaling' }, oggi).map(r => r.id), ['3', '4'])
is('filtro sezione', filtra(righe, { ...FILTRI_VUOTI, sezione: 'persi' }, oggi).map(r => r.id), ['4', '5'])
is('filtro campagne', filtra(righe, { ...FILTRI_VUOTI, campagne: ['Lancio'] }, oggi).map(r => r.id), ['1', '2'])
is('i conteggi delle sezioni non si azzerano scegliendone una', conta(filtra(righe, { ...FILTRI_VUOTI, sezione: 'persi' }, oggi, { sezione: true })), { nuovi: 1, contatto: 1, acquisiti: 1, persi: 2, totale: 5 })

is('ordine per fatturato asc: il non dichiarato resta in fondo anche in questo verso', ordina(righe, 'fatturato', 'asc').map(r => r.id), ['5', '2', '3', '1', '4'])
is('fatturato desc: 4,3,2,1 poi vuoto', ordina(righe, 'fatturato', 'desc').map(r => r.id), ['1', '3', '2', '5', '4'])
is('arrivo desc: il più recente prima, senza data in fondo', ordina(righe, 'arrivo', 'desc').map(r => r.id), ['1', '2', '3', '4', '5'])
is('azienda asc senza accenti', ordina(righe, 'azienda', 'asc').map(r => r.azienda), ['Alfa', 'Delta', 'Èbano', 'Gamma', 'Zeta'])

is('per campagna', perCampagna(righe).map(c => [c.campagna, c.totale]), [['Lancio', 2], ['Scaling', 2], ['Senza campagna', 1]])
is('per motivo: solo i persi', perMotivo(righe), [{ motivo: 'Prezzo', quanti: 2 }])
is('per fatturato: non dichiarato in fondo', perFatturato(righe).map(x => x.fascia).slice(-1), ['Non dichiarato'])

if (ko) { console.error(`${ko} falliti`); process.exit(1) }
console.log('Tutti i controlli passano.')
