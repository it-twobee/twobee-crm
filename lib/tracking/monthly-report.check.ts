/* Verifica dei report mensili caricati. Esegui: npx tsx lib/tracking/monthly-report.check.ts */
import {
  compareReports, comparisonSummary, comparisonText, detectFileKind, extractReportData, formatDifference, formatMetricValue, formatVariation,
  monthLabel, parseMonth, parseReportData, previousMonth, resolveMonth, REPORT_DATA_EXAMPLE, REPORT_PROMPT,
  type ReportData,
} from '@/lib/tracking/monthly-report'
import { isTrackingError } from '@/lib/tracking/errors'

let fail = 0
const is = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(`${ok ? 'OK ' : 'NO '} ${label.padEnd(64)} ${JSON.stringify(got)}${ok ? '' : `  atteso ${JSON.stringify(want)}`}`)
}
const throws = (label: string, fn: () => unknown, status: number, includes = '') => {
  let got: unknown = null
  try { fn() } catch (e) { got = isTrackingError(e) ? (e.message.includes(includes) ? e.status : `${e.status}: ${e.message}`) : String(e) }
  is(label, got, status)
}
const bytes = (s: string) => new TextEncoder().encode(s)

// --- mesi
is('mese normale', parseMonth('2026-10'), '2026-10')
is('mese a una cifra', parseMonth(' 2026-3 '), '2026-03')
throws('mese 13 rifiutato', () => parseMonth('2026-13'), 400)
throws('data intera rifiutata', () => parseMonth('2026-10-01'), 400)
is('mese precedente', previousMonth('2026-10'), '2026-09')
is('gennaio → dicembre dell\'anno prima', previousMonth('2026-01'), '2025-12')
is('etichetta italiana', monthLabel('2026-11'), 'novembre 2026')

// --- tipo di file
is('PDF dai primi byte', detectFileKind(bytes('%PDF-1.7\n...')), 'pdf')
is('HTML con doctype', detectFileKind(bytes('<!DOCTYPE html><html><body>x</body></html>')), 'html')
is('HTML con BOM e spazi', detectFileKind(bytes('﻿\n  <html lang="it"><head></head></html>')), 'html')
throws('file vuoto', () => detectFileKind(new Uint8Array()), 400)
throws('immagine rifiutata', () => detectFileKind(bytes('\x89PNG\r\n')), 415)
throws('testo semplice rifiutato', () => detectFileKind(bytes('sessioni: 100')), 415)

// --- blocco dati
const html = (json: string) => `<!doctype html><html><body><h1>Report</h1>
<script type="application/json" id="twobee-report-data">${json}</script></body></html>`

const example = extractReportData(`<html><body>${REPORT_DATA_EXAMPLE}</body></html>`)
is('l\'esempio del prompt è valido', example?.metriche.length, 4)
is('  mese dall\'esempio', example?.mese, '2026-10')
is('  default: unità numero, meglio alto', [example?.metriche[0].unita, example?.metriche[0].meglio], ['numero', 'alto'])
is('  costo per lead: meglio basso', example?.metriche[3].meglio, 'basso')
is('il prompt contiene il blocco', REPORT_PROMPT.includes('id="twobee-report-data"'), true)

is('HTML senza blocco → null', extractReportData('<html><body>solo grafici</body></html>'), null)
is('attributi in ordine diverso', extractReportData(`<script id='twobee-report-data' type="application/json">{"mese":"2026-09","metriche":[{"chiave":"a","valore":1}]}</script>`)?.mese, '2026-09')
throws('JSON rotto → 422', () => extractReportData(html('{ "mese": "2026-10", ')), 422, 'non è JSON valido')
throws('senza metriche → 422', () => extractReportData(html('{ "mese": "2026-10", "metriche": [] }')), 422)
throws('senza mese → 422', () => extractReportData(html('{ "metriche": [{ "chiave": "a", "valore": 1 }] }')), 422, 'Blocco dati')
throws('versione futura → 422', () => parseReportData({ versione: 2, mese: '2026-10', metriche: [{ chiave: 'a', valore: 1 }] }), 422)
throws('chiave non snake_case → 422', () => parseReportData({ mese: '2026-10', metriche: [{ chiave: 'Sessioni Totali', valore: 1 }] }), 422)
throws('chiave doppia → 422', () => parseReportData({ mese: '2026-10', metriche: [{ chiave: 'a', valore: 1 }, { chiave: 'a', valore: 2 }] }), 422, 'due volte')
throws('valore non numerico → 422', () => parseReportData({ mese: '2026-10', metriche: [{ chiave: 'a', valore: '1.234,5' }] }), 422)
throws('unità sconosciuta → 422', () => parseReportData({ mese: '2026-10', metriche: [{ chiave: 'a', valore: 1, unita: 'dollari' }] }), 422)
is('valore come stringa numerica accettato', parseReportData({ mese: '2026-10', metriche: [{ chiave: 'a', valore: '12.5' }] }).metriche[0].valore, 12.5)
is('etichetta mancante → la chiave', parseReportData({ mese: '2026-10', metriche: [{ chiave: 'a', valore: 1 }] }).metriche[0].etichetta, 'a')

// --- mese del report
const d = (mese: string, metriche: Partial<ReportData['metriche'][number]>[]): ReportData =>
  parseReportData({ mese, metriche })
is('mese dal blocco dati', resolveMonth('', d('2026-10', [{ chiave: 'a', valore: 1 }])), '2026-10')
is('mese scelto, file senza dati', resolveMonth('2026-10', null), '2026-10')
is('scelto e nel file coincidono', resolveMonth('2026-10', d('2026-10', [{ chiave: 'a', valore: 1 }])), '2026-10')
throws('scelto e nel file diversi → 422', () => resolveMonth('2026-11', d('2026-10', [{ chiave: 'a', valore: 1 }])), 422, 'ottobre 2026')
throws('nessun mese da nessuna parte → 400', () => resolveMonth('', null), 400)

// --- confronto
const ott = d('2026-10', [
  { chiave: 'sessioni', etichetta: 'Sessioni', valore: 1200 },
  { chiave: 'costo_per_lead', valore: 12, unita: 'euro', meglio: 'basso' },
  { chiave: 'tasso', valore: 2.0, unita: 'percentuale' },
  { chiave: 'zero_prima', valore: 5 },
  { chiave: 'ferma', valore: 1000 },
])
const set = d('2026-09', [
  { chiave: 'sessioni', etichetta: 'Visite', valore: 1000 },
  { chiave: 'costo_per_lead', valore: 15, unita: 'euro', meglio: 'basso' },
  { chiave: 'tasso', valore: 2.5, unita: 'percentuale' },
  { chiave: 'zero_prima', valore: 0 },
  { chiave: 'ferma', valore: 995 },
  { chiave: 'tolta', valore: 7 },
])
const rows = compareReports(ott, set)
const by = (k: string) => rows.find(r => r.chiave === k)
is('sessioni +20% → meglio', [by('sessioni')?.variazione_pct, by('sessioni')?.esito], [20, 'meglio'])
is('  etichetta del mese corrente', by('sessioni')?.etichetta, 'Sessioni')
is('costo per lead in calo → meglio', [by('costo_per_lead')?.differenza, by('costo_per_lead')?.esito], [-3, 'meglio'])
is('tasso −0,5 pt → peggio', [by('tasso')?.differenza, by('tasso')?.variazione_pct, by('tasso')?.esito], [-0.5, -20, 'peggio'])
is('da zero: variazione nulla, esito dal segno', [by('zero_prima')?.variazione_pct, by('zero_prima')?.esito], [null, 'meglio'])
is('+0,5% → stabile', by('ferma')?.esito, 'stabile')
is('metrica sparita in coda → assente', [rows.at(-1)?.chiave, rows.at(-1)?.esito, rows.at(-1)?.corrente], ['tolta', 'assente', null])
is('riepilogo', comparisonSummary(rows), { meglio: 3, peggio: 1, stabile: 1, nuova: 0, assente: 1 })
is('senza mese precedente: tutte nuove', compareReports(ott, null).map(r => r.esito), ['nuova', 'nuova', 'nuova', 'nuova', 'nuova'])

// --- formattazione
is('euro sotto 100 con decimali', formatMetricValue(14.2, 'euro').replace(/\s/g, ' '), '14,20 €')
is('percentuale in punti', formatMetricValue(2.4, 'percentuale'), '2,4%')
is('secondi in minuti', formatMetricValue(125, 'secondi'), '2m 05s')
is('numero con migliaia', formatMetricValue(12840, 'numero'), '12.840')
is('differenza percentuale in pt', formatDifference(-0.5, 'percentuale'), '−0,5 pt')
is('differenza positiva col segno', formatDifference(200, 'numero'), '+200')
is('variazione col segno meno tipografico', [formatVariation(-20), formatVariation(12.34), formatVariation(null)], ['−20%', '+12,3%', ''])
is('testi di una riga', comparisonText(by('tasso')!), { corrente: '2%', precedente: '2,5%', differenza: '−0,5 pt', variazione: '−20%' })
is('testi di una metrica assente', comparisonText(rows.at(-1)!).corrente, '—')

console.log(fail ? `\n${fail} controlli falliti` : '\nTutti i controlli passano')
process.exit(fail ? 1 : 0)
