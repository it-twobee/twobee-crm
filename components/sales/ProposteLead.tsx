'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { FileText, Loader2, Paperclip, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { caricaProposta, elencoProposte, eliminaProposta, type Proposta } from '@/app/actions/sales-proposte'

const quando = (iso: string) => new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' })
const peso = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

/** §581 — le proposte economiche del lead: il PDF di quello che è stato mostrato in call */
export function ProposteLead({ dealId }: { dealId: string }) {
  const [elenco, setElenco] = useState<Proposta[] | null>(null)
  const [manca, setManca] = useState(false)
  const [lavoro, setLavoro] = useState(false)
  const [nota, setNota] = useState('')
  const input = useRef<HTMLInputElement | null>(null)

  const leggi = useCallback(() => elencoProposte(dealId)
    .then(r => { setElenco(r.proposte); setManca(!!r.mancaMigration) })
    .catch(e => toast.error((e as Error).message)), [dealId])
  useEffect(() => { setElenco(null); void leggi() }, [leggi])

  const carica = async (file: File | undefined) => {
    if (!file) return
    setLavoro(true)
    const fd = new FormData(); fd.set('file', file); fd.set('nota', nota)
    const r = await caricaProposta(dealId, fd)
    setLavoro(false)
    if (input.current) input.current.value = ''
    if (!r.ok) { toast.error(r.errore); return }
    setNota(''); toast.success('Proposta allegata'); void leggi()
  }

  const togli = async (p: Proposta) => {
    if (!window.confirm(`Eliminare «${p.nome}»?`)) return
    const r = await eliminaProposta(p.id)
    if (!r.ok) { toast.error(r.errore); return }
    void leggi()
  }

  return (
    <section aria-label="Proposte economiche" className="space-y-2 rounded-2xl border border-border bg-surface p-3">
      <p className="flex items-center gap-1.5 text-sm font-bold text-text-primary"><Paperclip className="h-4 w-4" aria-hidden />Proposte economiche</p>
      {manca && <p className="text-xs text-warning">Funzione non ancora attiva sul database (manca la migration delle proposte).</p>}
      {elenco === null ? <Loader2 className="h-4 w-4 animate-spin text-text-tertiary" aria-label="Carico" />
        : !elenco.length ? <p className="text-xs text-text-tertiary">Nessuna proposta allegata. Carica il PDF di quello che è stato mostrato o inviato.</p>
        : <ul className="divide-y divide-border">{elenco.map(p => (
            <li key={p.id} className="flex items-start gap-2 py-2">
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-text-tertiary" aria-hidden />
              <div className="min-w-0 flex-1">
                <a href={`/api/vendite/proposte/${p.id}`} target="_blank" rel="noopener noreferrer" className="block truncate text-sm font-semibold text-gold-text hover:underline">{p.nome}</a>
                <p className="text-2xs text-text-tertiary">{quando(p.caricata)} · {peso(p.dimensione)}{p.autore ? ` · ${p.autore}` : ''}</p>
                {p.nota && <p className="whitespace-pre-line break-words text-xs text-text-secondary">{p.nota}</p>}
              </div>
              <button type="button" onClick={() => void togli(p)} aria-label={`Elimina ${p.nome}`} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-text-tertiary hover:bg-surface-hover hover:text-error"><Trash2 className="h-4 w-4" aria-hidden /></button>
            </li>))}</ul>}
      <input value={nota} onChange={e => setNota(e.target.value)} maxLength={500} aria-label="Nota sulla proposta (facoltativa)" placeholder="Nota (es. 60.000 € CRM completo — mostrata in call)"
        className="w-full rounded-xl border border-border-interactive bg-background px-3 py-2 text-base text-text-primary placeholder:text-text-tertiary sm:text-sm" />
      <input ref={input} type="file" accept="application/pdf,.pdf" className="sr-only" aria-label="Scegli il PDF" onChange={e => void carica(e.target.files?.[0])} />
      <button type="button" disabled={lavoro || manca} onClick={() => input.current?.click()}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-3 text-sm font-bold text-text-primary hover:bg-surface-hover disabled:opacity-40">
        {lavoro ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Paperclip className="h-4 w-4" aria-hidden />}Allega proposta (PDF)
      </button>
    </section>
  )
}
