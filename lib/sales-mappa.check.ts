import { mappaContatti, esitoDi } from './sales-mappa'
import type { Voce } from './sales-timeline'

let n = 0
const ok = (c: boolean, m: string) => { n++; if (!c) { console.error('FAIL', m); process.exit(1) } }
let k = 0
const v = (giorno: string, type: Voce['type'], extra: Partial<Voce> = {}): Voce => ({ id: `v${++k}`, type, outcome: null, direction: null, stato: 'fatta', occurred_at: `${giorno}T10:00:00Z`, has_time: true, duration_min: null, content: null, google_event_id: null, autore: null, modificabile: true, ...extra })
const adesso = Date.parse('2026-12-07T10:00:00Z')

ok(mappaContatti([], adesso).totale === 0 && mappaContatti([], adesso).silenzioGiorni === null, 'senza voci: mappa vuota, nessun silenzio')

const storia = [
  v('2026-11-10', 'chiamata', { outcome: 'non_risposto' }),
  v('2026-11-11', 'chiamata', { outcome: 'segreteria' }),
  v('2026-11-12', 'whatsapp', { direction: 'uscita' }),
  v('2026-11-13', 'chiamata', { outcome: 'non_risposto' }),
  v('2026-11-14', 'whatsapp', { direction: 'entrata' }),
  v('2026-11-15', 'chiamata', { outcome: 'richiamare' }),
  v('2026-11-30', 'chiamata', { outcome: 'risposto' }),
  v('2026-12-01', 'nota', { content: 'Vuole un sito che si colleghi a Passepartout; il socio decide entro fine mese, serve audit.' }),
  v('2026-12-02', 'followup', { stato: 'in_programma' }),
  v('2026-12-03', 'chiamata', { outcome: 'non_risposto' }),
  v('2026-12-04', 'email', { direction: 'uscita' }),
]
const m = mappaContatti([...storia].reverse(), adesso)
ok(m.nodi[0].voce.occurred_at < m.nodi[1].voce.occurred_at, 'in ordine cronologico, qualunque sia l’ordine in ingresso')
ok(m.totale === 10, 'il follow-up in programma non è un’interazione')
const perche = (i: number) => m.nodi[i].perche
ok(perche(0) === 'Primo contatto', 'la prima è il primo contatto')
ok(!m.nodi[1].importante && !m.nodi[2].importante && !m.nodi[3].importante, 'le chiamate senza risposta di mezzo sono rumore')
ok(perche(4) === 'Prima risposta del cliente' && /Prima risposta/.test(perche(4)!), 'la prima risposta è importante')
ok(perche(5) === 'Ha chiesto di essere richiamato', 'la richiesta di richiamo è importante')
ok(/Ripresa dopo 15 giorni|Ha risposto dopo/.test(perche(6) ?? ''), 'la risposta dopo il silenzio è importante')
ok(m.nodi[7].importante && perche(7) === 'Nota con dettagli', 'una nota lunga è importante')
ok(m.nodi[9].importante && perche(9) === 'Ultima interazione', 'l’ultima è sempre segnata')
ok(m.nodi[1].dopoGiorni === 1 && m.nodi[6].dopoGiorni === 15 && m.nodi[0].dopoGiorni === null, 'i giorni fra una e l’altra')
ok(m.seriePersa === 2, 'due senza risposta di fila in fondo (chiamata e email)')
ok(m.silenzioGiorni === 3, 'silenzio dall’ultima: tre giorni')
const ch = m.conteggi.find(c => c.tipo === 'chiamata')!
ok(ch.totale === 6 && ch.risposte === 1, 'sei chiamate, una risposta')
ok(m.risposte === 2, 'due risposte in tutto (chiamata e messaggio)')

const dopoTre = mappaContatti([v('2026-12-01', 'chiamata', { outcome: 'non_risposto' }), v('2026-12-02', 'chiamata', { outcome: 'non_risposto' }), v('2026-12-03', 'chiamata', { outcome: 'segreteria' }), v('2026-12-04', 'chiamata', { outcome: 'risposto' })], adesso)
ok(dopoTre.nodi[3].perche === 'Prima risposta del cliente', 'la prima risposta ha la precedenza')
const secondo = mappaContatti([v('2026-12-01', 'chiamata', { outcome: 'risposto' }), v('2026-12-02', 'chiamata', { outcome: 'non_risposto' }), v('2026-12-03', 'chiamata', { outcome: 'non_risposto' }), v('2026-12-04', 'chiamata', { outcome: 'risposto' })], adesso)
ok(secondo.nodi[3].perche === 'Ha risposto dopo 2 tentativi', 'risposta dopo tentativi a vuoto')
ok(mappaContatti([v('2026-12-01', 'meeting', { outcome: 'fatto' }), v('2026-12-02', 'preventivo')], adesso).nodi[1].perche === 'Proposta inviata', 'il preventivo è una proposta')
ok(mappaContatti([v('2026-12-01', 'chiamata', { outcome: 'risposto' })], adesso).nodi[0].importante, 'con una sola voce è il primo contatto')
ok(esitoDi({ type: 'email', outcome: null, direction: null }) === 'neutro', 'email senza verso: neutra')
console.log(`Tutti i controlli passano (${n})`)
