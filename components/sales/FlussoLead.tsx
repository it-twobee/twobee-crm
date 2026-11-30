'use client'

/**
 * §505 — il primo contatto, un passo alla volta: chiamata, email, WhatsApp.
 *
 * Sta dentro `TimelineProvider` e legge il diario: un passo segnato qui è una
 * voce della timeline come le altre. Aprire la posta o WhatsApp **non** segna
 * niente — il tool non sa se il messaggio è partito, e un «inviato» scritto da
 * solo è quello che nessuno ricontrolla.
 */
import { useEffect, useState } from 'react'
import { Check, Loader2, Mail, MessageCircle, Phone } from 'lucide-react'
import { toast } from 'sonner'
import { testiFlusso } from '@/app/actions/sales-flusso'
import { compila, linkEmail, linkWhatsapp, numeroWhatsapp, type Modelli } from '@/lib/sales-messaggi'
import { ETICHETTA_PASSO, PASSI, inFlusso, statoFlusso, type Passo } from '@/lib/sales-flusso'
import { ETICHETTA_ESITO, ESITI } from '@/lib/sales-timeline'
import { ruoloDi } from '@/lib/sales-stages'
import { useFasi } from './FasiContext'
import { useTimeline } from './CrmTimeline'
import type { RigaCrm } from './CrmTable'

const ICONA = { chiamata: Phone, email: Mail, whatsapp: MessageCircle }
const primario = 'inline-flex items-center gap-1.5 text-xs font-semibold bg-gold text-on-gold px-3 py-1.5 rounded-xl'
const secondario = 'text-xs font-semibold border border-border text-text-secondary hover:text-text-primary hover:bg-surface-hover px-3 py-1.5 rounded-xl disabled:opacity-40'

export function FlussoLead({ riga }: { riga: RigaCrm }) {
  const { TUTTE } = useFasi()
  const { voci, registra, lavoro } = useTimeline()
  const [testi, setTesti] = useState<{ modelli: Modelli; mioNome: string } | null>(null)
  const attivo = inFlusso(ruoloDi(TUTTE, riga.stage as string), riga.created_at as string | null)

  useEffect(() => {
    if (!attivo) return
    testiFlusso().then(setTesti).catch(e => toast.error((e as Error).message))
  }, [attivo])

  if (!attivo || !voci) return null
  const { fatti, prossimo } = statoFlusso(voci)

  const testo = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const telefono = testo(riga.contact_phone)
  const email = testo(riga.contact_email)
  const numero = numeroWhatsapp(telefono)
  const dati = { nome: testo(riga.contact_name), azienda: testo(riga.company_name), mioNome: testi?.mioNome }

  const segna = (passo: Passo, outcome: string | null) => registra({
    type: passo, outcome, direction: passo === 'chiamata' ? null : 'uscita',
    occurred_at: new Date().toISOString(), has_time: true, content: null,
  })

  const azioni = (passo: Passo) => {
    if (passo === 'chiamata') {
      return (
        <>
          {telefono
            ? <a href={`tel:${telefono.replace(/\s/g, '')}`} className={primario}><Phone className="w-3.5 h-3.5" />Chiama {telefono}</a>
            : <span className="text-2xs text-warning">Manca il telefono</span>}
          <span className="w-full text-2xs text-text-tertiary">Com’è andata? Un clic la registra.</span>
          {ESITI.chiamata!.map(e => (
            <button key={e} onClick={() => segna('chiamata', e)} disabled={lavoro} className={secondario}>{ETICHETTA_ESITO[e]}</button>
          ))}
        </>
      )
    }
    const manca = passo === 'email' ? (!email && 'Manca l’email') : (!numero && (telefono ? 'Numero non valido per WhatsApp' : 'Manca il telefono'))
    if (manca) return <span className="text-2xs text-warning">{manca}</span>
    if (!testi) return <Loader2 className="w-4 h-4 animate-spin text-text-tertiary" aria-label="Carico il testo" />
    const m = testi.modelli[passo]
    const href = passo === 'email'
      ? linkEmail(email, compila(m.oggetto, dati), compila(m.testo, dati))
      : linkWhatsapp(numero!, compila(m.testo, dati))
    const Icona = ICONA[passo]
    return (
      <>
        <a href={href} target={passo === 'whatsapp' ? '_blank' : undefined} rel="noopener noreferrer" className={primario}>
          <Icona className="w-3.5 h-3.5" />{passo === 'email' ? 'Apri l’email' : 'Apri WhatsApp'}
        </a>
        <button onClick={() => segna(passo, null)} disabled={lavoro} className={secondario}>Inviato, segnalo</button>
      </>
    )
  }

  return (
    <section aria-label="Primo contatto" className="border border-border rounded-xl overflow-hidden">
      <h3 className="px-3 py-2 text-2xs font-semibold text-text-tertiary uppercase tracking-wide border-b border-border">
        Primo contatto · {Object.keys(fatti).length} di {PASSI.length}
      </h3>
      <ol className="divide-y divide-border">
        {PASSI.map((p, i) => {
          const quando = fatti[p]
          return (
            <li key={p} aria-current={p === prossimo ? 'step' : undefined} className="px-3 py-2 space-y-2">
              <div className="flex items-center gap-2 text-xs">
                <span className={`w-5 h-5 rounded-full flex items-center justify-center text-2xs font-bold shrink-0 ${
                  quando ? 'bg-success-dim text-success' : p === prossimo ? 'bg-gold text-on-gold' : 'bg-surface-active text-text-tertiary'}`}>
                  {quando ? <Check className="w-3 h-3" aria-label="Fatto" /> : i + 1}
                </span>
                <span className={p === prossimo ? 'font-semibold text-text-primary' : 'text-text-secondary'}>{ETICHETTA_PASSO[p]}</span>
                {quando && <span className="ml-auto text-2xs text-text-tertiary">{new Date(quando).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', timeZone: 'Europe/Rome' })}</span>}
              </div>
              {p === prossimo && <div className="flex flex-wrap items-center gap-2 pl-7">{azioni(p)}</div>}
            </li>
          )
        })}
      </ol>
      {!prossimo && <p className="px-3 py-2 text-2xs text-success border-t border-border">Completato: aggiorna la fase e pianifica il prossimo follow-up.</p>}
    </section>
  )
}
