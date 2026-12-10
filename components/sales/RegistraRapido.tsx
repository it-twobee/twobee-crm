'use client'

/**
 * §506 — registrare un contatto in due gesti: scegli il canale, di' com'è
 * andata. Il primo contatto (§505) vive qui: i tre canali sono i tre passi,
 * con la spunta su quelli fatti, e si apre sul primo che manca.
 *
 * Aprire telefono, posta o WhatsApp **non** segna niente: il tool non sa se il
 * messaggio è partito.
 */
import { useEffect, useState } from 'react'
import { Check, Loader2, Mail, MessageCircle, Phone, X } from 'lucide-react'
import { toast } from 'sonner'
import { testiFlusso } from '@/app/actions/sales-flusso'
import { compila, linkEmail, linkWhatsapp, numeroWhatsapp, type Modelli } from '@/lib/sales-messaggi'
import { PASSI, inFlusso, statoFlusso, type Passo } from '@/lib/sales-flusso'
import { ETICHETTA_ESITO, ESITI, giornoEOraRoma, istanteRoma, type Direzione } from '@/lib/sales-timeline'
import { ruoloDi } from '@/lib/sales-stages'
import { useFasi } from './FasiContext'
import { ModuloVoce, useTimeline } from './CrmTimeline'
import type { RigaCrm } from './CrmTable'

const CANALI = { chiamata: ['Chiamata', Phone], email: ['Email', Mail], whatsapp: ['WhatsApp', MessageCircle] } as const
const esito = 'min-h-11 text-sm font-semibold border border-border text-text-primary hover:bg-surface-hover hover:border-border-strong px-3 py-2 rounded-xl disabled:opacity-40'
const primario = 'flex min-h-12 items-center justify-center gap-2 w-full text-sm font-bold bg-gold text-on-gold px-3 py-2.5 rounded-xl'

const chipQ = (on: boolean) => `min-h-10 rounded-xl border px-3 text-sm font-semibold transition-colors ${on
  ? 'border-gold bg-gold-dim text-gold-text' : 'border-border text-text-secondary hover:text-text-primary hover:bg-surface-hover'}`
const secondario = 'flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-3 text-sm font-bold text-text-primary hover:bg-surface-hover'

/**
 * §567 — chiama, scrivi, WhatsApp: tre bottoni secondari. Il clic apre
 * l'app (telefono, posta, WhatsApp) **e** mostra com'è andata, con quando:
 * adesso, oggi a un'ora, ieri. Non c'è un secondo modulo per registrare.
 */
export function RegistraRapido({ riga }: { riga: RigaCrm }) {
  const { TUTTE } = useFasi()
  const { voci, registra, lavoro } = useTimeline()
  const [aperto, setAperto] = useState<Passo | null>(null)
  const [dopo, setDopo] = useState<'chiamata' | 'nota' | null>(null)
  const [nota, setNota] = useState('')
  const [giorno, setGiorno] = useState<string>('oggi')
  const [ora, setOra] = useState('')
  const [testi, setTesti] = useState<{ modelli: Modelli; mioNome: string } | null>(null)
  const attivo = inFlusso(ruoloDi(TUTTE, riga.stage as string), riga.created_at as string | null)

  useEffect(() => {
    if (!attivo) return
    testiFlusso().then(setTesti).catch(e => toast.error((e as Error).message))
  }, [attivo])

  const { fatti, prossimo } = statoFlusso(voci ?? [])
  const testo = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const telefono = testo(riga.contact_phone)
  const email = testo(riga.contact_email)
  const numero = numeroWhatsapp(telefono)
  const dati = { nome: testo(riga.contact_name), azienda: testo(riga.company_name), mioNome: testi?.mioNome }

  const hrefDi = (c: Passo) => {
    /* il testo di presentazione serve solo al primo contatto */
    const modello = attivo && c !== 'chiamata' && !fatti[c] ? testi?.modelli[c as 'email' | 'whatsapp'] : null
    return c === 'chiamata' ? telefono && `tel:${telefono.replace(/\s/g, '')}`
      : c === 'email' ? email && linkEmail(email, modello ? compila(modello.oggetto, dati) : '', modello ? compila(modello.testo, dati) : '')
      : numero && (modello ? linkWhatsapp(numero, compila(modello.testo, dati)) : `https://wa.me/${numero}`)
  }

  const apri = (c: Passo) => {
    setAperto(c); setGiorno('oggi'); setOra(giornoEOraRoma(Date.now()).ora); setNota('')
  }

  const segna = async (outcome: string | null, direction: Direzione | null) => {
    if (!aperto) return
    const adesso = giornoEOraRoma(Date.now())
    const g = giorno === 'oggi' ? adesso.giorno : giorno === 'ieri' ? giornoEOraRoma(Date.now() - 86_400_000).giorno : giorno
    const istante = istanteRoma(g, ora || adesso.ora)
    if (!istante) { toast.error('Ora non valida'); return }
    if (Date.parse(istante) > Date.now() + 5 * 60_000) { toast.error('È nel futuro: per un contatto da fare c’è il follow-up'); return }
    const fatto = await registra({ type: aperto, outcome, direction, occurred_at: istante, has_time: true, content: nota.trim() || null })
    if (!fatto) return
    toast.success(`${CANALI[aperto][0]} registrat${aperto === 'whatsapp' ? 'o' : 'a'} nel diario`)
    setAperto(null)
  }

  const bottone = (c: Passo, pieno: boolean) => {
    const [nome, I] = CANALI[c]
    const href = hrefDi(c)
    const spunta = attivo && !!fatti[c]
    const etichetta = c === 'chiamata' ? (telefono ? `Chiama ${telefono}` : 'Chiama') : nome
    const classi = `${secondario} ${aperto === c ? 'border-gold bg-gold-dim text-gold-text' : ''} ${!href ? 'opacity-50' : ''}`
    const dentro = <><I className="h-4 w-4 shrink-0" aria-hidden /><span className="truncate">{etichetta}</span>{spunta && <Check className="h-4 w-4 shrink-0 text-success" aria-label="fatto" />}</>
    return href
      ? <a key={c} href={href} target={c === 'whatsapp' ? '_blank' : undefined} rel="noopener noreferrer" onClick={() => apri(c)} className={classi}>{dentro}</a>
      : <button key={c} type="button" disabled aria-label={`${nome}: ${c === 'email' ? 'manca l’email' : 'manca il telefono'}`} className={classi}>{dentro}</button>
  }

  const mancano = [!telefono && 'il telefono', !email && 'l’email'].filter(Boolean)

  return (
    <div className="space-y-2">
      {attivo && voci && (
        <p className={`text-xs font-semibold ${prossimo ? 'text-text-primary' : 'text-success'}`}>
          {prossimo
            ? `Primo contatto: ${Object.keys(fatti).length} di ${PASSI.length} · adesso ${CANALI[prossimo][0].toLowerCase()}`
            : 'Primo contatto completato: aggiorna la fase e pianifica il follow-up.'}
        </p>
      )}
      {bottone('chiamata', true)}
      <div className="grid grid-cols-2 gap-2">{bottone('email', false)}{bottone('whatsapp', false)}</div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => { setAperto(null); setDopo(dopo === 'chiamata' ? null : 'chiamata') }} aria-expanded={dopo === 'chiamata'} className={secondario}>Registra chiamata</button>
        <button type="button" onClick={() => { setAperto(null); setDopo(dopo === 'nota' ? null : 'nota') }} aria-expanded={dopo === 'nota'} className={secondario}>Registra nota</button>
      </div>
      <p className="text-xs text-text-tertiary">Per quello che hai già fatto: scegli il giorno (anche passato) e scrivi com’è andata.</p>
      {dopo && (
        <ModuloVoce key={dopo} titolo={dopo === 'nota' ? 'Aggiungi una nota' : 'Registra una chiamata già fatta'}
          iniziale={{ type: dopo }} onSalva={registra} onChiudi={() => setDopo(null)} />
      )}
      {mancano.length > 0 && <p className="text-xs text-text-tertiary">Manca {mancano.join(' e ')}: aggiungilo in «Tutti i dati del lead».</p>}

      {aperto && (
        <div className="space-y-3 rounded-2xl border border-border-strong bg-surface p-3" role="group" aria-label="Com’è andata">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-bold text-text-primary">{aperto === 'chiamata' ? 'Com’è andata la chiamata?' : aperto === 'email' ? 'Cosa è successo con l’email?' : 'Cosa è successo su WhatsApp?'}</p>
            <button type="button" onClick={() => setAperto(null)} aria-label="Chiudi" className="-mr-1 -mt-1 inline-flex h-10 w-10 items-center justify-center rounded-xl text-text-tertiary hover:bg-surface-hover"><X className="h-4 w-4" aria-hidden /></button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" className={chipQ(giorno === 'oggi')} onClick={() => setGiorno('oggi')}>Oggi</button>
            <button type="button" className={chipQ(giorno === 'ieri')} onClick={() => setGiorno('ieri')}>Ieri</button>
            <label className="inline-flex items-center gap-1.5 text-sm text-text-tertiary">
              <span className="sr-only">Altro giorno</span>
              <input type="date" max={giornoEOraRoma(Date.now()).giorno} value={/^\d{4}-/.test(giorno) ? giorno : ''} aria-label="Altro giorno"
                onChange={e => e.target.value && setGiorno(e.target.value)}
                className="min-h-10 rounded-xl border border-border-interactive bg-background px-2 text-base text-text-primary tabular sm:text-sm" />
            </label>
            <label className="inline-flex items-center gap-1.5 text-sm text-text-tertiary">
              <span>alle</span>
              <input type="time" value={ora} step={300} onChange={e => setOra(e.target.value)} aria-label="Ora"
                className="min-h-10 rounded-xl border border-border-interactive bg-background px-2 text-base text-text-primary tabular sm:text-sm" />
            </label>
            <button type="button" className={chipQ(false)} onClick={() => { setGiorno('oggi'); setOra(giornoEOraRoma(Date.now()).ora) }}>Adesso</button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {aperto === 'chiamata'
              ? ESITI.chiamata!.map(e => (
                  <button key={e} type="button" disabled={lavoro} onClick={() => void segna(e, null)} className={esito}>{ETICHETTA_ESITO[e]}</button>
                ))
              : <>
                  <button type="button" disabled={lavoro} onClick={() => void segna(null, 'uscita')} className={esito}>Inviato</button>
                  <button type="button" disabled={lavoro} onClick={() => void segna(null, 'entrata')} className={esito}>Ha risposto</button>
                </>}
          </div>

          <textarea value={nota} onChange={e => setNota(e.target.value)} maxLength={2000} rows={2} aria-label="Nota"
            placeholder="Cosa vi siete detti (facoltativo)"
            className="w-full rounded-xl border border-border-interactive bg-background px-3 py-2 text-base text-text-primary placeholder:text-text-tertiary sm:text-sm" />
          <button type="button" disabled={lavoro} onClick={() => void segna(null, null)}
            className="min-h-10 w-full text-sm font-semibold text-text-tertiary underline hover:text-text-primary disabled:opacity-40">
            {lavoro && <Loader2 className="mr-1 inline h-3.5 w-3.5 animate-spin" aria-hidden />}Registra senza dire com’è andata
          </button>
        </div>
      )}
    </div>
  )
}
