/**
 * §316 — Report mensili caricati a mano. Il report non lo genera più il
 * modulo: lo prepara Claude Code (HTML o PDF) e qui si carica mese per mese.
 *
 * Il file serve a due cose diverse. La versione grafica è il file stesso, che
 * l'host mostra così com'è. I numeri per il confronto col mese precedente
 * stanno in un blocco JSON dentro l'HTML:
 *
 *   <script type="application/json" id="twobee-report-data">{ … }</script>
 *
 * Leggere i numeri dal testo visibile o da un PDF vorrebbe dire indovinarli:
 * basta un'impaginazione diversa e il confronto mente. Il blocco dati è un
 * contratto esplicito, e un PDF resta un file da guardare, senza confronto.
 */
import { TrackingError } from './errors'

export const REPORT_DATA_ID = 'twobee-report-data'
export const REPORT_DATA_VERSION = 1
export const MAX_REPORT_BYTES = 15_000_000
export const MAX_METRICS = 200

export const REPORT_FILE_KINDS = ['html', 'pdf'] as const
export type ReportFileKind = (typeof REPORT_FILE_KINDS)[number]

export const METRIC_UNITS = ['numero', 'euro', 'percentuale', 'secondi'] as const
export type MetricUnit = (typeof METRIC_UNITS)[number]

/** Quale direzione è un miglioramento: per il costo per lead è il basso. */
export const METRIC_DIRECTIONS = ['alto', 'basso'] as const
export type MetricDirection = (typeof METRIC_DIRECTIONS)[number]

export interface ReportMetric {
  chiave: string
  etichetta: string
  valore: number
  unita: MetricUnit
  meglio: MetricDirection
  gruppo: string
}

export interface ReportData {
  versione: typeof REPORT_DATA_VERSION
  mese: string
  metriche: ReportMetric[]
}

export type ComparisonOutcome = 'meglio' | 'peggio' | 'stabile' | 'nuova' | 'assente'

export interface MetricComparison {
  chiave: string
  etichetta: string
  gruppo: string
  unita: MetricUnit
  meglio: MetricDirection
  corrente: number | null
  precedente: number | null
  differenza: number | null
  /** Variazione relativa in %, null se il mese precedente vale 0 o manca. */
  variazione_pct: number | null
  esito: ComparisonOutcome
}

/** Sotto questa variazione relativa (in %) un numero si considera fermo. */
export const STABLE_THRESHOLD_PCT = 1

const MONTHS_IT = [
  'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre',
]

/* ---------- mesi ---------- */

/** Mese di calendario `YYYY-MM`. Accetta anche `YYYY-M`, come lo scrive una persona. */
export function parseMonth(value: unknown): string {
  const raw = String(value ?? '').trim()
  const m = raw.match(/^(\d{4})-(\d{1,2})$/)
  const month = m ? Number(m[2]) : 0
  if (!m || month < 1 || month > 12) throw new TrackingError(400, `Mese non valido: "${raw}" (formato atteso AAAA-MM, es. 2026-10)`)
  return `${m[1]}-${String(month).padStart(2, '0')}`
}

export function previousMonth(mese: string): string {
  const [y, m] = parseMonth(mese).split('-').map(Number)
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}

export function monthLabel(mese: string): string {
  const [y, m] = parseMonth(mese).split('-').map(Number)
  return `${MONTHS_IT[m - 1]} ${y}`
}

/* ---------- file ---------- */

/**
 * Tipo del file dal contenuto, non dal nome: un PDF rinominato .html
 * finirebbe in un iframe come testo illeggibile.
 */
export function detectFileKind(bytes: Uint8Array): ReportFileKind {
  if (bytes.length === 0) throw new TrackingError(400, 'Il file è vuoto')
  if (bytes.length > MAX_REPORT_BYTES) {
    throw new TrackingError(413, `File troppo grande: massimo ${Math.round(MAX_REPORT_BYTES / 1_000_000)} MB`)
  }
  const head = new TextDecoder().decode(bytes.subarray(0, 1024))
  if (head.startsWith('%PDF-')) return 'pdf'
  if (/^﻿?\s*</.test(head) && /<(!doctype html|html|head|body)\b/i.test(head)) return 'html'
  throw new TrackingError(415, 'Formato non supportato: carica un file HTML o PDF')
}

/* ---------- blocco dati ---------- */

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

const oneOf = <T extends string>(list: readonly T[], value: unknown, fallback: T, what: string): T => {
  if (value === undefined || value === null || value === '') return fallback
  if (typeof value === 'string' && (list as readonly string[]).includes(value)) return value as T
  throw new TrackingError(422, `${what} non valido: "${String(value)}" (ammessi: ${list.join(', ')})`)
}

/** Valida il contenuto del blocco dati. Ogni errore dice quale metrica e perché. */
export function parseReportData(raw: unknown): ReportData {
  if (!isRecord(raw)) throw new TrackingError(422, 'Blocco dati non valido: serve un oggetto JSON')
  if (raw.versione !== undefined && raw.versione !== REPORT_DATA_VERSION) {
    throw new TrackingError(422, `Versione del blocco dati non supportata: ${String(raw.versione)} (attesa ${REPORT_DATA_VERSION})`)
  }
  let mese: string
  try {
    mese = parseMonth(raw.mese)
  } catch (e) {
    throw new TrackingError(422, `Blocco dati: ${e instanceof Error ? e.message : 'mese mancante'}`)
  }
  if (!Array.isArray(raw.metriche) || raw.metriche.length === 0) {
    throw new TrackingError(422, 'Blocco dati: "metriche" deve essere un elenco non vuoto')
  }
  if (raw.metriche.length > MAX_METRICS) throw new TrackingError(422, `Blocco dati: al massimo ${MAX_METRICS} metriche`)

  const seen = new Set<string>()
  const metriche = raw.metriche.map((item, i): ReportMetric => {
    const where = `metrica ${i + 1}`
    if (!isRecord(item)) throw new TrackingError(422, `Blocco dati, ${where}: serve un oggetto`)
    const chiave = String(item.chiave ?? '').trim()
    if (!/^[a-z][a-z0-9_]{0,59}$/.test(chiave)) {
      throw new TrackingError(422, `Blocco dati, ${where}: "chiave" in snake_case minuscolo, es. sessioni o costo_per_lead`)
    }
    if (seen.has(chiave)) throw new TrackingError(422, `Blocco dati: la chiave "${chiave}" compare due volte`)
    seen.add(chiave)
    const valore = typeof item.valore === 'string' ? Number(item.valore) : item.valore
    if (typeof valore !== 'number' || !Number.isFinite(valore)) {
      throw new TrackingError(422, `Blocco dati, "${chiave}": "valore" deve essere un numero`)
    }
    return {
      chiave,
      etichetta: String(item.etichetta ?? '').trim().slice(0, 80) || chiave,
      valore,
      unita: oneOf(METRIC_UNITS, item.unita, 'numero', `Unità di "${chiave}"`),
      meglio: oneOf(METRIC_DIRECTIONS, item.meglio, 'alto', `Direzione di "${chiave}"`),
      gruppo: String(item.gruppo ?? '').trim().slice(0, 40) || 'Generale',
    }
  })

  return { versione: REPORT_DATA_VERSION, mese, metriche }
}

const DATA_BLOCK = new RegExp(
  `<script\\b[^>]*\\bid\\s*=\\s*["']${REPORT_DATA_ID}["'][^>]*>([\\s\\S]*?)</script>`,
  'i',
)

/** Il blocco dati di un report HTML; null se il file non ne ha uno. */
export function extractReportData(html: string): ReportData | null {
  const match = html.match(DATA_BLOCK)
  if (!match) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(match[1])
  } catch (e) {
    throw new TrackingError(422, `Il blocco dati "${REPORT_DATA_ID}" non è JSON valido: ${e instanceof Error ? e.message : ''}`.trim())
  }
  return parseReportData(parsed)
}

/**
 * Il mese del report. Se lo dicono sia il blocco dati sia chi carica e non
 * coincidono, si ferma: sovrascrivere il mese sbagliato è l'errore peggiore.
 */
export function resolveMonth(chosen: unknown, data: ReportData | null): string {
  const picked = String(chosen ?? '').trim() ? parseMonth(chosen) : null
  if (data && picked && data.mese !== picked) {
    throw new TrackingError(
      422,
      `Il file dice ${monthLabel(data.mese)}, ma hai scelto ${monthLabel(picked)}: correggi uno dei due`,
    )
  }
  const mese = data?.mese ?? picked
  if (!mese) throw new TrackingError(400, 'Indica il mese del report: questo file non ha un blocco dati che lo dica')
  return mese
}

/* ---------- confronto ---------- */

const round = (n: number, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits

function outcome(m: ReportMetric, differenza: number, variazione: number | null): ComparisonOutcome {
  if (differenza === 0) return 'stabile'
  if (variazione !== null && Math.abs(variazione) < STABLE_THRESHOLD_PCT) return 'stabile'
  const up = differenza > 0
  return up === (m.meglio === 'alto') ? 'meglio' : 'peggio'
}

/**
 * Metrica per metrica, nell'ordine del mese corrente; in coda quelle che il
 * mese precedente aveva e questo no. Il confronto è per `chiave`, non per
 * etichetta: un'etichetta riscritta non deve spezzare lo storico.
 */
export function compareReports(current: ReportData, previous: ReportData | null): MetricComparison[] {
  const before = new Map((previous?.metriche ?? []).map(m => [m.chiave, m]))
  const rows: MetricComparison[] = current.metriche.map(m => {
    const prev = before.get(m.chiave)
    if (!prev) {
      return { ...pick(m), corrente: m.valore, precedente: null, differenza: null, variazione_pct: null, esito: 'nuova' }
    }
    const differenza = round(m.valore - prev.valore, 4)
    const variazione_pct = prev.valore === 0 ? null : round(((m.valore - prev.valore) / Math.abs(prev.valore)) * 100, 1)
    return { ...pick(m), corrente: m.valore, precedente: prev.valore, differenza, variazione_pct, esito: outcome(m, differenza, variazione_pct) }
  })
  const present = new Set(current.metriche.map(m => m.chiave))
  for (const prev of previous?.metriche ?? []) {
    if (present.has(prev.chiave)) continue
    rows.push({ ...pick(prev), corrente: null, precedente: prev.valore, differenza: null, variazione_pct: null, esito: 'assente' })
  }
  return rows
}

function pick(m: ReportMetric) {
  return { chiave: m.chiave, etichetta: m.etichetta, gruppo: m.gruppo, unita: m.unita, meglio: m.meglio }
}

/** Riepilogo per l'intestazione del confronto. */
export function comparisonSummary(rows: MetricComparison[]): Record<ComparisonOutcome, number> {
  const out: Record<ComparisonOutcome, number> = { meglio: 0, peggio: 0, stabile: 0, nuova: 0, assente: 0 }
  for (const r of rows) out[r.esito] += 1
  return out
}

/* ---------- formattazione ---------- */

/** Le percentuali arrivano già in punti (3.2 = 3,2%), non come frazione. */
export function formatMetricValue(value: number, unita: MetricUnit): string {
  switch (unita) {
    case 'euro':
      return value.toLocaleString('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: Math.abs(value) < 100 ? 2 : 0 })
    case 'percentuale':
      return `${value.toLocaleString('it-IT', { maximumFractionDigits: 2 })}%`
    case 'secondi': {
      const total = Math.round(value)
      return `${Math.floor(total / 60)}m ${String(Math.abs(total % 60)).padStart(2, '0')}s`
    }
    default:
      return value.toLocaleString('it-IT', { maximumFractionDigits: 2 })
  }
}

/** Differenza col segno; per le percentuali in punti, che è ciò che si legge davvero. */
export function formatDifference(differenza: number, unita: MetricUnit): string {
  const sign = differenza > 0 ? '+' : differenza < 0 ? '−' : ''
  const abs = Math.abs(differenza)
  if (unita === 'percentuale') return `${sign}${abs.toLocaleString('it-IT', { maximumFractionDigits: 2 })} pt`
  return `${sign}${formatMetricValue(abs, unita)}`
}

export function formatVariation(pct: number | null): string {
  if (pct === null) return ''
  const sign = pct > 0 ? '+' : pct < 0 ? '−' : ''
  return `${sign}${Math.abs(pct).toLocaleString('it-IT', { maximumFractionDigits: 1 })}%`
}

export type ComparisonText = { corrente: string; precedente: string; differenza: string; variazione: string }

/** I testi di una riga del confronto, così ogni interfaccia mostra gli stessi numeri. */
export function comparisonText(row: MetricComparison): ComparisonText {
  return {
    corrente: row.corrente === null ? '—' : formatMetricValue(row.corrente, row.unita),
    precedente: row.precedente === null ? '—' : formatMetricValue(row.precedente, row.unita),
    differenza: row.differenza === null ? '' : formatDifference(row.differenza, row.unita),
    variazione: formatVariation(row.variazione_pct),
  }
}

/* ---------- istruzioni per Claude Code ---------- */

export const REPORT_DATA_EXAMPLE = `<script type="application/json" id="${REPORT_DATA_ID}">
{
  "versione": 1,
  "mese": "2026-10",
  "metriche": [
    { "chiave": "sessioni", "etichetta": "Sessioni", "valore": 12840, "gruppo": "Traffico" },
    { "chiave": "tasso_conversione", "etichetta": "Tasso di conversione", "valore": 2.4, "unita": "percentuale", "gruppo": "Conversioni" },
    { "chiave": "ricavi", "etichetta": "Ricavi", "valore": 18450.5, "unita": "euro", "gruppo": "Conversioni" },
    { "chiave": "costo_per_lead", "etichetta": "Costo per lead", "valore": 14.2, "unita": "euro", "meglio": "basso", "gruppo": "Meta Ads" }
  ]
}
</script>`

/** Da incollare nel prompt di Claude Code quando si genera il report del mese. */
export const REPORT_PROMPT = `Genera il report come un unico file HTML autonomo (stili inclusi; grafici in SVG o con librerie da CDN).
Dentro il file, prima di </body>, inserisci un blocco dati con i numeri principali del mese:

${REPORT_DATA_EXAMPLE}

Regole del blocco dati:
- "mese" è il mese del report, formato AAAA-MM.
- "chiave" in snake_case minuscolo e SEMPRE la stessa da un mese all'altro: il confronto col mese precedente avviene per chiave.
- "valore" è un numero puro: niente simboli, niente separatori delle migliaia, il punto per i decimali.
- "unita": numero (predefinita), euro, percentuale (già in punti: 2.4 significa 2,4%) o secondi.
- "meglio": alto (predefinito) oppure basso, per metriche come costi e frequenza di rimbalzo.
- "gruppo" raggruppa le metriche nel confronto (es. Traffico, Conversioni, Meta Ads).`
