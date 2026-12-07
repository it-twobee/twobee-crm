'use client'

/**
 * §567 — fissare l'audit gratuito guardando quando sono liberi i due che lo tengono.
 *
 * Una schermata sola, pensata per il telefono: i giorni di lavoro in una riga che scorre, sotto le fasce
 * (verdi se liberi tutti e due, spente se manca qualcuno, con il nome di chi manca), la durata e, in fondo,
 * un bottone che dice cosa succede: l'appuntamento va sul Google Calendar di entrambi. Dei loro impegni si
 * vede solo «occupato»: il titolo resta a chi lo ha scritto.
 */

import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { CalendarCheck, Loader2, TriangleAlert, X } from 'lucide-react'
import { toast } from 'sonner'
import { leggiDisponibilitaAudit, fissaAudit } from '@/app/actions/sales-audit'
import { DURATA_AUDIT_STANDARD, DURATE_AUDIT, fasceAudit, giorniAudit, oraFascia, type Ospite } from '@/lib/sales-audit'
import { giornoEOraRoma } from '@/lib/sales-timeline'
import type { Impegno } from '@/lib/sales-agenda'

const NOMI = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab']
const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic']
const nomeGiorno = (g: string) => { const d = new Date(`${g}T12:00:00Z`); return { sett: NOMI[d.getUTCDay()], num: d.getUTCDate(), mese: MESI[d.getUTCMonth()] } }
const dataLunga = (g: string) => { const n = nomeGiorno(g); return `${n.sett} ${n.num} ${n.mese}` }

type Dati = { ospiti: Ospite[]; impegni: Record<string, Impegno[]>; google: Record<string, string> }

export function FissaAudit({ dealId, azienda, onFatto, onChiudi }: {
  dealId: string; azienda: string; onFatto: () => void; onChiudi: () => void
}) {
  const [dati, setDati] = useState<Dati | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const [giorno, setGiorno] = useState<string | null>(null)
  const [durata, setDurata] = useState<number>(DURATA_AUDIT_STANDARD)
  const [scelta, setScelta] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const [lavoro, setLavoro] = useState(false)
  const [richiesta] = useState(() => crypto.randomUUID())
  const [montato, setMontato] = useState(false)

  const oggi = giornoEOraRoma(Date.now()).giorno
  const giorni = useMemo(() => giorniAudit(oggi, 10), [oggi])

  useEffect(() => { setMontato(true); document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = '' } }, [])
  useEffect(() => {
    let vivo = true
    leggiDisponibilitaAudit(giorni[0], giorni[giorni.length - 1])
      .then(d => { if (vivo) { setDati(d); setGiorno(g => g ?? giorni[0]) } })
      .catch(e => { if (vivo) setErrore((e as Error).message) })
    return () => { vivo = false }
  }, [giorni])

  const mappa = useMemo(() => new Map(Object.entries(dati?.impegni ?? {})), [dati])
  const fasceDi = (g: string) => dati ? fasceAudit(g, durata, dati.ospiti, mappa, Date.now()) : []
  const fasce = giorno ? fasceDi(giorno) : []
  const conta = (g: string) => fasceDi(g).filter(f => f.tutti).length
  const senzaGoogle = dati ? dati.ospiti.filter(o => dati.google[o.id] !== 'collegato') : []

  const conferma = async () => {
    if (scelta == null) return
    setLavoro(true)
    try {
      const r = await fissaAudit(dealId, { inizio: new Date(scelta).toISOString(), durata, richiesta, note })
      const mancanti = r.esiti.filter(e => !e.ok)
      if (mancanti.length) toast.warning(`Fissato nel diario, ma non sul calendario di ${mancanti.map(m => m.nome).join(' e ')}: Google non è collegato`)
      else toast.success('Audit fissato sul calendario di entrambi')
      onFatto(); onChiudi()
    } catch (e) { toast.error((e as Error).message) } finally { setLavoro(false) }
  }

  if (!montato) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-scrim" role="dialog" aria-modal="true" aria-label="Fissa audit gratuito"
      onClick={e => { if (e.target === e.currentTarget) onChiudi() }}>
      <div className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-border bg-background sm:max-w-lg sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-border p-4">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-text-primary font-heading">Fissa l’audit gratuito</h2>
            <p className="truncate text-xs text-text-secondary">{azienda} · con {dati ? dati.ospiti.map(o => o.nome).join(' e ') : 'i due soci'}</p>
          </div>
          <button type="button" onClick={onChiudi} aria-label="Chiudi" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-text-secondary hover:bg-surface-hover"><X className="h-5 w-5" aria-hidden /></button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {errore && <p role="alert" className="text-sm text-error">{errore}</p>}
          {!dati && !errore && <p className="flex items-center gap-2 text-sm text-text-tertiary"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Guardo i calendari…</p>}
          {dati && (
            <>
              {senzaGoogle.length > 0 && (
                <p className="flex gap-2 rounded-xl bg-warning-dim p-3 text-xs text-warning">
                  <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  Google Calendar non è collegato per {senzaGoogle.map(o => o.nome).join(' e ')}: le sue fasce risultano libere ma non sono verificate, e l’evento non arriverà sul suo calendario.
                </p>
              )}

              <div>
                <p className="mb-2 text-2xs font-semibold uppercase tracking-wider text-text-tertiary">Giorno</p>
                <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-none">
                  {giorni.map(g => {
                    const n = nomeGiorno(g), liberi = conta(g), on = g === giorno
                    return (
                      <button key={g} type="button" onClick={() => { setGiorno(g); setScelta(null) }} aria-pressed={on}
                        className={`flex min-h-16 w-16 shrink-0 flex-col items-center justify-center rounded-xl border px-1 ${on ? 'border-gold bg-gold-dim text-gold-text' : 'border-border text-text-secondary hover:bg-surface-hover'}`}>
                        <span className="text-2xs uppercase">{n.sett}</span>
                        <span className="text-base font-bold tabular">{n.num}</span>
                        <span className={`text-2xs ${liberi ? 'text-success' : 'text-text-tertiary'}`}>{liberi ? `${liberi} liberi` : 'pieno'}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <p className="mb-2 text-2xs font-semibold uppercase tracking-wider text-text-tertiary">Durata</p>
                <div className="grid grid-cols-3 gap-2">
                  {DURATE_AUDIT.map(d => (
                    <button key={d} type="button" aria-pressed={d === durata} onClick={() => { setDurata(d); setScelta(null) }}
                      className={`min-h-11 rounded-xl border text-sm font-semibold ${d === durata ? 'border-gold bg-gold-dim text-gold-text' : 'border-border text-text-secondary hover:bg-surface-hover'}`}>{d} min</button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-2 text-2xs font-semibold uppercase tracking-wider text-text-tertiary">Orario{giorno ? ` · ${dataLunga(giorno)}` : ''}</p>
                {fasce.length === 0 ? <p className="text-sm text-text-secondary">Niente di disponibile in questo giorno: scegline un altro.</p> : (
                  <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {fasce.map(f => {
                      const on = scelta === f.inizio
                      return (
                        <li key={f.inizio}>
                          <button type="button" disabled={!f.tutti} onClick={() => setScelta(f.inizio)} aria-pressed={on}
                            aria-label={`${oraFascia(f.inizio)}${f.tutti ? '' : `, occupato: ${f.occupati.map(o => o.nome).join(' e ')}`}`}
                            className={`flex min-h-12 w-full flex-col items-center justify-center rounded-xl border px-1 text-sm font-semibold tabular ${on ? 'border-gold bg-gold text-on-gold' : f.tutti ? 'border-border-strong bg-success-dim text-success hover:bg-surface-hover' : 'border-border text-text-tertiary opacity-60'}`}>
                            {oraFascia(f.inizio)}
                            {!f.tutti && <span className="text-2xs font-normal">{f.occupati.map(o => o.nome).join(' + ')} occ.</span>}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>

              <label className="block">
                <span className="mb-2 block text-2xs font-semibold uppercase tracking-wider text-text-tertiary">Note per i soci (facoltative)</span>
                <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} maxLength={500} placeholder="Cosa è emerso dalla chiamata, esigenza, settore…"
                  className="w-full rounded-xl border border-border-interactive bg-surface p-3 text-base text-text-primary placeholder:text-text-tertiary sm:text-sm" />
              </label>
            </>
          )}
        </div>

        <div className="pb-safe border-t border-border p-4">
          <button type="button" disabled={scelta == null || lavoro} onClick={conferma}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-gold px-4 text-sm font-bold text-on-gold disabled:opacity-50">
            {lavoro ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CalendarCheck className="h-4 w-4" aria-hidden />}
            {scelta == null ? 'Scegli un orario' : `Fissa ${giorno ? dataLunga(giorno) : ''} alle ${oraFascia(scelta)}`}
          </button>
          {scelta != null && <p className="mt-2 text-center text-2xs text-text-tertiary">Finisce sul Google Calendar di {dati?.ospiti.map(o => o.nome).join(' e ')}.</p>}
        </div>
      </div>
    </div>,
    document.body,
  )
}
