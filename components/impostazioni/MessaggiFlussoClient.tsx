'use client'

import { useState, useTransition } from 'react'
import { Loader2, MessageSquareText } from 'lucide-react'
import { toast } from 'sonner'
import { salvaModelli } from '@/app/actions/sales-flusso'
import { problemiModelli, SEGNAPOSTO, type Modelli } from '@/lib/sales-messaggi'

const campo = 'w-full bg-background border border-border-interactive rounded-lg px-3 py-2 text-sm text-text-primary'

export function MessaggiFlussoClient({ messaggi }: { messaggi: Modelli }) {
  const [m, setM] = useState(messaggi)
  const [pending, start] = useTransition()
  const problemi = problemiModelli(m)
  const salva = () => start(async () => {
    try { await salvaModelli(m); toast.success('Testi salvati') } catch (e) { toast.error((e as Error).message) }
  })
  return (
    <section className="max-w-4xl mx-auto space-y-3">
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-xl bg-gold-dim flex items-center justify-center shrink-0">
          <MessageSquareText className="w-4 h-4 text-gold-text" />
        </span>
        <div>
          <h2 className="text-lg font-black text-text-primary font-heading">Testi del primo contatto</h2>
          <p className="text-xs text-text-secondary max-w-xl">
            L&apos;email di presentazione e il messaggio WhatsApp che si aprono già scritti dalla scheda del lead.
            Segnaposto: {SEGNAPOSTO.join(' · ')}
          </p>
        </div>
      </div>
      <div className="bg-surface border border-border rounded-2xl p-4 space-y-4">
        <label className="block text-xs text-text-secondary space-y-1">Oggetto dell&apos;email
          <input value={m.email.oggetto} onChange={e => setM({ ...m, email: { ...m.email, oggetto: e.target.value } })} className={campo} />
        </label>
        <label className="block text-xs text-text-secondary space-y-1">Testo dell&apos;email
          <textarea rows={9} value={m.email.testo} onChange={e => setM({ ...m, email: { ...m.email, testo: e.target.value } })} className={campo} />
        </label>
        <label className="block text-xs text-text-secondary space-y-1">Messaggio WhatsApp
          <textarea rows={4} value={m.whatsapp.testo} onChange={e => setM({ ...m, whatsapp: { oggetto: '', testo: e.target.value } })} className={campo} />
        </label>
        {problemi.length > 0 && <p role="alert" className="text-xs text-warning">{problemi.join(' · ')}</p>}
        <button onClick={salva} disabled={pending || problemi.length > 0}
          className="flex items-center gap-2 bg-gold text-on-gold text-sm font-bold px-4 py-2 rounded-lg disabled:opacity-50">
          {pending && <Loader2 className="w-4 h-4 animate-spin" />}Salva i testi
        </button>
      </div>
    </section>
  )
}
