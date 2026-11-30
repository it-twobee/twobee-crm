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
import { Check, Loader2, Mail, MessageCircle, Phone } from 'lucide-react'
import { toast } from 'sonner'
import { testiFlusso } from '@/app/actions/sales-flusso'
import { compila, linkEmail, linkWhatsapp, numeroWhatsapp, type Modelli } from '@/lib/sales-messaggi'
import { PASSI, inFlusso, statoFlusso, type Passo } from '@/lib/sales-flusso'
import { ETICHETTA_ESITO, ESITI, type Direzione } from '@/lib/sales-timeline'
import { ruoloDi } from '@/lib/sales-stages'
import { useFasi } from './FasiContext'
import { useTimeline } from './CrmTimeline'
import type { RigaCrm } from './CrmTable'

const CANALI = { chiamata: ['Chiamata', Phone], email: ['Email', Mail], whatsapp: ['WhatsApp', MessageCircle] } as const
const esito = 'text-sm font-semibold border border-border text-text-primary hover:bg-surface-hover hover:border-border-strong px-3 py-2 rounded-xl disabled:opacity-40'
const primario = 'flex items-center justify-center gap-2 w-full text-sm font-bold bg-gold text-on-gold px-3 py-2.5 rounded-xl'

export function RegistraRapido({ riga }: { riga: RigaCrm }) {
  const { TUTTE } = useFasi()
  const { voci, registra, lavoro } = useTimeline()
  const [scelto, setScelto] = useState<Passo | null>(null)
  const [nota, setNota] = useState('')
  const [testi, setTesti] = useState<{ modelli: Modelli; mioNome: string } | null>(null)
  const attivo = inFlusso(ruoloDi(TUTTE, riga.stage as string), riga.created_at as string | null)

  useEffect(() => {
    if (!attivo) return
    testiFlusso().then(setTesti).catch(e => toast.error((e as Error).message))
  }, [attivo])

  const { fatti, prossimo } = statoFlusso(voci ?? [])
  const canale: Passo = scelto ?? (attivo && voci ? prossimo : null) ?? 'chiamata'

  const testo = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const telefono = testo(riga.contact_phone)
  const email = testo(riga.contact_email)
  const numero = numeroWhatsapp(telefono)
  const dati = { nome: testo(riga.contact_name), azienda: testo(riga.company_name), mioNome: testi?.mioNome }
  /* il testo di presentazione serve solo al primo contatto: a chi si è già
     presentato si apre un messaggio vuoto */
  const presenta = attivo && canale !== 'chiamata' && !fatti[canale]
  const modello = presenta ? testi?.modelli[canale as 'email' | 'whatsapp'] : null

  const href = canale === 'chiamata'
    ? telefono && `tel:${telefono.replace(/\s/g, '')}`
    : canale === 'email'
      ? email && linkEmail(email, modello ? compila(modello.oggetto, dati) : '', modello ? compila(modello.testo, dati) : '')
      : numero && (modello ? linkWhatsapp(numero, compila(modello.testo, dati)) : `https://wa.me/${numero}`)
  const manca = canale === 'email' ? 'Manca l’email' : canale === 'whatsapp' && telefono ? 'Numero non valido per WhatsApp' : 'Manca il telefono'
  const Icona = CANALI[canale][1]
  const apri = canale === 'chiamata' ? `Chiama ${telefono}` : canale === 'email'
    ? (presenta ? 'Apri l’email di presentazione' : 'Scrivi un’email') : 'Apri WhatsApp'

  const segna = async (outcome: string | null, direction: Direzione | null) => {
    const fatto = await registra({
      type: canale, outcome, direction, occurred_at: new Date().toISOString(), has_time: true, content: nota.trim() || null,
    })
    if (!fatto) return
    setNota(''); setScelto(null)
    toast.success(`${CANALI[canale][0]} registrata nel diario`.replace('WhatsApp registrata', 'WhatsApp registrato'))
  }

  return (
    <div className="space-y-2.5">
      {attivo && voci && (
        <p className={`text-xs font-semibold ${prossimo ? 'text-text-primary' : 'text-success'}`}>
          {prossimo
            ? `Primo contatto: ${Object.keys(fatti).length} di ${PASSI.length} · adesso ${CANALI[prossimo][0].toLowerCase()}`
            : 'Primo contatto completato: aggiorna la fase e pianifica il follow-up.'}
        </p>
      )}
      <div role="tablist" aria-label="Canale" className="grid grid-cols-3 gap-1.5">
        {PASSI.map(p => {
          const [nome, I] = CANALI[p]
          const on = p === canale
          const spunta = attivo && !!fatti[p]
          return (
            <button key={p} type="button" role="tab" aria-selected={on} onClick={() => setScelto(p)}
              className={`flex items-center justify-center gap-1.5 text-sm font-semibold px-2 py-2 rounded-xl border ${
                on ? 'border-gold bg-gold-dim text-gold-text' : 'border-border text-text-secondary hover:text-text-primary hover:bg-surface-hover'}`}>
              <I className="w-4 h-4 shrink-0" aria-hidden />{nome}
              {spunta && <Check className="w-3.5 h-3.5 text-success shrink-0" aria-label="fatto" />}
            </button>
          )
        })}
      </div>

      {!href ? <p className="text-xs text-warning">{manca}: aggiungilo in «Tutti i dati del lead».</p>
        : presenta && !testi ? <p className="flex justify-center py-2"><Loader2 className="w-4 h-4 animate-spin text-text-tertiary" aria-label="Carico il testo" /></p>
        : (
          <a href={href} target={canale === 'whatsapp' ? '_blank' : undefined} rel="noopener noreferrer" className={primario}>
            <Icona className="w-4 h-4" aria-hidden />{apri}
          </a>
        )}

      <input value={nota} onChange={e => setNota(e.target.value)} maxLength={2000} aria-label="Nota"
        placeholder="Nota (facoltativa), poi scegli com’è andata"
        className="w-full bg-background border border-border-interactive rounded-xl px-3 py-2 text-sm text-text-primary placeholder:text-text-tertiary" />

      <div className="grid grid-cols-2 gap-1.5" aria-label="Com’è andata">
        {canale === 'chiamata'
          ? ESITI.chiamata!.map(e => (
              <button key={e} type="button" disabled={lavoro} onClick={() => void segna(e, null)} className={esito}>{ETICHETTA_ESITO[e]}</button>
            ))
          : <>
              <button type="button" disabled={lavoro} onClick={() => void segna(null, 'uscita')} className={esito}>Inviato</button>
              <button type="button" disabled={lavoro} onClick={() => void segna(null, 'entrata')} className={esito}>Ha risposto</button>
            </>}
      </div>
    </div>
  )
}
