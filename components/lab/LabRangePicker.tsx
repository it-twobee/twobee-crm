import Link from '@/components/lab/LabLink'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { RANGE_MODES, type OverviewRange } from '@/lib/lab-range'
import { shiftMonth } from '@/lib/pl'

/* Il selettore del periodo del riepilogo: un solo gruppo di scelte, senza JavaScript. Anno e trimestri
   scorrono per anno, il mese per mese, il personalizzato apre le due date. */

const field = 'mt-1 min-h-11 w-full min-w-0 rounded-xl border border-border-interactive bg-surface px-3 text-sm text-text-primary'
const step = 'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border-interactive text-text-secondary hover:bg-surface-hover'

export default function LabRangePicker({ range, today, action = '/economics' }: { range: OverviewRange; today: string; action?: string }) {
  const href = (q: Record<string, string>) => `${action}?${new URLSearchParams(q)}`
  const year = String(range.year)
  const tab = (key: string): Record<string, string> => key === 'mese' ? { p: 'mese', m: `${year === today.slice(0, 4) ? today.slice(0, 7) : year + '-01'}` }
    : key === 'libero' ? { p: 'libero', dal: range.from, al: range.to < today ? range.to : today }
    : { p: key, a: year }
  const month = range.from.slice(0, 7) + '-01'
  const prev = range.mode === 'mese' ? href({ p: 'mese', m: shiftMonth(month, -1).slice(0, 7) }) : href({ p: range.mode, a: String(range.year - 1) })
  const next = range.mode === 'mese' ? href({ p: 'mese', m: shiftMonth(month, 1).slice(0, 7) }) : href({ p: range.mode, a: String(range.year + 1) })
  return <section aria-label="Periodo del riepilogo" className="space-y-3 rounded-2xl border border-border bg-surface p-3 sm:p-4">
    <div className="flex flex-wrap items-center gap-2">
      <nav aria-label="Scegli il periodo" className="flex min-w-0 flex-1 flex-wrap gap-1.5">
        {RANGE_MODES.map(m => {
          const on = range.mode === m.key
          return <Link key={m.key} href={href(tab(m.key))} aria-current={on ? 'true' : undefined}
            className={`inline-flex min-h-11 items-center rounded-xl border px-3 text-sm ${on ? 'border-gold bg-gold font-semibold text-on-gold' : 'border-border-interactive text-text-primary hover:bg-surface-hover'}`}>{m.label}</Link>
        })}
      </nav>
      {range.mode !== 'libero' && <div className="flex items-center gap-1.5">
        <Link href={prev} aria-label={range.mode === 'mese' ? 'Mese precedente' : 'Anno precedente'} className={step}><ChevronLeft className="h-5 w-5" aria-hidden /></Link>
        <span className="min-w-[8.5rem] text-center text-sm font-semibold capitalize text-text-primary">{range.label}</span>
        <Link href={next} aria-label={range.mode === 'mese' ? 'Mese successivo' : 'Anno successivo'} className={step}><ChevronRight className="h-5 w-5" aria-hidden /></Link>
      </div>}
    </div>
    {range.mode === 'libero' && <form method="get" action={action} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
      <input type="hidden" name="p" value="libero" />
      <label className="min-w-0 text-2xs text-text-secondary">Dal<input required type="date" name="dal" defaultValue={range.from} className={field} /></label>
      <label className="min-w-0 text-2xs text-text-secondary">Al<input required type="date" name="al" defaultValue={range.to} className={field} /></label>
      <button className="min-h-11 rounded-xl bg-gold px-4 text-sm font-semibold text-on-gold">Mostra periodo</button>
    </form>}
    <p className="text-2xs text-text-secondary">
      {range.label}: dal {range.from} al {range.to}.{' '}
      {!range.started ? 'Il periodo non è ancora iniziato: nessun dato da mostrare.' : range.to > today ? `I fatti successivi al ${today} non esistono ancora e non sono contati come zero.` : 'Periodo concluso.'}
    </p>
    {range.issue && <p role="alert" className="text-sm text-warning">{range.issue}</p>}
  </section>
}
