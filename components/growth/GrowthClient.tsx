'use client'

import { useMemo, useState } from 'react'
import { ArrowDownUp, Search, X } from 'lucide-react'
import {
  CRITERI_GROWTH, ETICHETTA_SEZIONE, FILTRI_VUOTI, PERIODI_GROWTH, SEZIONI,
  conta, filtra, ordina, perCampagna, perFatturato, perMotivo,
  type CriterioGrowth, type FiltriGrowth, type PeriodoGrowth, type RigaGrowth, type Sezione,
} from '@/lib/growth'

const TONO: Record<Sezione, string> = {
  nuovi: 'text-info', contatto: 'text-warning', acquisiti: 'text-success', persi: 'text-error',
}
const CAMPO = 'min-h-11 rounded-xl border border-border-interactive bg-background px-3 text-base text-text-primary sm:text-sm'
const CHIP = (on: boolean) => `min-h-10 rounded-xl border px-3 text-sm font-semibold transition-colors ${on
  ? 'border-gold bg-gold-dim text-gold-text' : 'border-border text-text-secondary hover:bg-surface-hover hover:text-text-primary'}`
const PAGINA = 50

const giornoIt = (g: string | null) => (g ? `${g.slice(8)}/${g.slice(5, 7)}/${g.slice(0, 4)}` : 'data n/d')

/**
 * §582 — il riepilogo del growth per chi non lavora i lead: quanti arrivano, da quale campagna, che
 * aziende sono, quanto dichiarano di fatturare — e in quale delle quattro sezioni stanno. Niente fase
 * vera, niente contatti: il server non li manda (`lib/growth-load.ts`).
 */
export function GrowthClient({ righe, oggi }: { righe: RigaGrowth[]; oggi: string }) {
  const [f, setF] = useState<FiltriGrowth>(FILTRI_VUOTI)
  const [campo, setCampo] = useState<CriterioGrowth>('arrivo')
  const [verso, setVerso] = useState<'asc' | 'desc'>('desc')
  const [vista, setVista] = useState<'aggregato' | 'campagne'>('aggregato')
  const [mostra, setMostra] = useState<Record<string, number>>({})
  const imposta = (p: Partial<FiltriGrowth>) => { setF(x => ({ ...x, ...p })); setMostra({}) }

  const tutteCampagne = useMemo(() => perCampagna(righe).map(c => c.campagna), [righe])
  /* le quattro carte contano senza il filtro di sezione: scegliere «Persi» non deve azzerare le altre */
  const perCarta = useMemo(() => conta(filtra(righe, f, oggi, { sezione: true })), [righe, f, oggi])
  const viste = useMemo(() => ordina(filtra(righe, f, oggi), campo, verso), [righe, f, oggi, campo, verso])
  const campagne = useMemo(() => perCampagna(filtra(righe, f, oggi, { campagne: true })), [righe, f, oggi])
  const motivi = useMemo(() => perMotivo(viste), [viste])
  const fatturati = useMemo(() => perFatturato(viste), [viste])
  const filtrato = f.q.trim() !== '' || f.periodo !== 'tutto' || f.sezione !== null || f.campagne.length > 0

  const sezioni = f.sezione ? [f.sezione] : SEZIONI
  const maxFatturato = Math.max(1, ...fatturati.map(y => y.quanti))

  return (
    <div className="space-y-5">
      <section aria-label="Sezioni" className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {SEZIONI.map(s => (
          <button key={s} type="button" aria-pressed={f.sezione === s} onClick={() => imposta({ sezione: f.sezione === s ? null : s })}
            className={`rounded-2xl border p-3 text-left transition-colors ${f.sezione === s ? 'border-gold bg-gold-dim' : 'border-border bg-surface hover:bg-surface-hover'}`}>
            <p className="text-sm font-semibold text-text-secondary">{ETICHETTA_SEZIONE[s]}</p>
            <p className={`font-heading text-3xl font-bold tabular ${TONO[s]}`}>{perCarta[s]}</p>
            <p className="text-2xs text-text-tertiary">{perCarta.totale ? `${Math.round((perCarta[s] / perCarta.totale) * 100)}% dei lead del periodo` : 'nessun lead nel periodo'}</p>
          </button>
        ))}
      </section>

      <section aria-label="Filtri" className="space-y-2 rounded-2xl border border-border bg-surface p-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-48 flex-1">
            <span className="sr-only">Cerca azienda, campagna o fatturato</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary" aria-hidden />
            <input value={f.q} onChange={e => imposta({ q: e.target.value })} placeholder="Cerca azienda, campagna, fatturato…" className={`${CAMPO} w-full pl-9`} />
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-text-secondary">
            <span>Periodo</span>
            <select value={f.periodo} onChange={e => imposta({ periodo: e.target.value as PeriodoGrowth })} className={CAMPO}>
              {PERIODI_GROWTH.map(p => <option key={p.chiave} value={p.chiave}>{p.etichetta}</option>)}
            </select>
          </label>
          {f.periodo === 'custom' && (
            <>
              <label className="inline-flex items-center gap-1.5 text-sm text-text-secondary"><span>dal</span>
                <input type="date" max={oggi} value={f.dal ?? ''} onChange={e => imposta({ dal: e.target.value || null })} className={CAMPO} /></label>
              <label className="inline-flex items-center gap-1.5 text-sm text-text-secondary"><span>al</span>
                <input type="date" max={oggi} value={f.al ?? ''} onChange={e => imposta({ al: e.target.value || null })} className={CAMPO} /></label>
            </>
          )}
          <label className="inline-flex items-center gap-2 text-sm text-text-secondary">
            <span>Ordina per</span>
            <select value={campo} onChange={e => setCampo(e.target.value as CriterioGrowth)} className={CAMPO}>
              {CRITERI_GROWTH.map(c => <option key={c.campo} value={c.campo}>{c.etichetta}</option>)}
            </select>
          </label>
          <button type="button" onClick={() => setVerso(v => (v === 'asc' ? 'desc' : 'asc'))} className={`${CHIP(false)} inline-flex items-center gap-1.5`}
            aria-label={`Verso: ${verso === 'asc' ? 'crescente' : 'decrescente'}`}><ArrowDownUp className="h-4 w-4" aria-hidden />{verso === 'asc' ? 'Dal più basso' : 'Dal più alto'}</button>
          {filtrato && <button type="button" onClick={() => { setF(FILTRI_VUOTI); setMostra({}) }} className={`${CHIP(false)} inline-flex items-center gap-1`}><X className="h-4 w-4" aria-hidden />Azzera</button>}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm text-text-secondary">Campagne</span>
          {tutteCampagne.map(c => (
            <button key={c} type="button" aria-pressed={f.campagne.includes(c)} className={CHIP(f.campagne.includes(c))}
              onClick={() => imposta({ campagne: f.campagne.includes(c) ? f.campagne.filter(x => x !== c) : [...f.campagne, c] })}>{c}</button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Come leggere i lead">
          <button type="button" role="radio" aria-checked={vista === 'aggregato'} onClick={() => setVista('aggregato')} className={CHIP(vista === 'aggregato')}>Tutti insieme</button>
          <button type="button" role="radio" aria-checked={vista === 'campagne'} onClick={() => setVista('campagne')} className={CHIP(vista === 'campagne')}>Divisi per campagna</button>
          <span className="ml-auto text-2xs text-text-tertiary">{viste.length} di {righe.length} lead</span>
        </div>
      </section>

      {vista === 'campagne' ? (
        <section aria-label="Per campagna" className="overflow-x-auto rounded-2xl border border-border bg-surface">
          <table className="w-full min-w-[40rem] text-sm">
            <thead><tr className="border-b border-border text-left text-2xs uppercase tracking-wider text-text-tertiary">
              <th scope="col" className="px-3 py-2">Campagna</th>
              {SEZIONI.map(s => <th key={s} scope="col" className="px-3 py-2 text-right">{ETICHETTA_SEZIONE[s]}</th>)}
              <th scope="col" className="px-3 py-2 text-right">Totale</th>
            </tr></thead>
            <tbody className="divide-y divide-border">
              {campagne.map(c => (
                <tr key={c.campagna} className="hover:bg-surface-hover">
                  <th scope="row" className="px-3 py-2 text-left font-semibold text-text-primary">
                    <button type="button" onClick={() => { imposta({ campagne: [c.campagna] }); setVista('aggregato') }} className="text-left hover:text-gold-text" title="Vedi i lead di questa campagna">{c.campagna}</button>
                  </th>
                  {SEZIONI.map(s => <td key={s} className={`px-3 py-2 text-right tabular ${c[s] ? TONO[s] : 'text-text-tertiary'}`}>{c[s]}</td>)}
                  <td className="px-3 py-2 text-right font-semibold tabular text-text-primary">{c.totale}</td>
                </tr>
              ))}
              {!campagne.length && <tr><td colSpan={6} className="px-3 py-8 text-center text-text-tertiary">Nessun lead con questi filtri.</td></tr>}
            </tbody>
          </table>
        </section>
      ) : (
        <div className="space-y-4">
          {sezioni.map(s => {
            const di = viste.filter(r => r.sezione === s)
            const n = mostra[s] ?? PAGINA
            return (
              <section key={s} aria-label={ETICHETTA_SEZIONE[s]} className="rounded-2xl border border-border bg-surface">
                <h2 className="flex items-baseline gap-2 border-b border-border px-3 py-2 text-base font-semibold text-text-primary">
                  <span className={TONO[s]}>{ETICHETTA_SEZIONE[s]}</span><span className="text-sm font-normal text-text-tertiary tabular">{di.length}</span>
                </h2>
                {!di.length ? <p className="px-3 py-6 text-center text-sm text-text-tertiary">Nessun lead con questi filtri.</p> : (
                  <ul className="divide-y divide-border">
                    {di.slice(0, n).map(r => (
                      <li key={r.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-2">
                        <span className="min-w-0 flex-1 basis-48 truncate text-sm font-semibold text-text-primary">{r.azienda}</span>
                        <span className="text-xs text-text-secondary">{r.campagna}</span>
                        <span className="text-2xs tabular text-text-tertiary">{giornoIt(r.arrivo)}</span>
                        <span className="text-2xs text-text-secondary">{r.fatturato ? `fatturato ${r.fatturato}` : 'fatturato n/d'}</span>
                        {r.motivo && <span className="text-2xs text-error">{r.motivo}</span>}
                      </li>
                    ))}
                  </ul>
                )}
                {di.length > n && <button type="button" onClick={() => setMostra(m => ({ ...m, [s]: n + PAGINA }))} className="w-full border-t border-border px-3 py-2.5 text-sm font-semibold text-text-secondary hover:bg-surface-hover">Mostra altri {Math.min(PAGINA, di.length - n)} di {di.length - n}</button>}
              </section>
            )
          })}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section aria-label="Fatturato dichiarato" className="space-y-2 rounded-2xl border border-border bg-surface p-3">
          <h2 className="text-base font-semibold text-text-primary">Fatturato dichiarato</h2>
          <p className="text-2xs text-text-tertiary">Quello che il lead scrive nel modulo, non un dato verificato.</p>
          {fatturati.map(x => (
            <div key={x.fascia} className="space-y-0.5">
              <div className="flex justify-between text-sm"><span className="text-text-secondary">{x.fascia}</span><span className="tabular text-text-primary">{x.quanti}</span></div>
              <div className="h-1.5 rounded-full bg-surface-active"><div className="h-1.5 rounded-full bg-gold" style={{ width: `${(x.quanti / maxFatturato) * 100}%` }} /></div>
            </div>
          ))}
          {!fatturati.length && <p className="text-sm text-text-tertiary">Nessun lead con questi filtri.</p>}
        </section>
        <section aria-label="Perché si perdono" className="space-y-2 rounded-2xl border border-border bg-surface p-3">
          <h2 className="text-base font-semibold text-text-primary">Perché si perdono</h2>
          <p className="text-2xs text-text-tertiary">Il feedback che torna dalle obiezioni: motivo scritto da chi ha chiuso il lead.</p>
          {motivi.map(x => (
            <div key={x.motivo} className="flex justify-between text-sm"><span className="text-text-secondary">{x.motivo}</span><span className="tabular text-text-primary">{x.quanti}</span></div>
          ))}
          {!motivi.length && <p className="text-sm text-text-tertiary">Nessun motivo registrato nel periodo.</p>}
        </section>
      </div>
    </div>
  )
}
