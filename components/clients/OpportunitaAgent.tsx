'use client'
import { useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, ChevronDown, Send, Sparkles } from 'lucide-react'
import type { Opportunity, OpportunityKind } from '@/lib/opportunita'

const KIND: Record<OpportunityKind, { label: string; tone: string }> = {
  da_quotare: { label: 'Da quotare', tone: 'bg-warning-dim text-warning' },
  recupero_credito: { label: 'Recupero credito', tone: 'bg-error-dim text-error' },
  rinnovo: { label: 'Rinnovo', tone: 'bg-info-dim text-info' },
  riattivare: { label: 'Riattivare', tone: 'bg-accent-dim text-accent' },
  cross_sell: { label: 'Nuova area', tone: 'bg-success-dim text-success' },
}
const eur = (n: number) => `${Math.round(n).toLocaleString('it-IT')} €`

/** Chiede all'assistente (Ctrl+J): lo stesso agente con gli strumenti, aperto con la domanda già scritta. */
const ask = (message: string) => window.dispatchEvent(new CustomEvent('assistant-ask', { detail: { message } }))

export function OpportunitaAgent({ items }: { items: Opportunity[] }) {
  const [all, setAll] = useState(false)
  const [q, setQ] = useState('')
  const shown = all ? items : items.slice(0, 3)
  const total = items.filter(i => i.value != null).reduce((t, i) => t + (i.value ?? 0), 0)

  return (
    <section aria-labelledby="opp-t" className="rounded-2xl border border-border bg-surface p-4 sm:p-5 space-y-3">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gold text-on-gold"><Sparkles className="h-4 w-4" aria-hidden /></span>
          <div>
            <h2 id="opp-t" className="text-base font-semibold text-text-primary">Agente opportunità</h2>
            <p className="text-2xs text-text-secondary">
              {items.length === 0 ? 'Oggi non vedo opportunità nei dati. Chiedimi pure di cercarne.'
                : `Ho trovato ${items.length} ${items.length === 1 ? 'opportunità' : 'opportunità'} dai dati dei clienti${total > 0 ? ` · fino a ${eur(total)}/anno dove il valore è deducibile` : ''}.`}
            </p>
          </div>
        </div>
      </header>

      {items.length > 0 && (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {shown.map(o => (
            <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-3">
              <div className="min-w-0 flex-1 basis-64">
                <p className="flex flex-wrap items-center gap-2 text-sm text-text-primary">
                  <span className={`rounded-full px-2 py-0.5 text-2xs font-semibold ${KIND[o.kind].tone}`}>{KIND[o.kind].label}</span>
                  <Link href={`/clienti/${o.clientId}`} className="font-semibold hover:underline">{o.client}</Link>
                </p>
                <p className="mt-1 text-sm text-text-primary">{o.title}</p>
                <p className="text-2xs text-text-secondary">{o.why}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-right text-2xs text-text-secondary">
                  {o.value != null ? <><span className="block text-sm font-semibold tabular-nums text-text-primary">{eur(o.value)}/anno</span>{o.valueNote}</> : 'valore n/d'}
                </span>
                <button type="button" onClick={() => ask(o.prompt)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border-interactive px-3 text-2xs font-semibold text-text-primary hover:bg-surface-hover">
                  Approfondisci <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                </button>
              </div>
            </li>))}
        </ul>
      )}
      {items.length > 3 && (
        <button type="button" onClick={() => setAll(v => !v)} aria-expanded={all} className="inline-flex min-h-9 items-center gap-1 text-2xs font-medium text-text-secondary hover:text-text-primary">
          {all ? 'Mostra meno' : `Mostra tutte le ${items.length}`}<ChevronDown className={`h-3.5 w-3.5 transition-transform ${all ? 'rotate-180' : ''}`} aria-hidden />
        </button>
      )}

      <form onSubmit={e => { e.preventDefault(); if (q.trim()) { ask(q.trim()); setQ('') } }} className="flex gap-2">
        <label className="sr-only" htmlFor="opp-q">Chiedi all'agente</label>
        <input id="opp-q" value={q} onChange={e => setQ(e.target.value)} maxLength={400}
          placeholder="Chiedi all'agente: «quali clienti posso far crescere?», «chi rischia di fermarsi?»…"
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-border-interactive bg-background px-3 text-sm text-text-primary placeholder:text-text-tertiary" />
        <button type="submit" disabled={!q.trim()} aria-label="Invia all'agente" className="inline-flex min-h-11 w-11 items-center justify-center rounded-xl bg-gold text-on-gold disabled:opacity-40"><Send className="h-4 w-4" aria-hidden /></button>
      </form>
    </section>
  )
}
