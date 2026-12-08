import { coveredProjects, type Coverage, type Installment, type RevenueStream, type Shares } from '@/lib/revenue'
import { chartValue, type ChartRow, type ChartSeries } from '@/lib/lab-chart'
import { dealState } from '@/lib/lab-deals'

/* §561 — le due viste di Accordi: per accordo e per progetto. Pura: tutto quello che la pagina mostra
   (righe per progetto, quote di un pacchetto, grafici selezionabili) si calcola qui e si prova con dati finti. */
export type DealProject = { id: string; name: string; client_id: string | null; deleted_at: string | null; start_date?: string | null; status?: string | null }
export type ProjectDeal = { stream: RevenueStream; share: number; amount: number }
export type ProjectRow = {
  project: DealProject; client: string; deals: ProjectDeal[]
  /** canoni mensili e totali a corpo attribuiti al progetto, secondo le quote; la bozza non entra (§186), quello sospeso (§569) o concluso (§571) nemmeno */
  monthly: number; oneOff: number
  earliestDealStart: string | null
  /** la partenza ufficiale del progetto non coincide con l'avvio del primo accordo */
  startMismatch: boolean
  state: 'senza_accordo' | 'da_avviare' | 'attivo' | 'sospeso' | 'concluso'
}

const r2 = (n: number) => Math.round(n * 100) / 100
const href = (id: string) => `/economics/accordi?accordo=${encodeURIComponent(id)}`

/** §569, §571 — un canone entra nei totali mensili solo se l'accordo non è in bozza, sospeso o concluso: negli altri casi non si fattura. */
const fermo = (s: Pick<RevenueStream, 'status'>) => s.status === 'sospeso' || s.status === 'concluso'
export const canoneContato = (s: Pick<RevenueStream, 'billing' | 'status'>) => s.billing === 'recurring' && s.status !== 'bozza' && !fermo(s)

export function projectRows(projects: DealProject[], streams: RevenueStream[], coverage: Coverage, shares: Shares, clients: Map<string, string>, today: string): ProjectRow[] {
  const byProject = new Map<string, ProjectDeal[]>()
  for (const stream of streams) {
    const ids = coveredProjects(stream, coverage)
    const declared = shares.get(stream.id)
    const known = ids.map(id => declared?.get(id) ?? null)
    const explicit = ids.length > 1 && known.every(q => q != null)
    ids.forEach((id, n) => {
      const share = ids.length === 1 ? 1 : explicit ? Number(known[n]) : 1 / ids.length
      byProject.set(id, [...(byProject.get(id) ?? []), { stream, share, amount: r2(Number(stream.amount || 0) * share) }])
    })
  }
  return projects.filter(p => !p.deleted_at).map(project => {
    const deals = (byProject.get(project.id) ?? []).sort((a, b) => (a.stream.start_date ?? '9999').localeCompare(b.stream.start_date ?? '9999'))
    const states = deals.map(d => dealState(d.stream, today).label)
    const earliest = deals.map(d => d.stream.start_date).filter((d): d is string => !!d).sort()[0] ?? null
    const state: ProjectRow['state'] = !deals.length ? 'senza_accordo'
      : states.includes('Attivo') ? 'attivo' : states.includes('Da avviare') ? 'da_avviare' : states.includes('Sospeso') ? 'sospeso' : 'concluso'
    return {
      project, client: clients.get(project.client_id ?? '') ?? 'Cliente da attribuire', deals,
      monthly: r2(deals.filter(d => canoneContato(d.stream)).reduce((t, d) => t + d.amount, 0)),
      oneOff: r2(deals.filter(d => d.stream.status !== 'bozza' && d.stream.billing === 'one_off').reduce((t, d) => t + d.amount, 0)),
      earliestDealStart: earliest, startMismatch: !!project.start_date && !!earliest && project.start_date !== earliest, state,
    }
  }).sort((a, b) => a.client.localeCompare(b.client, 'it') || a.project.name.localeCompare(b.project.name, 'it'))
}

export const PROJECT_STATE_LABEL: Record<ProjectRow['state'], string> = { senza_accordo: 'Senza accordo', da_avviare: 'Da avviare', attivo: 'Attivo', sospeso: 'Sospeso', concluso: 'Concluso' }

/* ── §570 — panoramica per stato: la stessa lettura per cliente, in progetti, canoni o importi a corpo ── */
export const OVERVIEW_STATES = ['attivo', 'da_avviare', 'sospeso', 'concluso'] as const
export type OverviewState = (typeof OVERVIEW_STATES)[number]
export type OverviewItem = { id: string; label: string; note: string; amount: number; href: string }
export type OverviewMetric = 'progetti' | 'monthly' | 'oneOff'
export type OverviewRow = { client: string; state: OverviewState; metric: OverviewMetric; item: OverviewItem }

/** Un elemento per progetto (stato del progetto) e uno per accordo (stato dell'accordo). Qui il canone sospeso c'è,
    perché sta nella sua colonna e non si somma agli attivi. */
export function stateOverview(streams: RevenueStream[], projects: ProjectRow[], clients: Map<string, string>, today: string): OverviewRow[] {
  const byLabel: Record<string, OverviewState> = { Attivo: 'attivo', 'Da avviare': 'da_avviare', Sospeso: 'sospeso', Concluso: 'concluso' }
  const out: OverviewRow[] = []
  for (const p of projects) {
    if (p.state === 'senza_accordo') continue
    out.push({ client: p.client, state: p.state, metric: 'progetti', item: { id: p.project.id, label: p.project.name, note: p.deals.map(d => d.stream.label).join(' · '), amount: 1, href: `/progetti/${p.project.id}` } })
  }
  for (const s of streams) {
    const state = byLabel[dealState(s, today).label]
    if (!state || (s.billing !== 'recurring' && s.billing !== 'one_off')) continue
    out.push({ client: clients.get(s.client_id ?? '') ?? 'Cliente da attribuire', state, metric: s.billing === 'recurring' ? 'monthly' : 'oneOff',
      item: { id: s.id, label: s.label, note: s.status === 'bozza' ? 'Bozza da confermare' : s.start_date ? `Avvio ${s.start_date.split('-').reverse().join('/')}` : 'Avvio n/d', amount: r2(Number(s.amount || 0)), href: href(s.id) } })
  }
  return out
}

/* ── validazione delle scritture (la stessa per la singola e per la massiva) ── */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
export function isIsoDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const d = new Date(v + 'T00:00:00Z')
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v && v >= '2020-01-01' && v <= '2040-12-31'
}
export const MAX_BULK = 100
export function cleanIds(ids: unknown): string[] | string {
  if (!Array.isArray(ids) || !ids.length) return 'Seleziona almeno un elemento'
  if (ids.length > MAX_BULK) return `Al massimo ${MAX_BULK} elementi per volta`
  if (!ids.every(isUuid)) return 'Selezione non valida'
  return Array.from(new Set(ids as string[]))
}
export const STREAM_STATUSES = ['bozza', 'attivo', 'sospeso', 'concluso'] as const

export type DealPatch = { start_date?: string | null; end_date?: string | null; status?: (typeof STREAM_STATUSES)[number]; amount?: number }
export function cleanPatch(raw: unknown, opts: { amount: boolean }): DealPatch | string {
  if (!raw || typeof raw !== 'object') return 'Niente da modificare'
  const r = raw as Record<string, unknown>, out: DealPatch = {}
  if ('start_date' in r) { if (r.start_date !== null && !isIsoDate(r.start_date)) return 'Data di avvio non valida'; out.start_date = r.start_date as string | null }
  if ('end_date' in r) { if (r.end_date !== null && !isIsoDate(r.end_date)) return 'Data di fine non valida'; out.end_date = r.end_date as string | null }
  if ('status' in r) { if (!(STREAM_STATUSES as readonly unknown[]).includes(r.status)) return 'Stato non valido'; out.status = r.status as DealPatch['status'] }
  if ('amount' in r) {
    if (!opts.amount) return 'L’importo si cambia un accordo per volta'
    const n = Number(r.amount)
    if (typeof r.amount !== 'number' || !Number.isFinite(n) || n < 0 || n > 10_000_000) return 'Importo non valido'
    out.amount = Math.round(n * 100) / 100
  }
  if (!Object.keys(out).length) return 'Niente da modificare'
  if (out.start_date && out.end_date && out.end_date < out.start_date) return 'La fine non può precedere l’avvio'
  return out
}

/* ── grafici selezionabili ── */
export type DealChart = { id: string; label: string; title: string; note: string; series: ChartSeries[]; rows: ChartRow[]; type: 'bar' | 'line'; singleGroup?: boolean; groupLabel?: string; initialGroup?: string }
export const CHART_IDS = ['importi', 'clienti', 'stati', 'calendario', 'avvii', 'pacchetti'] as const
export type ChartId = (typeof CHART_IDS)[number]

type Ctx = { streams: RevenueStream[]; installments: Installment[]; coverage: Coverage; clients: Map<string, string>; today: string }
const amountOf = (s: RevenueStream, billing: 'recurring' | 'one_off') => s.billing === billing ? chartValue(s.amount) : null

export function dealCharts({ streams, installments, coverage, clients, today }: Ctx): Record<ChartId, DealChart> {
  const name = (s: RevenueStream) => clients.get(s.client_id ?? '') ?? 'Cliente da attribuire'
  const byClient = new Map<string, { label: string; monthly: number; oneOff: number }>()
  for (const s of streams) {
    if (s.status === 'bozza') continue
    const row = byClient.get(s.client_id ?? '') ?? { label: name(s), monthly: 0, oneOff: 0 }
    if (s.billing !== 'recurring') row.oneOff = r2(row.oneOff + Number(s.amount || 0)); else if (canoneContato(s)) row.monthly = r2(row.monthly + Number(s.amount || 0))
    byClient.set(s.client_id ?? '', row)
  }
  const states = new Map<string, { monthly: number; oneOff: number; n: number }>()
  for (const s of streams) {
    const label = dealState(s, today).label, row = states.get(label) ?? { monthly: 0, oneOff: 0, n: 0 }
    if (s.billing === 'recurring') row.monthly = r2(row.monthly + Number(s.amount || 0)); else row.oneOff = r2(row.oneOff + Number(s.amount || 0))
    row.n++; states.set(label, row)
  }
  const months = new Map<string, { due: number; invoiced: number; paid: number }>()
  for (const i of installments) {
    const key = i.due_month.slice(0, 7), row = months.get(key) ?? { due: 0, invoiced: 0, paid: 0 }, a = Number(i.amount || 0)
    row.due = r2(row.due + a); if (i.invoiced) row.invoiced = r2(row.invoiced + a); if (i.paid) row.paid = r2(row.paid + a)
    months.set(key, row)
  }
  const starts = new Map<string, { monthly: number; oneOff: number; n: number }>()
  for (const s of streams) {
    if (!s.start_date) continue
    const key = s.start_date.slice(0, 7), row = starts.get(key) ?? { monthly: 0, oneOff: 0, n: 0 }
    if (s.billing !== 'recurring') row.oneOff = r2(row.oneOff + Number(s.amount || 0)); else if (!fermo(s)) row.monthly = r2(row.monthly + Number(s.amount || 0))
    row.n++; starts.set(key, row)
  }
  const euro: ChartSeries[] = [{ key: 'monthly', label: 'Canoni mensili' }, { key: 'oneOff', label: 'Totali a corpo' }]
  return {
    importi: { id: 'importi', label: 'Per accordo', type: 'bar', title: 'Importi pattuiti per accordo', singleGroup: true, groupLabel: 'Tipo di importo', initialGroup: 'Canoni mensili',
      note: 'IVA esclusa. Canoni mensili e totali a corpo non si sommano: scegli il tipo. Gli accordi condivisi compaiono una volta sola.',
      series: [{ key: 'amount', label: 'Importo pattuito' }],
      rows: streams.map(s => ({ id: s.id, label: `${name(s)} · ${s.label} · ${dealState(s, today).label}`, group: s.billing === 'recurring' ? 'Canoni mensili' : s.billing === 'one_off' ? 'A corpo · totale' : 'Frequenza da verificare', href: href(s.id), values: { amount: ['recurring', 'one_off'].includes(s.billing) ? chartValue(s.amount) : null } })) },
    clienti: { id: 'clienti', label: 'Per cliente', type: 'bar', title: 'Valore degli accordi per cliente', note: 'IVA esclusa, accordi non in bozza; i canoni sospesi e conclusi non entrano. Canone mensile e totale a corpo sono due colonne separate: non rappresentano lo stesso periodo.', series: euro,
      rows: Array.from(byClient.entries()).map(([id, v]) => ({ id: `c-${id}`, label: v.label, values: { monthly: v.monthly, oneOff: v.oneOff } })) },
    stati: { id: 'stati', label: 'Per stato', type: 'bar', title: 'Accordi per stato del lavoro', note: 'Lo stato del lavoro non è lo stato dei pagamenti. «Da avviare» comprende le bozze e gli accordi con avvio futuro.', series: euro,
      rows: Array.from(states.entries()).map(([label, v]) => ({ id: `s-${label}`, label: `${label} · ${v.n} ${v.n === 1 ? 'accordo' : 'accordi'}`, values: { monthly: v.monthly, oneOff: v.oneOff } })) },
    calendario: { id: 'calendario', label: 'Calendario rate', type: 'line', title: 'Rate in calendario per mese di scadenza', note: 'Dalle rate registrate negli accordi. «Fatturato» e «Incassato» sono spunte dichiarate nel piano, non prove bancarie: il riscontro è in Fatturazione e Banca.',
      series: [{ key: 'due', label: 'Rate in scadenza' }, { key: 'invoiced', label: 'Di cui fatturate (spunta)' }, { key: 'paid', label: 'Di cui incassate (spunta)' }],
      rows: Array.from(months.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([key, v]) => ({ id: `m-${key}`, label: key, date: `${key}-01`, values: v })) },
    avvii: { id: 'avvii', label: 'Avvii nel tempo', type: 'line', title: 'Avvii degli accordi per mese', note: 'Mese della data di avvio scritta nell’accordo; i canoni sospesi e conclusi non entrano. Mostra quanto valore parte quando, anche nel futuro.',
      series: euro, rows: Array.from(starts.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([key, v]) => ({ id: `a-${key}`, label: `${key} · ${v.n} ${v.n === 1 ? 'accordo' : 'accordi'}`, date: `${key}-01`, values: { monthly: v.monthly, oneOff: v.oneOff } })) },
    pacchetti: { id: 'pacchetti', label: 'Pacchetti', type: 'bar', title: 'Accordi che coprono più progetti', note: 'Un accordo venduto come pacchetto copre più progetti: l’importo si ripartisce per quote (parti uguali se non scritte).',
      series: [{ key: 'amount', label: 'Importo dell’accordo' }, { key: 'projects', label: 'Progetti coperti' }],
      rows: streams.flatMap(s => { const n = coveredProjects(s, coverage).length; return n > 1 ? [{ id: s.id, label: `${name(s)} · ${s.label}`, href: href(s.id), values: { amount: chartValue(s.amount), projects: n } }] : [] }) },
  }
}
