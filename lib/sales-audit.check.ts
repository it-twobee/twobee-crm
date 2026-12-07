import { fasceAudit, giorniAudit, conflittoOspiti, DURATE_AUDIT, PREAVVISO_MIN } from './sales-audit'
import { istanteRoma } from './sales-timeline'
import type { Impegno } from './sales-agenda'

let n = 0
const ok = (c: boolean, m: string) => { n++; if (!c) { console.error('FAIL', m); process.exit(1) } }

const ospiti = [{ id: 'm', nome: 'Marco' }, { id: 't', nome: 'Toto' }]
const giorno = '2026-12-09' // mercoledì
const ms = (ora: string) => Date.parse(istanteRoma(giorno, ora)!)
const imp = (da: string, a: string, extra: Partial<Impegno> = {}): Impegno => ({ id: da, tipo: 'google', titolo: 'Occupato', inizio: istanteRoma(giorno, da)!, fine: istanteRoma(giorno, a)!, tuttoIlGiorno: false, occupa: true, ...extra })
const presto = Date.parse(istanteRoma('2026-12-07', '08:00')!)

const libero = fasceAudit(giorno, 45, ospiti, new Map(), presto)
ok(libero.length > 0 && libero.every(f => f.tutti), 'senza impegni tutte le fasce sono libere per tutti')
ok(libero[0].inizio === ms('09:00') && libero.at(-1)!.inizio + 45 * 60_000 <= ms('18:00'), 'dentro 9–18, e l’ultima finisce entro le 18')

const m = new Map([['m', [imp('10:00', '11:00')]], ['t', [imp('10:30', '11:30')]]])
const f = fasceAudit(giorno, 30, ospiti, m, presto)
const alle = (o: string) => f.find(x => x.inizio === ms(o))!
ok(alle('09:30').tutti, '9:30 è libera per entrambi')
ok(!alle('10:00').tutti && alle('10:00').occupati.map(o => o.id).join() === 'm' && alle('10:00').liberi.join() === 't', 'alle 10 è occupato solo Marco')
ok(alle('10:30').occupati.length === 2, 'alle 10:30 sono occupati entrambi')
ok(alle('11:30').tutti, 'a fine impegno la fascia torna libera')
ok(!JSON.stringify(f).includes('Occupato'), 'il titolo dell’impegno non esce mai: solo il motivo in parole')

const ferie = fasceAudit(giorno, 30, ospiti, new Map([['t', [imp('09:00', '18:00', { tipo: 'ferie', titolo: 'Ferie' })]]]), presto)
ok(ferie.every(x => !x.tutti && x.occupati[0].perche.includes('ferie')), 'un giorno di ferie di uno dei due: nessuna fascia comune')
ok(fasceAudit(giorno, 30, ospiti, new Map([['t', [imp('09:00', '18:00', { occupa: false })]]]), presto).every(x => x.tutti), 'una task che non occupa non blocca')
ok(fasceAudit(giorno, 30, ospiti, new Map([['t', [imp('09:00', '18:00', { daConfermare: true })]]]), presto).every(x => x.tutti), 'una ferie da confermare avvisa, non blocca')

ok(fasceAudit('2026-12-12', 30, ospiti, new Map(), presto).length === 0, 'sabato non si lavora')
ok(fasceAudit('2026-12-08', 30, ospiti, new Map(), presto).length === 0, 'l’Immacolata è festa')

// il preavviso: alle 9:30 non si fissa prima delle 10:30
const alle930 = Date.parse(istanteRoma(giorno, '09:30')!)
const dopo = fasceAudit(giorno, 30, ospiti, new Map(), alle930)
ok(dopo[0].inizio >= alle930 + PREAVVISO_MIN * 60_000, 'almeno un’ora di preavviso')

ok(giorniAudit('2026-12-07', 5).join() === '2026-12-07,2026-12-09,2026-12-10,2026-12-11,2026-12-14', 'i prossimi giorni di lavoro saltano la festa e il fine settimana')
ok(giorniAudit('2026-12-12', 2)[0] === '2026-12-14', 'da sabato si parte da lunedì')

ok(conflittoOspiti(ms('09:00'), 45, ospiti, m, presto) === null, 'fascia libera: nessun conflitto')
ok(/Marco/.test(conflittoOspiti(ms('10:00'), 30, ospiti, m, presto) ?? ''), 'il conflitto dice chi è occupato')
ok(/Marco e Toto/.test(conflittoOspiti(ms('10:30'), 30, ospiti, m, presto) ?? ''), 'e li dice entrambi')
ok(conflittoOspiti(ms('17:45'), 45, ospiti, new Map(), presto) !== null, 'non oltre le 18')
ok(DURATE_AUDIT.includes(45), 'quarantacinque minuti è una durata ammessa')
console.log(`Tutti i controlli passano (${n})`)
