'use client'

import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { FileText, X } from 'lucide-react'
import { toast } from 'sonner'
import type { Esito } from '@/app/actions/social-ped'
import { PED_ETICHETTA, PED_TONO, giornoBreve, type PedStato } from '@/lib/social-ped'
import type { ClienteSocial, DatiSocial, Ped } from '@/lib/social-ped-types'

/* §508 — i pezzi comuni delle viste di Social. Solo token del tema. */
export const bottone = 'inline-flex min-h-10 whitespace-nowrap items-center justify-center gap-2 rounded-xl border border-border-interactive px-3 py-2 text-sm font-semibold text-text-primary hover:bg-surface-hover disabled:opacity-40'
export const primario = 'inline-flex min-h-10 whitespace-nowrap items-center justify-center gap-2 rounded-xl bg-gold px-4 py-2 text-sm font-bold text-on-gold disabled:opacity-40'
export const collegamento = 'text-sm font-semibold text-gold-text underline underline-offset-2'
/* 16px sul telefono: sotto, iOS ingrandisce la pagina al fuoco */
export const campo = 'w-full rounded-xl border border-border-interactive bg-background px-3 py-2 text-base text-text-primary sm:text-sm'

const TONI = { attesa: 'bg-warning-dim text-warning', rosso: 'bg-error-dim text-error', blu: 'bg-info-dim text-info', verde: 'bg-success-dim text-success', neutro: 'bg-surface-active text-text-secondary' }
export function Chip({ children, tono = 'neutro' }: { children: React.ReactNode; tono?: keyof typeof TONI }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-2xs font-semibold ${TONI[tono]}`}>{children}</span>
}
export const ChipStato = ({ stato }: { stato: PedStato }) => <Chip tono={PED_TONO[stato]}>{PED_ETICHETTA[stato]}</Chip>
export const IconaDoc = () => (
  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gold-dim"><FileText className="h-5 w-5 text-gold-text" aria-hidden /></span>
)

export function Titolo({ occhiello, titolo, spiega, azione }: { occhiello: string; titolo: string; spiega: string; azione?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <p className="text-2xs font-bold uppercase tracking-wider text-gold-text">{occhiello}</p>
        <h2 className="font-heading text-2xl font-bold text-text-primary">{titolo}</h2>
        <p className="text-sm text-text-secondary">{spiega}</p>
      </div>
      {azione}
    </div>
  )
}
export function Pannello({ titolo, spiega, destra, children }: { titolo?: string; spiega?: string; destra?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-surface">
      {titolo && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <h3 className="font-heading text-base font-bold text-text-primary">{titolo}</h3>
            {spiega && <p className="text-2xs text-text-tertiary">{spiega}</p>}
          </div>
          {destra}
        </div>
      )}
      {children}
    </section>
  )
}
export const Vuoto = ({ children }: { children: React.ReactNode }) => <p className="px-4 py-8 text-center text-sm text-text-secondary">{children}</p>

/** la riga di un PED: quella salvata, o il segnaposto del mese senza consegna */
export type RigaPed = { chiave: string; cliente: ClienteSocial; periodo: string; ped: Ped | null; stato: PedStato; versione: number; scadenza: string | null }
export function rigaDi(dati: DatiSocial, cliente: ClienteSocial, periodo: string): RigaPed {
  const ped = dati.ped.find(p => p.client_id === cliente.id && p.period === periodo) ?? null
  return { chiave: `${cliente.id}:${periodo}`, cliente, periodo, ped, stato: ped?.status ?? 'brainstorming', versione: ped?.current_version ?? 0, scadenza: ped?.due_date ?? null }
}
export const nomeDi = (dati: DatiSocial, id: string | null | undefined) => id ? dati.nomi[id] ?? 'Ex collega' : 'Non assegnato'
export const quando = (iso: string) => new Date(iso).toLocaleString('it-IT', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' })

export function Scadenza({ r, oggi }: { r: RigaPed; oggi: string }) {
  const tardi = !!r.scadenza && r.scadenza < oggi && ['da_caricare', 'bozza', 'modifiche'].includes(r.stato)
  return <span className={tardi ? 'font-semibold text-error' : 'text-text-secondary'}>{giornoBreve(r.scadenza)}{tardi ? ' · in ritardo' : ''}</span>
}

/** un'azione del server: il motivo del rifiuto si dice, e la pagina si rilegge anche allora */
export function useAzione() {
  const router = useRouter()
  const [inCorso, start] = useTransition()
  const esegui = useCallback((fn: () => Promise<Esito>, ok: string, poi?: () => void) => start(async () => {
    try {
      const r = await fn()
      if (r.ok) { toast.success(ok); poi?.() } else toast.error(r.errore)
    } catch { toast.error('Collegamento non riuscito: riprova.') }
    router.refresh()
  }), [router])
  return { esegui, inCorso }
}

/**
 * Scheda laterale sul desktop, a tutto schermo sul telefono. `<dialog>` nativo:
 * tiene il fuoco dentro, si chiude con Esc e ridà il fuoco a chi l'ha aperta.
 */
export function Foglio({ titolo, occhiello, onChiudi, children }: { titolo: string; occhiello: string; onChiudi: () => void; children: React.ReactNode }) {
  const rif = useRef<HTMLDialogElement>(null)
  const [pronto, setPronto] = useState(false)
  useEffect(() => { const d = rif.current; if (d && !d.open) d.showModal(); setPronto(true); return () => d?.close() }, [])
  return (
    <dialog ref={rif} aria-label={titolo} onCancel={e => { e.preventDefault(); onChiudi() }}
      onClick={e => { if (e.target === rif.current) onChiudi() }}
      className="m-0 ml-auto h-[100dvh] max-h-none w-full max-w-none border-l border-border bg-background p-0 text-text-primary backdrop:bg-scrim sm:w-[34rem]">
      <div className="flex h-full flex-col">
        <header className="flex shrink-0 items-start gap-3 border-b border-border bg-surface px-4 py-3 pt-safe">
          <div className="min-w-0 flex-1">
            <p className="text-2xs font-bold uppercase tracking-wider text-gold-text">{occhiello}</p>
            <h2 className="truncate font-heading text-xl font-bold">{titolo}</h2>
          </div>
          <button type="button" onClick={onChiudi} aria-label="Chiudi" className="-mr-1 rounded-lg p-2 text-text-secondary hover:bg-surface-hover"><X className="h-5 w-5" /></button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{pronto && children}</div>
      </div>
    </dialog>
  )
}
