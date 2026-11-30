'use client'

/* §515 — i link di ispirazione di un brand. Niente anteprime scaricate dal
   server: si mostra il sito, il titolo e la nota, e il link si apre a parte. */
import { useState } from 'react'
import { ExternalLink, Link2, Plus, Trash2 } from 'lucide-react'
import { aggiungiReference, togliReference } from '@/app/actions/social-ciclo'
import { sitoDi } from '@/lib/social-ciclo'
import type { DatiSocial } from '@/lib/social-ped-types'
import { Pannello, bottone, campo, nomeDi, primario, useAzione } from './parti'

export function Reference({ dati, brand }: { dati: DatiSocial; brand: string }) {
  const [url, setUrl] = useState('')
  const [titolo, setTitolo] = useState('')
  const [nota, setNota] = useState('')
  const { esegui, inCorso } = useAzione()
  const righe = dati.ciclo?.reference.filter(r => r.project_id === brand).reverse() ?? []
  const scrive = !dati.capacita.sola_lettura
  return (
    <Pannello titolo={`Reference${righe.length ? ` · ${righe.length}` : ''}`} spiega="Video, profili e post a cui ispirarsi.">
      {!dati.ciclo ? <p className="p-4 text-sm text-warning">Da attivare: manca la migration sul database.</p> : (
        <>
          {scrive && (
            <form className="space-y-2 border-b border-border p-4" onSubmit={e => { e.preventDefault(); esegui(() => aggiungiReference(brand, { url, titolo, nota }), 'Reference aggiunta', () => { setUrl(''); setTitolo(''); setNota('') }) }}>
              <input type="url" required value={url} onChange={e => setUrl(e.target.value)} placeholder="Incolla il link (https://…)" aria-label="Link della reference" className={campo} />
              {url && (
                <>
                  <input maxLength={160} value={titolo} onChange={e => setTitolo(e.target.value)} placeholder="Titolo (facoltativo)" aria-label="Titolo" className={campo} />
                  <input maxLength={1000} value={nota} onChange={e => setNota(e.target.value)} placeholder="Cosa ci piace di questo (facoltativo)" aria-label="Nota" className={campo} />
                  <button type="submit" disabled={inCorso} className={`${primario} w-full`}><Plus className="h-4 w-4" aria-hidden />Aggiungi reference</button>
                </>
              )}
            </form>
          )}
          <ul className="grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-1">
            {righe.map(r => (
              <li key={r.id} className="flex items-start gap-3 rounded-xl border border-border bg-background p-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gold-dim"><Link2 className="h-4 w-4 text-gold-text" aria-hidden /></span>
                <div className="min-w-0 flex-1">
                  <a href={r.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-sm font-bold text-text-primary hover:text-gold-text">
                    <span className="truncate">{r.title}</span><ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  </a>
                  <p className="truncate text-2xs text-text-tertiary">{sitoDi(r.url)} · {nomeDi(dati, r.author_id)}</p>
                  {r.note && <p className="mt-1 whitespace-pre-line break-words text-sm text-text-secondary">{r.note}</p>}
                </div>
                {scrive && (dati.capacita.gestione || r.author_id === dati.io.id) && (
                  <button type="button" disabled={inCorso} onClick={() => esegui(() => togliReference(r.id), 'Reference tolta')} aria-label={`Togli ${r.title}`} className={`${bottone} !min-h-0 !border-0 !p-1.5 text-text-tertiary hover:text-error`}><Trash2 className="h-4 w-4" /></button>
                )}
              </li>
            ))}
            {!righe.length && <li className="py-3 text-center text-sm text-text-tertiary">Nessuna reference ancora.</li>}
          </ul>
        </>
      )}
    </Pannello>
  )
}
