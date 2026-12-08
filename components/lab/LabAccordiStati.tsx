'use client'

import { useState } from 'react'
import { CircleCheck, CirclePause, Clock, Flag, ChevronDown } from 'lucide-react'
import Link from '@/components/lab/LabLink'
import { OVERVIEW_STATES, type OverviewMetric, type OverviewRow, type OverviewState } from '@/lib/lab-deals-view'
import { eur2 } from '@/lib/money'

/* §570 — gli stati a colpo d'occhio. Il colore non è mai da solo: ogni stato ha icona e nome, e fra i segmenti c'è uno stacco. */
const STATI: Record<OverviewState, { label: string; color: string; ink: string; Icon: typeof Clock }> = {
  attivo: { label: 'Attivi', color: 'var(--color-success)', ink: 'text-success', Icon: CircleCheck },
  da_avviare: { label: 'Da avviare', color: 'var(--color-accent)', ink: 'text-accent', Icon: Clock },
  sospeso: { label: 'Sospesi', color: 'var(--color-orange)', ink: 'text-orange', Icon: CirclePause },
  concluso: { label: 'Conclusi', color: 'var(--color-text-tertiary)', ink: 'text-text-secondary', Icon: Flag },
}
const MISURE: [OverviewMetric, string][] = [['progetti', 'Progetti'], ['monthly', 'Canoni mensili'], ['oneOff', 'A corpo']]
const somma = (rows: OverviewRow[]) => Math.round(rows.reduce((t, r) => t + r.item.amount, 0) * 100) / 100

export default function LabAccordiStati({ rows }: { rows: OverviewRow[] }) {
  const [metric, setMetric] = useState<OverviewMetric>('progetti')
  const [only, setOnly] = useState<OverviewState | null>(null)
  const [hover, setHover] = useState<{ client: string; state: OverviewState } | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const format = (n: number) => metric === 'progetti' ? String(n) : eur2(n)
  const current = rows.filter(r => r.metric === metric)
  const visible = current.filter(r => !only || r.state === only)
  const total = somma(current)
  const states = OVERVIEW_STATES.filter(s => !only || s === only)
  const clients = Array.from(new Set(visible.map(r => r.client)))
    .map(client => ({ client, items: visible.filter(r => r.client === client) }))
    .map(c => ({ ...c, total: somma(c.items) }))
    .sort((a, b) => b.total - a.total || a.client.localeCompare(b.client, 'it'))
  const max = Math.max(1, ...clients.map(c => c.total))
  const shown = all ? clients : clients.slice(0, 8)

  return <section aria-label="Accordi e progetti per stato" className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h2 className="text-lg font-semibold text-text-primary">A che punto sono</h2><p className="text-2xs text-text-secondary">Tocca uno stato per isolarlo, un cliente per vedere cosa c’è dentro.</p></div>
      <div role="group" aria-label="Cosa misurare" className="flex rounded-xl bg-surface-hover p-1">
        {MISURE.map(([key, label]) => <button key={key} type="button" aria-pressed={metric === key} onClick={() => { setMetric(key); setOpen(null) }} className={`min-h-9 rounded-lg px-3 text-2xs font-semibold ${metric === key ? 'bg-surface text-text-primary shadow-sm' : 'text-text-secondary hover:text-text-primary'}`}>{label}</button>)}
      </div>
    </div>

    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{OVERVIEW_STATES.map(state => {
      const { label, color, ink, Icon } = STATI[state]
      const mine = rows.filter(r => r.state === state)
      const value = somma(current.filter(r => r.state === state))
      const count = (m: OverviewMetric) => mine.filter(r => r.metric === m).length
      const agreements = count('monthly') + count('oneOff')
      return <button key={state} type="button" aria-pressed={only === state} onClick={() => { setOnly(only === state ? null : state); setOpen(null) }}
        className={`group relative overflow-hidden rounded-2xl border p-4 text-left transition-all hover:-translate-y-0.5 hover:shadow-lg ${only === state ? 'border-border-strong bg-surface-active' : 'border-border bg-surface'} ${only && only !== state ? 'opacity-50' : ''}`}
        style={{ backgroundImage: `linear-gradient(140deg, color-mix(in srgb, ${color} 14%, transparent), transparent 65%)` }}>
        <span className={`flex items-center gap-2 text-2xs font-semibold ${ink}`}><Icon size={16} aria-hidden="true" />{label}</span>
        <span className="mt-2 block text-2xl font-bold tabular-nums text-text-primary">{format(value)}</span>
        <span className="mt-1 block text-2xs text-text-secondary">{count('progetti')} progetti · {agreements} accordi</span>
        <span className="mt-1 block text-2xs text-text-tertiary">{total ? `${Math.round(value / total * 100)}% del totale` : 'nessun dato'}{state === 'sospeso' && metric === 'monthly' && value > 0 ? ' · fermo' : ''}</span>
        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1" style={{ background: color }} />
      </button>
    })}</div>

    {total > 0 && <div role="img" aria-label={`Composizione: ${OVERVIEW_STATES.map(s => `${STATI[s].label} ${format(somma(current.filter(r => r.state === s)))}`).join(', ')}`} className="flex h-4 gap-0.5 overflow-hidden rounded-full">
      {OVERVIEW_STATES.map(s => { const v = somma(current.filter(r => r.state === s)); return v > 0 && <span key={s} title={`${STATI[s].label}: ${format(v)}`} className="h-full transition-all duration-500" style={{ flexGrow: v, flexBasis: 0, minWidth: 4, background: STATI[s].color, opacity: only && only !== s ? 0.25 : 1 }} /> })}
    </div>}

    <ul className="space-y-1">{shown.map(c => <li key={c.client} className="rounded-xl">
      <button type="button" aria-expanded={open === c.client} onClick={() => setOpen(open === c.client ? null : c.client)} className="grid w-full grid-cols-1 items-center gap-1 rounded-xl px-2 py-2 text-left hover:bg-surface-hover sm:grid-cols-[minmax(0,14rem)_1fr_8rem] sm:gap-3">
        <span className="flex min-w-0 items-center gap-1.5 text-sm text-text-primary"><ChevronDown size={14} aria-hidden="true" className={`shrink-0 text-text-tertiary transition-transform ${open === c.client ? '' : '-rotate-90'}`} /><span className="truncate">{c.client}</span></span>
        <span className="flex h-6 gap-0.5" style={{ width: `${Math.max(2, c.total / max * 100)}%` }}>
          {states.map(s => { const v = somma(c.items.filter(r => r.state === s)); return v > 0 && <span key={s} onMouseEnter={() => setHover({ client: c.client, state: s })} onMouseLeave={() => setHover(null)}
            className="h-full transition-all duration-500 last:rounded-r-md hover:brightness-110" style={{ flexGrow: v, flexBasis: 0, minWidth: 4, background: STATI[s].color }} /> })}
        </span>
        <span className="text-sm font-semibold tabular-nums text-text-primary sm:text-right">{hover?.client === c.client ? <span className="text-2xs">{STATI[hover.state].label}: {format(somma(c.items.filter(r => r.state === hover.state)))}</span> : format(c.total)}</span>
      </button>
      {open === c.client && <ul className="mb-2 ml-5 space-y-1 border-l border-border pl-3">{states.flatMap(s => c.items.filter(r => r.state === s)).map(r => { const { label, ink, Icon } = STATI[r.state]; return <li key={r.item.id}>
        <Link href={r.item.href} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-2 py-1 hover:bg-surface-hover">
          <span className={`flex w-28 shrink-0 items-center gap-1.5 text-2xs font-semibold ${ink}`}><Icon size={13} aria-hidden="true" />{label}</span>
          <span className="min-w-0 flex-1"><span className="block text-sm text-text-primary">{r.item.label}</span><span className="block text-2xs text-text-tertiary">{r.item.note}</span></span>
          {metric !== 'progetti' && <span className="text-sm tabular-nums text-text-primary">{eur2(r.item.amount)}</span>}
        </Link>
      </li> })}</ul>}
    </li>)}</ul>
    {clients.length > 8 && <button type="button" onClick={() => setAll(!all)} className="min-h-11 rounded-xl border border-border-interactive px-3 text-sm text-text-primary hover:bg-surface-hover">{all ? 'Mostra i primi 8' : `Mostra tutti i ${clients.length} clienti`}</button>}
    {!clients.length && <p className="text-sm text-text-secondary">Niente da mostrare per questa misura{only ? ` fra i ${STATI[only].label.toLowerCase()}` : ''}.</p>}
    <p className="text-2xs text-text-tertiary">IVA esclusa. Ogni stato è separato: i canoni sospesi e conclusi non si sommano a quelli attivi. «Da avviare» comprende le bozze. Un progetto con più accordi prende lo stato più vivo.</p>
  </section>
}
