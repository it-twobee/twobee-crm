import { eur2 } from '@/lib/money'

/* Il grafico delle schede del riepilogo: barre orizzontali sulla stessa scala, con il valore scritto
   accanto a ogni barra. Un valore mancante non ha barra e dice «n/d», mai zero. La scala è sul valore
   assoluto; il segno resta nel testo e nel colore. Ogni grafico ha la sua tabella per chi non vede. */

export type MiniTone = 'info' | 'success' | 'error' | 'warning' | 'gold-text' | 'accent' | 'orange'
export type MiniBar = { label: string; value: number | null; tone: MiniTone; format?: 'eur' | 'n' }
export type MiniGroup = { label?: string; bars: MiniBar[] }

const show = (b: MiniBar) => b.value == null ? 'n/d' : b.format === 'n' ? String(b.value) : eur2(b.value)

export default function LabMiniChart({ title, groups, note }: { title: string; groups: MiniGroup[]; note?: string }) {
  const all = groups.flatMap(g => g.bars)
  const max = Math.max(0, ...all.map(b => b.value == null ? 0 : Math.abs(b.value)))
  if (!all.length) return null
  return (
    <figure className="rounded-xl bg-surface-hover p-3">
      <figcaption className="text-2xs font-semibold text-text-secondary">{title}</figcaption>
      <div role="img" aria-label={`${title}: ${all.map(b => `${b.label} ${show(b)}`).join(', ')}`} className="mt-2 space-y-3">
        {groups.map((g, i) => (
          <div key={g.label ?? i} className="space-y-1.5">
            {g.label && <p className="text-2xs text-text-tertiary">{g.label}</p>}
            {g.bars.map(b => (
              <div key={b.label} className="grid grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)_minmax(4.5rem,auto)] items-center gap-2">
                <span className="truncate text-2xs text-text-secondary" title={b.label}>{b.label}</span>
                <span className="h-2.5 rounded-full bg-surface-active" aria-hidden>
                  {b.value != null && max > 0 && (
                    <span className="block h-2.5 rounded-full" style={{ width: `${Math.max(Math.abs(b.value) / max * 100, b.value === 0 ? 0 : 2)}%`, backgroundColor: `var(--color-${b.tone})` }} />
                  )}
                </span>
                <span className={`text-right text-2xs font-semibold tabular-nums ${b.value == null ? 'text-text-tertiary' : b.value < 0 ? 'text-error' : 'text-text-primary'}`}>{show(b)}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
      <table className="sr-only"><caption>{title}</caption><tbody>{all.map(b => <tr key={b.label}><th>{b.label}</th><td>{show(b)}</td></tr>)}</tbody></table>
      {note && <p className="mt-2 text-2xs text-text-tertiary">{note}</p>}
    </figure>
  )
}

export type ColumnSeries = { label: string; tone: MiniTone }
export type ColumnPoint = { label: string; title: string; values: (number | null)[] }

/* Andamento nel tempo: una colonna per serie e per mese, sulla stessa scala, valore esatto nel
   tooltip e nella tabella nascosta. Un mese senza fonte è un trattino, non una colonna a zero. */
export function LabMiniColumns({ title, series, points, note }: { title: string; series: ColumnSeries[]; points: ColumnPoint[]; note?: string }) {
  const max = Math.max(0, ...points.flatMap(p => p.values.map(v => v == null ? 0 : Math.abs(v))))
  if (points.length < 2) return null
  return (
    <figure className="rounded-xl bg-surface-hover p-3">
      <figcaption className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="text-2xs font-semibold text-text-secondary">{title}</span>
        <span className="flex flex-wrap gap-x-3 text-2xs text-text-secondary">{series.map(s => <span key={s.label} className="inline-flex items-center gap-1.5"><span aria-hidden className="h-2 w-2 rounded-sm" style={{ backgroundColor: `var(--color-${s.tone})` }} />{s.label}</span>)}</span>
      </figcaption>
      <div role="img" aria-label={`${title}: ${points.map(p => `${p.title} ${series.map((s, i) => `${s.label} ${p.values[i] == null ? 'n/d' : eur2(p.values[i] as number)}`).join(', ')}`).join('; ')}`} className="mt-3 flex h-28 items-end gap-1">
        {points.map(p => (
          <div key={p.title} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-1" title={`${p.title}: ${series.map((s, i) => `${s.label} ${p.values[i] == null ? 'n/d' : eur2(p.values[i] as number)}`).join(' · ')}`}>
            <div className="flex flex-1 items-end justify-center gap-0.5">
              {series.map((s, i) => {
                const v = p.values[i]
                return v == null || max === 0
                  ? <span key={s.label} className="mb-0.5 h-px w-2 bg-text-tertiary" aria-hidden />
                  : <span key={s.label} className="w-full max-w-3 rounded-t" style={{ height: `${Math.max(Math.abs(v) / max * 100, v === 0 ? 0 : 3)}%`, backgroundColor: `var(--color-${v < 0 ? 'error' : s.tone})` }} />
              })}
            </div>
            <span className="truncate text-center text-2xs text-text-tertiary">{p.label}</span>
          </div>
        ))}
      </div>
      <table className="sr-only"><caption>{title}</caption><thead><tr><th>Mese</th>{series.map(s => <th key={s.label}>{s.label}</th>)}</tr></thead><tbody>{points.map(p => <tr key={p.title}><th>{p.title}</th>{p.values.map((v, i) => <td key={i}>{v == null ? 'n/d' : eur2(v)}</td>)}</tr>)}</tbody></table>
      {note && <p className="mt-2 text-2xs text-text-tertiary">{note}</p>}
    </figure>
  )
}
