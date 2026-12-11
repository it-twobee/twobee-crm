'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import { CalendarClock, Download, ExternalLink, Eye, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { chiudiBrainstorming, decidiPed, fissaScadenza } from '@/app/actions/social-ped'
import { CartaFeedback, RichiestaModifiche } from './FeedbackPed'
import { NOTE_MAX, azioniDisponibili, nomeMese, puoConsegnare, rifiutaPdf, giornoBreve } from '@/lib/social-ped'
import type { DatiSocial, Versione } from '@/lib/social-ped-types'
import { Chip, ChipStato, Foglio, IconaDoc, Scadenza, bottone, campo, nomeDi, primario, quando, rigaDi, useAzione } from './parti'

const PdfViewer = dynamic(() => import('@/components/shared/PdfViewer').then(m => m.PdfViewer), { ssr: false })

const EVENTO: Record<string, string> = {
  bozza: 'ha salvato la bozza', consegna: 'ha consegnato in verifica', invio: 'ha inviato in verifica', modifiche: 'ha chiesto modifiche',
  brainstorming: 'ha chiuso il brainstorming', risposta: 'ha risposto a un feedback', approvazione: 'ha approvato per TwoBee', invio_cliente: 'ha registrato l’invio al cliente', approvazione_cliente: 'ha registrato l’approvazione del cliente', pubblicazione: 'ha segnato il PED come pubblicato', scadenza: 'ha fissato la scadenza',
}

function Documento({ v, dati }: { v: Versione; dati: DatiSocial }) {
  const [anteprima, setAnteprima] = useState(false)
  const tolto = v.kind === 'pdf' && !!v.removed_at
  const peso = v.size ? (v.size < 1048576 ? `${Math.round(v.size / 1024)} KB` : `${(v.size / 1048576).toFixed(1)} MB`) : null
  const href = `/api/social/ped/${v.id}`
  return (
    <div className="space-y-2 rounded-2xl border border-border bg-surface p-3">
      <div className="flex flex-wrap items-center gap-3">
        <IconaDoc />
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-semibold">{v.kind === 'pdf' ? v.file_name : 'Progetto Canva del PED'}</p>
          <p className="text-2xs text-text-tertiary">Versione {v.number}{peso ? ` · ${peso}` : ''} · {nomeDi(dati, v.author_id)} · {quando(v.created_at)}</p>
        </div>
        {tolto ? <Chip>File sostituito e rimosso</Chip> : v.kind === 'canva'
          ? <a href={v.canva_url!} target="_blank" rel="noopener noreferrer" className={bottone}><ExternalLink className="h-4 w-4" aria-hidden />Apri Canva</a>
          : <>
              <button type="button" onClick={() => setAnteprima(a => !a)} aria-expanded={anteprima} className={bottone}><Eye className="h-4 w-4" aria-hidden />{anteprima ? 'Nascondi' : 'Mostra PDF'}</button>
              <a href={`${href}?scarica`} className={bottone} aria-label={`Scarica ${v.file_name}`}><Download className="h-4 w-4" aria-hidden />Scarica</a>
            </>}
      </div>
      {v.notes && <p className="whitespace-pre-line break-words text-sm text-text-secondary">{v.notes}</p>}
      {anteprima && !tolto && <div className="overflow-x-auto"><PdfViewer href={href} name={v.file_name ?? 'PED.pdf'} /></div>}
    </div>
  )
}

function Caricamento({ dati, clienteId, periodo, onFatto, onAnnulla }: {
  dati: DatiSocial; clienteId: string; periodo: string; onFatto: (cliente: string, periodo: string) => void; onAnnulla?: () => void
}) {
  const router = useRouter()
  const [cid, setCid] = useState(clienteId)
  const [mese, setMese] = useState(periodo)
  const cliente = dati.clienti.find(c => c.id === cid)!
  const riga = rigaDi(dati, cliente, mese)
  const [scadenza, setScadenza] = useState<string | null>(null)
  const [tipo, setTipo] = useState<'pdf' | 'canva'>('pdf')
  const [errore, setErrore] = useState('')
  const [lavoro, setLavoro] = useState(false)
  /* la stessa chiave finché l'invio non riesce: un doppio clic o un nuovo
     tentativo dopo una rete caduta non fanno due versioni */
  const invio = useRef(crypto.randomUUID())
  const consegnabili = dati.clienti.filter(c => puoConsegnare(dati.capacita, dati.io.id, c.smm))

  const salva = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const modo = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') ?? 'invia'
    const form = new FormData(e.currentTarget)
    const file = form.get('pdf')
    if (tipo === 'pdf') {
      const motivo = file instanceof File && file.name ? rifiutaPdf({ name: file.name, size: file.size }) : 'Seleziona il PDF del PED.'
      if (motivo) { setErrore(motivo); return }
    }
    for (const [k, v] of Object.entries({ clientId: cid, periodo: mese, versione: String(riga.versione), invio: invio.current, tipo, modo })) form.set(k, v)
    setErrore(''); setLavoro(true)
    try {
      const r = await fetch('/api/social/ped', { method: 'POST', body: form })
      const risposta = await r.json().catch(() => ({}))
      if (!r.ok) { setErrore(risposta.error || 'Il PED non è stato salvato. Riprova.'); if (r.status === 409) router.refresh(); return }
      invio.current = crypto.randomUUID()
      toast.success(modo === 'invia' ? 'PED consegnato in verifica' : 'Bozza salvata')
      router.refresh()
      onFatto(cid, mese)
    } catch { setErrore('Collegamento interrotto: controlla le versioni e riprova.') } finally { setLavoro(false) }
  }

  return (
    <form onSubmit={salva} className="space-y-4">
      <label className="block space-y-1 text-sm font-semibold">Cliente
        <select value={cid} onChange={e => { setCid(e.target.value); setScadenza(null) }} disabled={!!onAnnulla} className={campo}>
          {consegnabili.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
      </label>
      <p className="text-2xs text-text-tertiary">Brand compresi: {cliente.brand.map(b => b.nome).join(' · ') || 'nessun progetto social collegato'}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-sm font-semibold">Mese del PED
          <input type="month" required value={mese} readOnly={!!onAnnulla} onChange={e => { if (e.target.value) { setMese(e.target.value); setScadenza(null) } }} className={campo} />
        </label>
        <label className="block space-y-1 text-sm font-semibold">Scadenza consegna
          <input type="date" name="scadenza" required value={scadenza ?? riga.scadenza ?? ''} onChange={e => setScadenza(e.target.value)} className={campo} />
        </label>
      </div>
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="sr-only">Formato del PED</legend>
        {(['pdf', 'canva'] as const).map(t => (
          <label key={t} className={`flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold ${tipo === t ? 'border-gold bg-gold-dim text-gold-text' : 'border-border-interactive text-text-secondary'}`}>
            <input type="radio" name="formato" checked={tipo === t} onChange={() => { setTipo(t); setErrore('') }} className="accent-gold" />{t === 'pdf' ? 'File PDF' : 'Link Canva'}
          </label>
        ))}
      </fieldset>
      {tipo === 'pdf' ? (
        <label className="block space-y-1 rounded-2xl border border-dashed border-border-strong p-4 text-sm font-semibold">Il PDF del PED, massimo 25 MB
          <input type="file" name="pdf" accept="application/pdf,.pdf" className="block w-full text-sm text-text-secondary" />
        </label>
      ) : (
        <label className="block space-y-1 text-sm font-semibold">Link del progetto Canva
          <input type="url" name="canva" required placeholder="https://www.canva.com/design/…" className={campo} />
          <span className="block text-2xs font-normal text-text-tertiary">Condividi il progetto con chi lo revisiona. Se lo modifichi, registra qui una nuova versione: il link non si congela da solo.</span>
        </label>
      )}
      <label className="block space-y-1 text-sm font-semibold">Note per la revisione
        <textarea name="note" rows={4} maxLength={NOTE_MAX} placeholder="Priorità del mese, punti da verificare, cosa è cambiato…" className={campo} />
      </label>
      {riga.versione > 0 && <p className="text-2xs text-warning">Una nuova consegna annulla le approvazioni della versione {riga.versione} ed elimina il file precedente. Feedback e storico restano.</p>}
      {errore && <p role="alert" className="rounded-xl bg-error-dim px-3 py-2 text-sm text-error">{errore}</p>}
      <div className="sticky bottom-0 -mx-4 flex flex-wrap gap-2 border-t border-border bg-background px-4 py-3 pb-safe">
        <button type="submit" value="invia" disabled={lavoro} className={primario}>{lavoro && <Loader2 className="h-4 w-4 animate-spin" />}Invia in verifica</button>
        <button type="submit" value="bozza" disabled={lavoro} className={bottone}>Salva bozza</button>
        {onAnnulla && <button type="button" onClick={onAnnulla} disabled={lavoro} className={bottone}>Annulla</button>}
      </div>
    </form>
  )
}

export function PedScheda({ dati, base, clienteId, periodo, carica, onChiudi, onApri }: {
  dati: DatiSocial; base: string; clienteId: string; periodo: string; carica: boolean; onChiudi: () => void; onApri: (cliente: string, periodo: string, carica?: boolean) => void
}) {
  const cliente = dati.clienti.find(c => c.id === clienteId)
  const { esegui, inCorso } = useAzione()
  const [riferimento, setRiferimento] = useState('')
  const [scadenza, setScadenza] = useState('')
  if (!cliente) return null
  const r = rigaDi(dati, cliente, periodo)
  const consegna = puoConsegnare(dati.capacita, dati.io.id, cliente.smm)
  const azioni = azioniDisponibili(r.stato, dati.capacita, cliente.smm === dati.io.id)
  const versioni = [...(r.ped?.versioni ?? [])].reverse()
  const corrente = versioni[0]
  const eventi = [...(r.ped?.eventi ?? [])].reverse()
  const punti = (dati.flusso?.feedback ?? []).filter(f => f.ped_id === r.ped?.id).reverse()
  // le richieste scritte prima dei punti restano leggibili
  const feedback = eventi.filter(e => e.kind === 'modifiche' && !punti.some(p => p.version === e.version))
  const decidi = (a: Parameters<typeof decidiPed>[1], ok: string, testo?: string, poi?: () => void) =>
    esegui(() => decidiPed(r.ped!.id, a, r.versione, testo), ok, poi)

  if (carica && consegna) {
    return (
      <Foglio occhiello="Consegna del piano editoriale" titolo={r.versione ? 'Carica una nuova versione' : 'Carica il PED del mese'} onChiudi={onChiudi}>
        <Caricamento dati={dati} clienteId={cliente.id} periodo={periodo} onFatto={(c, p) => onApri(c, p)}
          onAnnulla={r.versione ? () => onApri(cliente.id, periodo) : undefined} />
      </Foglio>
    )
  }
  return (
    <Foglio occhiello={`PED · ${nomeMese(periodo)}${r.versione ? ` · versione ${r.versione}` : ''}`} titolo={cliente.nome} onChiudi={onChiudi}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2"><ChipStato stato={r.stato} /><Chip>SMM: {nomeDi(dati, cliente.smm)}</Chip><span className="text-2xs">Consegna <Scadenza r={r} oggi={dati.oggi} /></span></div>
        <p className="text-2xs text-text-tertiary">Brand inclusi: {(corrente?.brands.length ? corrente.brands : cliente.brand.map(b => b.nome)).join(' · ') || 'nessun progetto social collegato'}</p>
        {r.stato === 'brainstorming' && (
          azioni.includes('brainstorming') ? (
            <form onSubmit={e => { e.preventDefault(); esegui(() => chiudiBrainstorming(cliente.id, periodo, scadenza || r.scadenza || ''), 'Brainstorming chiuso: ora è da consegnare', () => setScadenza('')) }}
              className="space-y-2 rounded-2xl border-2 border-gold bg-gold-dim p-3">
              <p className="text-sm font-semibold">Fatto il brainstorming interno? Indica entro quando va consegnato il PED.</p>
              <div className="flex flex-wrap items-end gap-2">
                <label className="space-y-1 text-sm font-semibold">Scadenza consegna (obbligatoria)
                  <input type="date" required value={scadenza || r.scadenza || ''} onChange={e => setScadenza(e.target.value)} className={campo} />
                </label>
                <button type="submit" disabled={inCorso || !(scadenza || r.scadenza)} className={primario}>Brainstorming fatto</button>
              </div>
            </form>
          ) : <p className="rounded-2xl bg-surface-active px-3 py-2 text-sm text-text-secondary">In attesa del brainstorming interno: lo chiude un admin o un manager.</p>
        )}
        {r.stato === 'modifiche' && consegna && (
          <button type="button" onClick={() => onApri(cliente.id, periodo, true)} className={`${primario} w-full`}>Carica la versione corretta</button>
        )}
        {corrente ? <Documento key={corrente.id} v={corrente} dati={dati} />
          : <p className="rounded-2xl border border-dashed border-border-strong px-4 py-6 text-center text-sm text-text-secondary">Il PED di questo mese non è ancora stato caricato.</p>}
        <div className="flex flex-wrap gap-2">
          {consegna && r.stato !== 'modifiche' && <button type="button" onClick={() => onApri(cliente.id, periodo, true)} className={r.versione ? bottone : primario}>{r.versione ? 'Carica nuova versione' : 'Carica PDF o link Canva'}</button>}
          {azioni.includes('invia') && <button type="button" disabled={inCorso} onClick={() => decidi('invia', 'Inviato in verifica')} className={primario}>Invia in verifica</button>}
          {azioni.includes('approva') && <button type="button" disabled={inCorso} onClick={() => decidi('approva', 'PED approvato')} className={primario}>Approva PED</button>}
          {azioni.includes('pubblica') && <button type="button" disabled={inCorso} onClick={() => decidi('pubblica', 'PED pubblicato')} className={primario}>Segna come pubblicato</button>}
          {azioni.includes('invio_cliente') && <button type="button" disabled={inCorso} onClick={() => decidi('invio_cliente', 'Invio registrato')} className={primario}>Registra invio al cliente</button>}
        </div>
        {['approvato', 'cliente', 'approvato_cliente'].includes(r.stato) && (
          /* §583 — approvato il piano si fissa lo shooting: è un evento (si invitano il cliente e chi gira), non una task.
             Il modulo si apre compilato; data e ora le sceglie chi conferma, nessun evento nasce da solo. */
          <a href={`${base}/calendario?${new URLSearchParams({ nuovo: '1', titolo: `Shooting · ${cliente.nome}`, cliente: cliente.id })}`}
            className="flex min-h-11 items-center justify-center gap-2 rounded-xl border-2 border-gold bg-gold-dim px-4 text-sm font-bold text-gold-text">
            <CalendarClock className="h-4 w-4" aria-hidden />Fissa lo shooting sul calendario
          </a>
        )}
        {azioni.includes('invio_cliente') && <p className="text-2xs text-text-tertiary">Registra che l’hai mandato: il gestionale non invia email.</p>}
        {r.stato === 'modifiche' && <p className="text-sm text-warning">Per rimandarlo in verifica serve una versione aggiornata.</p>}
        {azioni.includes('approva_cliente') && (
          <form onSubmit={e => { e.preventDefault(); decidi('approva_cliente', 'Approvazione cliente registrata', riferimento, () => setRiferimento('')) }} className="space-y-2">
            <label className="block space-y-1 text-sm font-semibold">Riferimento alla decisione del cliente
              <input required maxLength={2000} value={riferimento} onChange={e => setRiferimento(e.target.value)} placeholder="Referente, data e dove l’ha detto" className={campo} />
            </label>
            <button type="submit" disabled={inCorso} className={primario}>Registra approvazione cliente</button>
          </form>
        )}
        {azioni.includes('modifiche') && dati.flusso && <RichiestaModifiche key={r.versione} pedId={r.ped!.id} versione={r.versione} />}
        {dati.capacita.gestione && !dati.capacita.sola_lettura && r.stato !== 'brainstorming' && (
          <form onSubmit={e => { e.preventDefault(); if (scadenza) esegui(() => fissaScadenza(cliente.id, periodo, scadenza), 'Scadenza salvata', () => setScadenza('')) }}
            className="flex flex-wrap items-end gap-2 border-t border-border pt-4">
            <label className="block space-y-1 text-sm font-semibold">Scadenza del mese
              <input type="date" value={scadenza || r.scadenza || ''} onChange={e => setScadenza(e.target.value)} className={campo} />
            </label>
            <button type="submit" disabled={inCorso || !scadenza || scadenza === r.scadenza} className={bottone}>Salva scadenza</button>
          </form>
        )}
        <section className="space-y-2 border-t border-border pt-4">
          <h3 className="font-heading text-base font-bold">Feedback</h3>
          {punti.map(f => <CartaFeedback key={f.id} dati={dati} f={f} />)}
          {feedback.map(f => (
            <article key={f.id} className="rounded-xl border border-border bg-surface px-3 py-2">
              <p className="text-2xs font-semibold text-text-secondary">{nomeDi(dati, f.actor_id)} · versione {f.version} · {quando(f.created_at)}</p>
              <p className="whitespace-pre-line break-words text-sm">{f.note}</p>
            </article>
          ))}
          {!punti.length && !feedback.length && <p className="text-sm text-text-tertiary">Le richieste di modifica restano qui, anche quando il file viene sostituito.</p>}
        </section>
        {versioni.length > 1 && (
          <section className="space-y-2 border-t border-border pt-4">
            <h3 className="font-heading text-base font-bold">Versioni precedenti</h3>
            {versioni.slice(1).map(v => <Documento key={v.id} v={v} dati={dati} />)}
          </section>
        )}
        {eventi.length > 0 && (
          <section className="space-y-1 border-t border-border pt-4">
            <h3 className="font-heading text-base font-bold">Storico</h3>
            <ul className="space-y-1">
              {eventi.map(e => (
                <li key={e.id} className="text-2xs text-text-secondary">
                  {quando(e.created_at)} · <strong className="text-text-primary">{nomeDi(dati, e.actor_id)}</strong> {EVENTO[e.kind] ?? e.kind}
                  {e.version ? ` (v${e.version})` : ''}{e.kind === 'approvazione_cliente' && e.note ? ` — ${e.note}` : ''}{e.kind === 'scadenza' && e.note ? ` — ${giornoBreve(e.note)}` : ''}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Foglio>
  )
}
