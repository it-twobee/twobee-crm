'use client'

import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { aggiungiCanva, elencoCanva, togliCanva, type LinkCanva } from '@/app/actions/social-canva'

const TIPI: Record<LinkCanva['kind'], string> = { ped: 'PED', template: 'Template', brand_kit: 'Brand kit', altro: 'Altro' }
const campo = 'w-full rounded-lg border border-border-interactive bg-background px-3 py-2 text-sm text-text-primary'

/** §583 — la cartella «Canva» del cliente: solo link tipizzati, nessun file */
export function CanvaCliente({ clientId }: { clientId: string }) {
  const [link, setLink] = useState<LinkCanva[] | null>(null)
  const [errore, setErrore] = useState('')
  const [kind, setKind] = useState<LinkCanva['kind']>('ped')
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [invio, setInvio] = useState(false)
  const carica = useCallback(async () => {
    const r = await elencoCanva(clientId)
    if (r.ok) { setLink(r.link); setErrore('') } else setErrore(r.errore)
  }, [clientId])
  useEffect(() => { void carica() }, [carica])
  const aggiungi = async (e: React.FormEvent) => {
    e.preventDefault(); setInvio(true)
    const r = await aggiungiCanva(clientId, { kind, title, url })
    setInvio(false)
    if (!r.ok) { toast.error(r.errore); return }
    setTitle(''); setUrl(''); void carica()
  }
  const togli = async (id: string) => {
    const r = await togliCanva(id)
    if (!r.ok) toast.error(r.errore); else void carica()
  }
  return (
    <section className="space-y-3 rounded-2xl border border-border bg-surface p-4" aria-label="Cartella Canva">
      <div><h2 className="font-heading text-base font-bold text-text-primary">Canva</h2><p className="text-sm text-text-secondary">Link ai design del cliente: PED, template, brand kit. Qui non si caricano file.</p></div>
      {errore ? <p className="text-sm text-warning">{errore}</p> : (
        <>
          <form onSubmit={aggiungi} className="grid gap-2 sm:grid-cols-[9rem_1fr_1.5fr_auto]">
            <select value={kind} onChange={e => setKind(e.target.value as LinkCanva['kind'])} aria-label="Tipo di link" className={campo}>
              {Object.entries(TIPI).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
            </select>
            <input value={title} onChange={e => setTitle(e.target.value)} maxLength={160} placeholder="Titolo (facoltativo)" aria-label="Titolo" className={campo} />
            <input type="url" required value={url} onChange={e => setUrl(e.target.value)} placeholder="Link Canva (https://…)" aria-label="Link Canva" className={campo} />
            <button type="submit" disabled={invio || !url} className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-gold px-4 text-sm font-bold text-on-gold disabled:opacity-50"><Plus className="h-4 w-4" aria-hidden />Aggiungi</button>
          </form>
          <ul className="space-y-1.5">
            {link?.map(l => (
              <li key={l.id} className="flex items-center gap-3 rounded-xl border border-border bg-background px-3 py-2">
                <span className="rounded-full bg-gold-dim px-2 py-0.5 text-2xs font-semibold text-gold-text">{TIPI[l.kind]}</span>
                <a href={l.url} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 items-center gap-1 text-sm font-semibold text-text-primary hover:text-gold-text"><span className="truncate">{l.title}</span><ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden /></a>
                <button type="button" onClick={() => togli(l.id)} aria-label={`Togli ${l.title}`} className="p-1.5 text-text-tertiary hover:text-error"><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
            {link && !link.length && <li className="py-2 text-center text-sm text-text-tertiary">Nessun link Canva per questo cliente.</li>}
            {!link && <li className="py-2 text-center text-sm text-text-tertiary">Carico…</li>}
          </ul>
        </>
      )}
    </section>
  )
}
