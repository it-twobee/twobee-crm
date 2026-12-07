'use client'

import { useEffect, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { leggiRipartizione, salvaRipartizione, type RevCtx } from '@/app/actions/revenue'
import type { RevenueStream } from '@/lib/revenue'
import { formatCurrency } from '@/lib/utils'

/**
 * §531 — un accordo che copre più progetti non si replica per intero su
 * ciascuno: si scelgono i progetti e, se serve, **quanto** a ognuno. Senza
 * percentuali si divide in parti uguali; scritte, devono fare 100%. È quello che
 * il margine di ogni progetto legge: se le quote non tornano, il margine dice
 * «non attribuibile» invece di un numero inventato.
 */
export function Ripartizione({ stream, projects, canEdit, ctx }: {
  stream: RevenueStream; projects: { id: string; name: string }[]; canEdit: boolean; ctx: RevCtx
}) {
  const [scelti, setScelti] = useState<Record<string, string>>({})
  const [caricata, setCaricata] = useState(false)
  const [pending, start] = useTransition()
  useEffect(() => {
    let vivo = true
    void leggiRipartizione(stream.id).then(r => {
      if (!vivo) return
      const ps = r.length ? r : (stream.project_id ? [{ project_id: stream.project_id, percent: null }] : [])
      setScelti(Object.fromEntries(ps.map(x => [x.project_id, x.percent === null ? '' : String(x.percent)])))
      setCaricata(true)
    }).catch(() => setCaricata(true))
    return () => { vivo = false }
  }, [stream.id, stream.project_id])

  const ids = Object.keys(scelti)
  const scritte = ids.filter(id => scelti[id] !== '')
  const somma = scritte.reduce((t, id) => t + (Number(scelti[id]) || 0), 0)
  const miste = scritte.length > 0 && scritte.length < ids.length
  const nonTorna = scritte.length > 0 && Math.abs(somma - 100) > 0.51
  const uguali = ids.length > 1 && scritte.length === 0
  const quota = (id: string) => ids.length <= 1 ? 1 : uguali ? 1 / ids.length : (Number(scelti[id]) || 0) / 100

  const salva = () => start(async () => {
    try {
      await salvaRipartizione(stream.id, ids.map(id => ({ project_id: id, percent: scelti[id] === '' ? null : Number(scelti[id]) })), ctx)
      toast.success('Ripartizione salvata')
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Salvataggio non riuscito') }
  })
  if (!caricata) return null
  return (
    <fieldset className="rounded-xl border border-border bg-background/40 p-3">
      <legend className="px-1 text-2xs font-semibold text-text-secondary">Progetti coperti da questo accordo</legend>
      <p className="mb-2 text-2xs text-text-tertiary">Spunta i progetti che l&apos;accordo copre. Senza percentuali il valore si divide in parti uguali; se le scrivi devono fare 100%. Un progetto solo = tutto lì.</p>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {projects.map(p => {
          const on = p.id in scelti
          return (
            <div key={p.id} className="flex items-center gap-2 text-xs text-text-primary">
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                <input type="checkbox" checked={on} disabled={!canEdit || pending} className="accent-gold"
                  onChange={e => setScelti(s => { const n = { ...s }; if (e.target.checked) n[p.id] = ''; else delete n[p.id]; return n })} />
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
              </label>
              {on && ids.length > 1 && <>
                <input type="number" min={0} max={100} step="0.5" inputMode="decimal" value={scelti[p.id]} disabled={!canEdit || pending} placeholder={uguali ? String(Math.round(10000 / ids.length) / 100) : '0'}
                  onChange={e => setScelti(s => ({ ...s, [p.id]: e.target.value }))} aria-label={`Quota di ${p.name}`}
                  className="w-20 rounded-lg border border-border-interactive bg-background px-2 py-1 text-right text-xs tabular-nums" />
                <span className="w-3 text-text-tertiary">%</span>
              </>}
              <span className="w-20 text-right text-2xs tabular-nums text-text-secondary">{on && !miste && !nonTorna ? formatCurrency(Math.round(stream.amount * quota(p.id) * 100) / 100) : ''}</span>
            </div>
          )
        })}
      </div>
      <div className="mt-2 flex items-center gap-3">
        <span className={`text-2xs font-semibold ${miste || nonTorna ? 'text-error' : 'text-text-secondary'}`}>
          {ids.length <= 1 ? 'Un progetto solo' : miste ? 'Scrivi la quota di tutti i progetti, o di nessuno' : nonTorna ? `Le quote fanno ${Math.round(somma * 100) / 100}%: devono fare 100%` : uguali ? 'Parti uguali' : 'Quote che tornano: 100%'}
        </span>
        {canEdit && <button type="button" disabled={pending || !ids.length || miste || nonTorna} onClick={salva} className="ml-auto rounded-lg bg-gold px-3 py-1 text-xs font-bold text-on-gold disabled:opacity-40">Salva</button>}
      </div>
    </fieldset>
  )
}
