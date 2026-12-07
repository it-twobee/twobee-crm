'use client'

/**
 * §516 — il feedback sul PED, un punto per riga: quale post, che titolo, cosa
 * correggere. Chi lavora lo prende in carico, lo risolve o lo rigetta dicendo
 * perché. Il feedback resta anche quando il file viene sostituito.
 */
import { useState } from 'react'
import { Check, Plus, Trash2, Upload, X } from 'lucide-react'
import { chiediModifiche, decidiRigetto, rispondiFeedback } from '@/app/actions/social-ped'
import { NOME_FEEDBACK, nomeMese, problemiPunti, puoConsegnare, type Punto } from '@/lib/social-ped'
import type { DatiSocial, Feedback } from '@/lib/social-ped-types'
import { Chip, Pannello, Titolo, Vuoto, bottone, campo, collegamento, nomeDi, primario, quando, useAzione } from './parti'
import type { Navigazione } from './SocialApp'

const TONO = { aperto: 'rosso', in_carico: 'blu', risolto: 'verde', rigettato: 'attesa', chiuso: 'neutro' } as const

export function CartaFeedback({ dati, f, sotto, children }: { dati: DatiSocial; f: Feedback; sotto?: string; children?: React.ReactNode }) {
  const [rigetto, setRigetto] = useState(false)
  const [motivo, setMotivo] = useState('')
  const { esegui, inCorso } = useAzione()
  const ped = dati.ped.find(p => p.id === f.ped_id)
  const smm = dati.clienti.find(c => c.id === ped?.client_id)?.smm
  const risponde = puoConsegnare(dati.capacita, dati.io.id, smm)
  const rispondi = (stato: Feedback['status'], testo = '', ok = 'Risposta salvata') => esegui(() => rispondiFeedback(f.id, stato, testo), ok, () => { setRigetto(false); setMotivo('') })
  return (
    <article className="space-y-2 rounded-2xl border border-border bg-surface p-3">
      <div className="flex flex-wrap items-center gap-2">
        {f.post_number && <span className="rounded-lg bg-gold px-2 py-0.5 text-2xs font-bold text-on-gold">Post {f.post_number}</span>}
        {f.post_title && <span className="min-w-0 break-words text-sm font-bold">{f.post_title}</span>}
        <span className="ml-auto"><Chip tono={TONO[f.status]}>{NOME_FEEDBACK[f.status]}</Chip></span>
      </div>
      <p className="whitespace-pre-line break-words text-sm">{f.body}</p>
      <p className="text-2xs text-text-tertiary">{sotto ? `${sotto} · ` : ''}v{f.version} · {nomeDi(dati, f.created_by)} · {quando(f.created_at)}</p>
      {f.reply && <p className="whitespace-pre-line break-words rounded-xl bg-surface-active px-3 py-2 text-sm"><strong>{nomeDi(dati, f.replied_by)}:</strong> {f.reply}</p>}
      {risponde && (f.status === 'aperto' || f.status === 'in_carico') && !rigetto && (
        <div className="flex flex-wrap gap-2">
          {f.status === 'aperto' && <button type="button" disabled={inCorso} onClick={() => rispondi('in_carico', '', 'Preso in carico')} className={bottone}>Prendo in carico</button>}
          <button type="button" disabled={inCorso} onClick={() => rispondi('risolto', '', 'Segnato come risolto')} className={primario}><Check className="h-4 w-4" aria-hidden />Fatto</button>
          <button type="button" onClick={() => setRigetto(true)} className={bottone}><X className="h-4 w-4" aria-hidden />Rigetto</button>
        </div>
      )}
      {rigetto && (
        <form onSubmit={e => { e.preventDefault(); rispondi('rigettato', motivo, 'Feedback rigettato') }} className="space-y-2">
          <label className="block space-y-1 text-sm font-semibold">Perché lo rigetti (obbligatorio)
            <textarea required minLength={3} maxLength={2000} rows={2} value={motivo} onChange={e => setMotivo(e.target.value)} autoFocus className={campo} />
          </label>
          <div className="flex gap-2">
            <button type="submit" disabled={inCorso || motivo.trim().length < 3} className={primario}>Conferma rigetto</button>
            <button type="button" onClick={() => setRigetto(false)} className={bottone}>Annulla</button>
          </div>
        </form>
      )}
      {dati.capacita.gestione && !dati.capacita.sola_lettura && f.status === 'rigettato' && (
        <div className="space-y-1.5 rounded-xl border border-warning/40 bg-warning-dim p-2.5">
          <p className="text-2xs font-semibold text-text-primary">Il rigetto non chiude la richiesta: decidi tu.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={inCorso} onClick={() => esegui(() => decidiRigetto(f.id, true), 'Rigetto accettato: richiesta chiusa')} className={bottone}>Accetto il motivo</button>
            <button type="button" disabled={inCorso} onClick={() => esegui(() => decidiRigetto(f.id, false), 'Richiesta riaperta')} className={primario}>Riapri la richiesta</button>
          </div>
        </div>
      )}
      {dati.capacita.gestione && !dati.capacita.sola_lettura && (f.status === 'risolto' || f.status === 'chiuso') && (
        <button type="button" disabled={inCorso} onClick={() => rispondi('aperto', '', 'Riaperto')} className={collegamento}>Riapri</button>
      )}
      {children}
    </article>
  )
}

const VUOTO: Punto = { numero: '', titolo: '', testo: '' }
export function RichiestaModifiche({ pedId, versione }: { pedId: string; versione: number }) {
  const [punti, setPunti] = useState<Punto[]>([VUOTO])
  const { esegui, inCorso } = useAzione()
  const cambia = (i: number, k: keyof Punto, v: string) => setPunti(p => p.map((x, j) => j === i ? { ...x, [k]: v } : x))
  const problema = problemiPunti(punti)
  return (
    <form onSubmit={e => { e.preventDefault(); esegui(() => chiediModifiche(pedId, versione, punti), 'Richiesta inviata', () => setPunti([VUOTO])) }} className="space-y-3 border-t border-border pt-4">
      <h3 className="font-heading text-base font-bold">Richiedi modifiche sulla versione {versione}</h3>
      {punti.map((p, i) => (
        <fieldset key={i} className="space-y-2 rounded-2xl border border-border bg-surface p-3">
          <legend className="sr-only">Punto {i + 1}</legend>
          <div className="flex gap-2">
            <input value={p.numero} maxLength={40} onChange={e => cambia(i, 'numero', e.target.value)} placeholder="Post n." aria-label={`Numero del post, punto ${i + 1}`} className={`${campo} !w-24`} />
            <input value={p.titolo} maxLength={200} onChange={e => cambia(i, 'titolo', e.target.value)} placeholder="Titolo del post" aria-label={`Titolo del post, punto ${i + 1}`} className={campo} />
            {punti.length > 1 && <button type="button" onClick={() => setPunti(x => x.filter((_, j) => j !== i))} aria-label={`Togli il punto ${i + 1}`} className="shrink-0 p-2 text-text-tertiary hover:text-error"><Trash2 className="h-4 w-4" /></button>}
          </div>
          <textarea rows={2} maxLength={2000} value={p.testo} onChange={e => cambia(i, 'testo', e.target.value)} placeholder="Cosa correggere, e come migliorarlo" aria-label={`Indicazione, punto ${i + 1}`} className={campo} />
        </fieldset>
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setPunti(p => [...p, VUOTO])} disabled={punti.length >= 50} className={bottone}><Plus className="h-4 w-4" aria-hidden />Altro post</button>
        <button type="submit" disabled={inCorso || !!problema} className={primario}>Richiedi modifiche</button>
      </div>
    </form>
  )
}

export function VistaFeedback({ dati, nav }: { dati: DatiSocial; nav: Navigazione }) {
  const [filtro, setFiltro] = useState<'aperti' | 'chiusi' | 'tutti'>('aperti')
  if (!dati.flusso) return <Pannello><Vuoto>Il feedback a punti è da attivare: manca la migration sul database.</Vuoto></Pannello>
  // un rigetto resta aperto: aspetta la decisione di chi ha chiesto la modifica
  const aperto = (f: Feedback) => f.status === 'aperto' || f.status === 'in_carico' || f.status === 'rigettato'
  const tutti = [...dati.flusso.feedback].reverse()
  const righe = tutti.filter(f => filtro === 'tutti' || aperto(f) === (filtro === 'aperti'))
  return (
    <div className="space-y-4">
      <Titolo occhiello="Feedback sui piani editoriali" titolo="Le correzioni da fare" spiega="Ogni riga è un post da migliorare. Prendi in carico, correggi il file e caricalo di nuovo." />
      <div role="group" aria-label="Filtra" className="flex flex-wrap gap-1.5">
        {([['aperti', 'Aperti'], ['chiusi', 'Chiusi'], ['tutti', 'Tutti']] as const).map(([k, n]) => (
          <button key={k} type="button" aria-pressed={filtro === k} onClick={() => setFiltro(k)}
            className={`rounded-xl border px-3 py-1.5 text-sm font-semibold ${filtro === k ? 'border-gold bg-gold-dim text-gold-text' : 'border-border text-text-secondary hover:bg-surface-hover'}`}>
            {n} {tutti.filter(f => k === 'tutti' || aperto(f) === (k === 'aperti')).length}
          </button>
        ))}
      </div>
      {!righe.length && <Pannello><Vuoto>Nessun feedback qui.</Vuoto></Pannello>}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {righe.map(f => {
          const ped = dati.ped.find(p => p.id === f.ped_id)
          const c = dati.clienti.find(x => x.id === ped?.client_id)
          if (!ped || !c) return null
          return (
            <CartaFeedback key={f.id} dati={dati} f={f} sotto={`${c.nome} · ${nomeMese(ped.period)}`}>
              <div className="flex flex-wrap gap-2 border-t border-border pt-2">
                <button type="button" onClick={() => nav.apri(c.id, ped.period)} className={bottone}>Apri il PED</button>
                {aperto(f) && puoConsegnare(dati.capacita, dati.io.id, c.smm) && <button type="button" onClick={() => nav.apri(c.id, ped.period, true)} className={bottone}><Upload className="h-4 w-4" aria-hidden />Carica la versione corretta</button>}
              </div>
            </CartaFeedback>
          )
        })}
      </div>
    </div>
  )
}
