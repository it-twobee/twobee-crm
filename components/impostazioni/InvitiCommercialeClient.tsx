'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Clock, Copy, Link2, Loader2, Trash2, UserPlus, X } from 'lucide-react'
import { toast } from 'sonner'
import { isLinkLibero } from '@/lib/sales-link-libero'
import { approvaCommerciale, creaLinkLibero, invitaCommerciale, revocaInvitoCommerciale, rifiutaCommerciale } from '@/app/actions/sales-inviti'

export type InvitoAperto = { id: string; email: string; token: string; expires_at: string; vede_tutti_lead: boolean }

const link = (token: string) => `${window.location.origin}/registrati?token=${token}`

export type RichiestaAccesso = { id: string; email: string; nome: string; vede_tutti_lead: boolean }

export function InvitiCommercialeClient({ inviti, richieste = [] }: { inviti: InvitoAperto[]; richieste?: RichiestaAccesso[] }) {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [tutti, setTutti] = useState(false)
  const [pending, start] = useTransition()

  const copia = async (token: string) => {
    try { await navigator.clipboard.writeText(link(token)); toast.success('Link copiato: mandalo alla persona invitata') }
    catch { toast.error(`Copia non riuscita. Il link è ${link(token)}`) }
  }
  const invita = (e: React.FormEvent) => {
    e.preventDefault()
    start(async () => {
      try {
        const { token } = await invitaCommerciale(email, tutti)
        setEmail('')
        await copia(token)
        router.refresh()
      } catch (err) { toast.error((err as Error).message) }
    })
  }
  const linkLibero = () => start(async () => {
    try { const { token } = await creaLinkLibero(tutti); await copia(token); router.refresh() } catch (err) { toast.error((err as Error).message) }
  })
  const revoca = (id: string) => start(async () => {
    try { await revocaInvitoCommerciale(id); router.refresh() } catch (err) { toast.error((err as Error).message) }
  })

  const [daRifiutare, setDaRifiutare] = useState<string | null>(null)
  const decidi = (id: string, approva: boolean) => start(async () => {
    try {
      const esito = await (approva ? approvaCommerciale(id) : rifiutaCommerciale(id))
      if (!esito.ok) { toast.error(esito.errore); return }
      setDaRifiutare(null)
      toast.success(approva ? 'Accesso approvato' : 'Richiesta eliminata')
      router.refresh()
    } catch (err) { toast.error((err as Error).message) }
  })

  return (
    <div className="max-w-5xl mx-auto space-y-10">
      {richieste.length > 0 && (
        <section className="space-y-4">
          <Intestazione icona={<Clock className="w-4 h-4 text-gold-text" />} titolo={`Richieste da approvare · ${richieste.length}`}>
            Si sono registrati dal link. Non entrano finché non approvi.
          </Intestazione>
          <ul className="bg-surface border-2 border-gold rounded-2xl divide-y divide-border">
            {richieste.map(r => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
                <span className="min-w-0 flex-1 basis-56">
                  <strong className="block truncate text-sm text-text-primary">{r.nome || 'Senza nome'}</strong>
                  <span className="block truncate text-xs text-text-secondary">{r.email} · {r.vede_tutti_lead ? 'vedrà tutta la pipeline' : 'vedrà solo i suoi lead'}</span>
                </span>
                {daRifiutare === r.id ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-text-secondary">Eliminare richiesta e account?</span>
                    <button onClick={() => decidi(r.id, false)} disabled={pending} className={`${BOTTONE} border border-error text-error`}>
                      {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}Elimina
                    </button>
                    <button onClick={() => setDaRifiutare(null)} disabled={pending} className={`${BOTTONE} border border-border-interactive text-text-secondary`}>Annulla</button>
                  </span>
                ) : (
                  <span className="flex gap-2">
                    <button onClick={() => decidi(r.id, true)} disabled={pending} className={`${BOTTONE} bg-gold text-on-gold`}><Check className="w-4 h-4" />Approva</button>
                    <button onClick={() => setDaRifiutare(r.id)} disabled={pending} aria-label={`Rifiuta la richiesta di ${r.email}`} className={`${BOTTONE} border border-border-interactive text-error`}><X className="w-4 h-4" />Rifiuta</button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-4">
        <Intestazione icona={<UserPlus className="w-4 h-4 text-gold-text" />} titolo="Invita nella sezione Vendite">
          Chi entra da qui usa solo Vendite e non vede il resto del gestionale. Scrivi l&apos;email, oppure crea un link:
          l&apos;email la scrive chi lo apre e l&apos;accesso lo approvi tu. Chi ha già un account si abilita dall&apos;elenco sotto.
        </Intestazione>
        <form onSubmit={invita} className="bg-surface border border-border rounded-2xl p-5 space-y-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
            <input type="email" required value={email} onChange={e => setEmail(e.target.value)} aria-label="Email da invitare"
              placeholder="nome@azienda.it"
              className="w-full min-w-0 h-11 bg-background border border-border-interactive rounded-lg px-3 text-sm text-text-primary" />
            <select value={tutti ? 'tutti' : 'suoi'} onChange={e => setTutti(e.target.value === 'tutti')} aria-label="Quali lead vede"
              className="h-11 bg-background border border-border-interactive rounded-lg px-3 text-sm text-text-primary">
              <option value="suoi">Vede solo i suoi lead</option>
              <option value="tutti">Vede tutta la pipeline</option>
            </select>
            <button disabled={pending} className={`${BOTTONE} h-11 bg-gold text-on-gold`}>
              {pending && <Loader2 className="w-4 h-4 animate-spin" />}Crea invito
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <span className="text-xs text-text-secondary">Non hai l&apos;email? Crea un link da mandare, valido una volta sola.</span>
            <button type="button" onClick={linkLibero} disabled={pending} className={`${BOTTONE} border border-border-interactive text-text-primary`}>
              <Link2 className="w-4 h-4" />Crea link di invito
            </button>
          </div>
        </form>
        {inviti.length > 0 && (
          <ul className="bg-surface border border-border rounded-2xl divide-y divide-border">
            {inviti.map(i => {
              const scaduto = Date.parse(i.expires_at) < Date.now()
              return (
                <li key={i.id} className="flex flex-wrap items-center gap-4 px-5 py-3 text-xs">
                  <span className="flex-1 min-w-0 truncate text-text-primary font-medium">{isLinkLibero(i.email) ? 'Link senza email · la scrive chi lo apre' : i.email}</span>
                  <span className="text-text-secondary">{i.vede_tutti_lead ? 'Tutta la pipeline' : 'Solo i suoi'}</span>
                  <span className={scaduto ? 'text-warning' : 'text-text-tertiary'}>
                    {scaduto ? 'Scaduto' : `Scade il ${new Date(i.expires_at).toLocaleDateString('it-IT', { timeZone: 'Europe/Rome' })}`}
                  </span>
                  <span className="flex gap-1">
                    {!scaduto && (
                      <button onClick={() => copia(i.token)} aria-label={`Copia il link per ${isLinkLibero(i.email) ? 'questo invito' : i.email}`} className="p-1.5 text-text-secondary hover:text-text-primary">
                        <Copy className="w-4 h-4" />
                      </button>
                    )}
                    <button onClick={() => revoca(i.id)} disabled={pending} aria-label={`Revoca l’invito a ${isLinkLibero(i.email) ? 'questo link' : i.email}`} className="p-1.5 text-error disabled:opacity-40">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}

const BOTTONE = 'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-bold disabled:opacity-50'

function Intestazione({ icona, titolo, children }: { icona: React.ReactNode; titolo: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="w-9 h-9 rounded-xl bg-gold-dim flex items-center justify-center shrink-0">{icona}</span>
      <div className="min-w-0">
        <h2 className="text-lg font-black text-text-primary font-heading">{titolo}</h2>
        <p className="mt-1 text-xs text-text-secondary">{children}</p>
      </div>
    </div>
  )
}
