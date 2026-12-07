'use client'

import { useMemo, useState } from 'react'
import { CalendarCheck, ChevronDown, Lightbulb, MessageCircleQuestion, Search, ShieldAlert, Stethoscope, Target } from 'lucide-react'
import { PERCORSI, type TipoLead } from '@/lib/vendite-contenuti'

const TIPI: TipoLead[] = ['growth', 'digital']
type Vista = 'pain' | 'domande' | 'obiezioni'

/**
 * Domande da fare e obiezioni da gestire, per tipo di lead. Un solo posto da consultare durante una
 * chiamata: si sceglie il tipo, si cerca una parola, si apre la voce che serve.
 */
export function ObiezioniClient({ iniziale = 'growth' }: { iniziale?: TipoLead }) {
  const [tipo, setTipo] = useState<TipoLead>(iniziale)
  const [vista, setVista] = useState<Vista>('pain')
  const [q, setQ] = useState('')
  const percorso = PERCORSI[tipo]
  const ago = q.trim().toLocaleLowerCase('it')

  const obiezioni = useMemo(() => percorso.obiezioni.filter(o =>
    !ago || `${o.frase} ${o.sotto} ${o.risposta} ${o.domanda}`.toLocaleLowerCase('it').includes(ago)), [percorso, ago])
  const pain = useMemo(() => percorso.painPoint.filter(p =>
    !ago || `${p.titolo} ${p.come} ${p.conseguenza} ${p.domanda}`.toLocaleLowerCase('it').includes(ago)), [percorso, ago])
  const gruppi = useMemo(() => percorso.gruppi.map(g => ({
    ...g, domande: g.domande.filter(d => !ago || `${g.titolo} ${d}`.toLocaleLowerCase('it').includes(ago)),
  })).filter(g => g.domande.length), [percorso, ago])

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* i comandi restano agganciati in alto mentre si scorre: durante una chiamata si cambia voce con un dito */}
      <div className="sticky top-0 z-10 -mx-3 space-y-2 border-b border-border bg-background px-3 pb-3 pt-3 sm:static sm:mx-0 sm:space-y-4 sm:border-0 sm:px-0 sm:pb-0 sm:pt-0">
      <div role="tablist" aria-label="Tipo di lead" className="grid grid-cols-2 gap-2 sm:max-w-md">
        {TIPI.map(t => (
          <button key={t} role="tab" aria-selected={tipo === t} type="button" onClick={() => setTipo(t)}
            className={`min-h-12 sm:min-h-11 rounded-xl border px-3 sm:px-4 text-sm font-semibold press transition-colors ${
              tipo === t ? 'bg-gold border-gold text-on-gold shadow-soft' : 'bg-surface border-border text-text-secondary hover:text-text-primary hover:bg-surface-hover'}`}>
            {PERCORSI[t].nome}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <div role="tablist" aria-label="Cosa consultare" className="grid w-full grid-cols-3 rounded-xl border border-border bg-surface p-1 sm:inline-flex sm:w-auto">
          {([['pain', 'Pain point', Stethoscope, percorso.painPoint.length], ['obiezioni', 'Obiezioni', ShieldAlert, percorso.obiezioni.length], ['domande', 'Domande', MessageCircleQuestion, percorso.gruppi.reduce((n, g) => n + g.domande.length, 0)]] as const).map(([k, nome, Icona, n]) => (
            <button key={k} role="tab" aria-selected={vista === k} type="button" onClick={() => setVista(k)}
              className={`inline-flex min-h-10 items-center justify-center gap-1.5 sm:gap-2 rounded-lg px-2 sm:px-3 text-sm font-semibold transition-colors ${vista === k ? 'bg-surface-active text-text-primary' : 'text-text-secondary hover:text-text-primary'}`}>
              <Icona className="w-4 h-4" aria-hidden />{nome}<span className="text-2xs tabular text-text-tertiary">{n}</span>
            </button>
          ))}
        </div>
        <label className="flex w-full flex-1 items-center gap-2 rounded-xl border border-border-interactive bg-background px-3 min-h-12 sm:min-h-11 sm:min-w-[14rem] sm:max-w-sm">
          <Search className="w-4 h-4 shrink-0 text-text-tertiary" aria-hidden />
          <span className="sr-only">Cerca nel contenuto</span>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cerca una parola, es. prezzo, tempo, dati…" className="flex-1 bg-transparent text-base sm:text-sm text-text-primary outline-none placeholder:text-text-tertiary" />
        </label>
      </div>

      </div>

      <section className="rounded-2xl border border-border bg-surface p-3 sm:p-5 grid gap-3 sm:gap-4 sm:grid-cols-2">
        <div className="flex gap-3">
          <Target className="w-4 h-4 mt-0.5 shrink-0 text-gold-text" aria-hidden />
          <div><p className="text-2xs font-semibold uppercase tracking-wider text-text-tertiary">Chi è</p>
            <p className="text-sm text-text-primary mt-0.5">{percorso.chi}</p></div>
        </div>
        <div className="flex gap-3">
          <Lightbulb className="w-4 h-4 mt-0.5 shrink-0 text-gold-text" aria-hidden />
          <div><p className="text-2xs font-semibold uppercase tracking-wider text-text-tertiary">Cosa cerca davvero</p>
            <p className="text-sm text-text-primary mt-0.5">{percorso.cosaCerca}</p></div>
        </div>
      </section>

      <section aria-label={percorso.audit.titolo} className="rounded-2xl border border-border-strong bg-gold-dim p-3 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gold text-on-gold"><CalendarCheck className="h-5 w-5" aria-hidden /></span>
          <div className="min-w-0">
            <p className="text-2xs font-semibold uppercase tracking-wider text-gold-text">Obiettivo della chiamata</p>
            <h2 className="text-base font-bold text-text-primary font-heading">{percorso.audit.titolo}</h2>
            <p className="mt-1 text-sm text-text-primary">{percorso.audit.cosaE}</p>
          </div>
        </div>
        <details className="group mt-3 rounded-xl border border-border bg-surface">
          <summary className="flex min-h-12 cursor-pointer select-none items-center justify-between gap-2 px-4 text-sm font-semibold text-text-primary list-none [&::-webkit-details-marker]:hidden">
            Come fissarlo, e cosa dire<ChevronDown className="h-4 w-4 shrink-0 text-text-tertiary transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <div className="space-y-3 border-t border-border p-4">
            <p className="text-sm text-text-secondary">{percorso.audit.perche}</p>
            <ol className="space-y-1.5 text-sm text-text-primary">{percorso.audit.come.map((c, i) => <li key={c} className="flex gap-2"><span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gold-dim text-2xs font-bold text-gold-text tabular">{i + 1}</span>{c}</li>)}</ol>
            <Blocco titolo="La frase per proporlo" testo={percorso.audit.frase} tono="info" />
            <Blocco titolo="Se chiedono quanto costa" testo={percorso.audit.seChiedonoCosti} tono="warning" />
          </div>
        </details>
      </section>

      {vista === 'pain' ? (
        pain.length === 0 ? <Vuoto /> : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {pain.map(p => (
              <li key={p.id} className="rounded-2xl border border-border bg-surface p-4">
                <h3 className="text-base sm:text-sm font-bold text-text-primary">{p.titolo}</h3>
                <p className="mt-2 text-sm italic text-text-secondary">{p.come}</p>
                <p className="mt-2 text-sm text-text-primary"><span className="font-semibold">Cosa gli costa: </span>{p.conseguenza}</p>
                <div className="mt-3"><Blocco titolo="Per farlo emergere" testo={p.domanda} tono="info" /></div>
              </li>
            ))}
          </ul>
        )
      ) : vista === 'obiezioni' ? (
        obiezioni.length === 0 ? <Vuoto /> : (
          <ul className="space-y-2">
            {obiezioni.map(o => (
              <li key={o.id}>
                <details className="group rounded-2xl border border-border bg-surface open:border-border-strong">
                  <summary className="flex min-h-14 cursor-pointer select-none items-center gap-3 px-4 py-3 hover:bg-surface-hover active:bg-surface-active rounded-2xl list-none [&::-webkit-details-marker]:hidden">
                    <span className="flex-1 text-base sm:text-sm font-semibold leading-snug text-text-primary">{o.frase}</span>
                    <ChevronDown className="w-4 h-4 shrink-0 text-text-tertiary transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <div className="grid gap-3 border-t border-border p-4 sm:grid-cols-2">
                    <Blocco titolo="Cosa sta davvero dicendo" testo={o.sotto} />
                    <Blocco titolo="Come rispondere" testo={o.risposta} forte />
                    <Blocco titolo="La domanda da fare" testo={o.domanda} tono="info" />
                    {o.evita && <Blocco titolo="Cosa non dire" testo={o.evita} tono="warning" />}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )
      ) : gruppi.length === 0 ? <Vuoto /> : (
        <div className="grid gap-3 lg:grid-cols-2">
          {gruppi.map((g, i) => (
            <section key={g.id} className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <span aria-hidden className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gold-dim text-xs font-bold text-gold-text tabular">{i + 1}</span>
                <div><h2 className="text-sm font-bold text-text-primary font-heading">{g.titolo}</h2>
                  <p className="text-2xs text-text-tertiary mt-0.5">{g.scopo}</p></div>
              </div>
              <ul className="mt-3 space-y-2">
                {g.domande.map(d => <li key={d} className="flex gap-2 text-sm text-text-primary"><span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-gold" />{d}</li>)}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

function Blocco({ titolo, testo, tono, forte }: { titolo: string; testo: string; tono?: 'info' | 'warning'; forte?: boolean }) {
  const cls = tono === 'info' ? 'border-border-strong bg-info-dim' : tono === 'warning' ? 'border-border-strong bg-warning-dim' : forte ? 'border-border-strong bg-surface-hover' : 'border-border bg-background/40'
  const testoCls = tono === 'info' ? 'text-info' : tono === 'warning' ? 'text-warning' : 'text-text-tertiary'
  return (
    <div className={`rounded-xl border p-3 ${cls} ${forte ? 'sm:col-span-2' : ''}`}>
      <p className={`text-2xs font-semibold uppercase tracking-wider ${testoCls}`}>{titolo}</p>
      <p className="mt-1 text-sm leading-relaxed text-text-primary">{testo}</p>
    </div>
  )
}

const Vuoto = () => <p className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-text-secondary">Nessun risultato per questa ricerca.</p>
