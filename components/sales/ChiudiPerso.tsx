'use client'

/**
 * §567 — «Cliente perso»: il motivo si sceglie da un elenco o si scrive a mano, poi il lead passa alla fase
 * di chiusura. Una schermata a scorrimento dal basso, pensata per il telefono. Il testo scritto a mano non
 * aggiunge un motivo all'elenco: finisce nel diario (vedi `app/actions/sales-perso.ts`).
 */
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { Loader2, UserX, X } from 'lucide-react'
import { toast } from 'sonner'
import { chiudiComePerso } from '@/app/actions/sales-perso'
import { useFasi } from './FasiContext'

export function ChiudiPerso({ dealId, azienda, onFatto, onChiudi }: { dealId: string; azienda: string; onFatto: () => void; onChiudi: () => void }) {
  const { MOTIVI } = useFasi()
  const router = useRouter()
  const [motivo, setMotivo] = useState<string | null>(null)
  const [aMano, setAMano] = useState(false)
  const [testo, setTesto] = useState('')
  const [lavoro, setLavoro] = useState(false)
  const [montato, setMontato] = useState(false)
  useEffect(() => { setMontato(true); document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = '' } }, [])

  const elenco = MOTIVI.filter(m => m.chiave !== 'altro')
  const pronto = aMano ? testo.trim().length > 0 : !!motivo

  const conferma = async () => {
    setLavoro(true)
    try {
      await chiudiComePerso(dealId, aMano ? { testo } : { motivo, testo })
      toast.success('Lead segnato come perso')
      onFatto(); onChiudi(); router.refresh()
    } catch (e) { toast.error((e as Error).message) } finally { setLavoro(false) }
  }

  if (!montato) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-scrim sm:items-center" role="dialog" aria-modal="true" aria-label="Segna come perso"
      onClick={e => { if (e.target === e.currentTarget) onChiudi() }}>
      <div className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-border bg-background sm:max-w-md sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-border p-4">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-text-primary font-heading">Perché è andato perso?</h2>
            <p className="truncate text-xs text-text-secondary">{azienda}</p>
          </div>
          <button type="button" onClick={onChiudi} aria-label="Chiudi" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-text-secondary hover:bg-surface-hover"><X className="h-5 w-5" aria-hidden /></button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          <ul className="grid gap-2" role="radiogroup" aria-label="Motivo">
            {elenco.map(m => {
              const on = !aMano && motivo === m.chiave
              return (
                <li key={m.chiave}>
                  <button type="button" role="radio" aria-checked={on} onClick={() => { setAMano(false); setMotivo(m.chiave) }}
                    className={`min-h-12 w-full rounded-xl border px-4 text-left text-sm font-semibold ${on ? 'border-gold bg-gold-dim text-gold-text' : 'border-border text-text-primary hover:bg-surface-hover'}`}>{m.etichetta}</button>
                </li>
              )
            })}
            <li>
              <button type="button" role="radio" aria-checked={aMano} onClick={() => { setAMano(true); setMotivo(null) }}
                className={`min-h-12 w-full rounded-xl border px-4 text-left text-sm font-semibold ${aMano ? 'border-gold bg-gold-dim text-gold-text' : 'border-dashed border-border text-text-secondary hover:bg-surface-hover'}`}>Un altro motivo: lo scrivo io</button>
            </li>
          </ul>

          {(aMano || motivo) && (
            <label className="block">
              <span className="mb-1.5 block text-2xs font-semibold uppercase tracking-wider text-text-tertiary">{aMano ? 'Il motivo' : 'Dettagli (facoltativo)'}</span>
              <textarea value={testo} onChange={e => setTesto(e.target.value)} rows={3} maxLength={500} autoFocus={aMano}
                placeholder={aMano ? 'Scrivi perché non si va avanti' : 'Cosa ha detto, cosa è successo'}
                className="w-full rounded-xl border border-border-interactive bg-surface p-3 text-base text-text-primary placeholder:text-text-tertiary sm:text-sm" />
            </label>
          )}
        </div>

        <div className="pb-safe border-t border-border p-4">
          <button type="button" disabled={!pronto || lavoro} onClick={conferma}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-error px-4 text-sm font-bold text-on-error disabled:opacity-50">
            {lavoro ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <UserX className="h-4 w-4" aria-hidden />}Segna come perso
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
