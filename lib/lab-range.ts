import { labContextMonth } from '@/lib/lab-context'
import { monthEnd } from '@/lib/lab-bank'

/* Il periodo del riepilogo di /economics: tutto l'anno (predefinito), un trimestre, un mese o un
   intervallo libero. `to` è la fine del periodo; `upTo` si ferma a oggi, perché i fatti futuri non
   esistono e non si contano come zero. `months` sono i mesi con almeno un giorno già trascorso. */

export type RangeMode = 'anno' | 't1' | 't2' | 't3' | 't4' | 'mese' | 'libero'
export const RANGE_MODES: { key: RangeMode; label: string }[] = [
  { key: 'anno', label: 'Tutto l’anno' }, { key: 't1', label: '1° trimestre' }, { key: 't2', label: '2° trimestre' },
  { key: 't3', label: '3° trimestre' }, { key: 't4', label: '4° trimestre' }, { key: 'mese', label: 'Mese' }, { key: 'libero', label: 'Personalizzato' },
]
export type OverviewRange = {
  mode: RangeMode; year: number; from: string; to: string; upTo: string; months: string[]; label: string
  started: boolean; issue: string | null; linkMonth: string
}

const real = (s: string | undefined) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s
const yearOf = (s: string | undefined, fallback: number) => { const n = Number(s); return Number.isInteger(n) && n >= 2000 && n <= 2100 ? n : fallback }
const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']
const it = (s: string) => `${Number(s.slice(8, 10))} ${MONTHS[Number(s.slice(5, 7)) - 1].slice(0, 3)} ${s.slice(0, 4)}`

export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = []
  let y = Number(from.slice(0, 4)), m = Number(from.slice(5, 7))
  while (`${y}-${String(m).padStart(2, '0')}` <= to.slice(0, 7) && out.length < 120) {
    out.push(`${y}-${String(m).padStart(2, '0')}-01`)
    if (++m > 12) { m = 1; y++ }
  }
  return out
}

export function parseOverviewRange(p: { p?: string; a?: string; m?: string; dal?: string; al?: string }, today: string): OverviewRange {
  const thisYear = Number(today.slice(0, 4))
  const month = labContextMonth(p.m)
  let mode: RangeMode = RANGE_MODES.some(r => r.key === p.p) ? p.p as RangeMode : month ? 'mese' : 'anno'
  let year = yearOf(p.a, month ? Number(month.slice(0, 4)) : thisYear)
  let from = `${year}-01-01`, to = `${year}-12-31`, issue: string | null = null
  if (/^t[1-4]$/.test(mode)) { const q = Number(mode[1]); from = `${year}-${String((q - 1) * 3 + 1).padStart(2, '0')}-01`; to = monthEnd(`${year}-${String(q * 3).padStart(2, '0')}-01`) }
  if (mode === 'mese') { const m = month ?? `${today.slice(0, 7)}-01`; year = Number(m.slice(0, 4)); from = m; to = monthEnd(m) }
  if (mode === 'libero') {
    if (real(p.dal) && real(p.al) && p.dal! <= p.al!) { from = p.dal!; to = p.al!; year = Number(from.slice(0, 4)) }
    else { issue = 'Intervallo non valido: scegli date reali e una data iniziale non successiva alla finale. È mostrato tutto l’anno.'; mode = 'anno' }
  }
  const upTo = to < today ? to : today
  const started = from <= today
  const months = started ? monthsBetween(from, upTo) : []
  const label = mode === 'anno' ? `Anno ${year}` : /^t[1-4]$/.test(mode) ? `${mode[1]}° trimestre ${year}` : mode === 'mese' ? `${MONTHS[Number(from.slice(5, 7)) - 1]} ${year}` : `${it(from)} → ${it(to)}`
  return { mode, year, from, to, upTo, months, label, started, issue, linkMonth: months.at(-1) ?? from.slice(0, 7) + '-01' }
}

/** Parametri per aprire una sezione sullo stesso periodo, dove la sezione sa leggerlo. */
export function rangeQuery(r: OverviewRange): Record<string, string> {
  return { m: r.linkMonth }
}
