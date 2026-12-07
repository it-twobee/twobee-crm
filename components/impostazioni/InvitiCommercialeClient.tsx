'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Copy, Link2, Loader2, Trash2, UserPlus, X } from 'lucide-react'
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

  const decidi = (id: string, approva: boolean) => start(async () => {
    try { await (approva ? approvaCommerciale(id) : rifiutaCommerciale(id)); toast.success(approva ? 'Accesso approvato' : 'Richiesta rifiutata'); router.refresh() }
    catch (err) { toast.error((err as Error).message) }
  })

  return (
    <section className="max-w-4xl mx-auto space-y-3">
      {richieste.length > 0 && (
        <div className="bg-surface border-2 border-gold rounded-2xl">
          <h2 className="px-4 pt-3 text-base font-black text-text-primary font-heading">Richieste da approvare · {richieste.length}</h2>
          <p className="px-4 pb-2 text-xs text-text-secondary">Si sono registrati dal link. Non entrano finché non approvi.</p>
          <ul className="divide-y divide-border border-t border-border">
            {richieste.map(r => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-xs">
                <span className="flex-1 min-w-48"><strong className="block text-sm text-text-primary">{r.nome || 'Senza nome'}</strong><span className="text-text-secondary">{r.email}</span></span>
                <span className="text-text-secondary">{r.vede_tutti_lead ? 'Tutta la pipeline' : 'Solo i suoi'}</span>
                <button onClick={() => decidi(r.id, true)} disabled={pending} className="flex items-center gap-1.5 bg-gold text-on-gold text-sm font-bold px-3 py-1.5 rounded-lg disabled:opacity-50"><Check className="w-4 h-4" />Approva</button>
                <button onClick={() => decidi(r.id, false)} disabled={pending} aria-label={`Rifiuta la richiesta di ${r.email}`} className="flex items-center gap-1.5 border border-border text-error text-sm font-semibold px-3 py-1.5 rounded-lg disabled:opacity-50"><X className="w-4 h-4" />Rifiuta</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-xl bg-gold-dim flex items-center justify-center shrink-0">
          <UserPlus className="w-4 h-4 text-gold-text" />
        </span>
        <div>
          <h2 className="text-lg font-black text-text-primary font-heading">Invita nella sezione Vendite</h2>
          <p className="text-xs text-text-secondary max-w-xl">
            Per chi deve usare solo il commerciale, con qualunque email. Entra in /vendite e non vede il resto
            del gestionale. Scrivi l&apos;email, oppure crea un link da mandare a chiunque: l&apos;email la scrive chi lo apre e l&apos;accesso lo approvi tu. Chi ha già un account si abilita dall&apos;elenco qui sotto.
          </p>
        </div>
      </div>
      <form onSubmit={invita} className="bg-surface border border-border rounded-2xl p-4 flex flex-wrap items-center gap-3">
        <input type="email" required value={email} onChange={e => setEmail(e.target.value)} aria-label="Email da invitare"
          placeholder="nome@azienda.it"
          className="flex-1 min-w-56 bg-background border border-border-interactive rounded-lg px-3 py-2 text-sm text-text-primary" />
        <select value={tutti ? 'tutti' : 'suoi'} onChange={e => setTutti(e.target.value === 'tutti')} aria-label="Quali lead vede"
          className="bg-background border border-border-interactive rounded-lg px-3 py-2 text-sm text-text-primary">
          <option value="suoi">Vede solo i suoi lead</option>
          <option value="tutti">Vede tutta la pipeline</option>
        </select>
        <button disabled={pending} className="flex items-center gap-2 bg-gold text-on-gold text-sm font-bold px-4 py-2 rounded-lg disabled:opacity-50">
          {pending && <Loader2 className="w-4 h-4 animate-spin" />}Crea invito
        </button>
        <span className="text-xs text-text-tertiary">oppure</span>
        <button type="button" onClick={linkLibero} disabled={pending} className="flex items-center gap-2 border border-border-interactive text-text-primary text-sm font-bold px-4 py-2 rounded-lg disabled:opacity-50">
          <Link2 className="w-4 h-4" />Crea link di invito
        </button>
      </form>
      {inviti.length > 0 && (
        <ul className="bg-surface border border-border rounded-2xl divide-y divide-border">
          {inviti.map(i => {
            const scaduto = Date.parse(i.expires_at) < Date.now()
            return (
              <li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-xs">
                <span className="flex-1 min-w-0 truncate text-text-primary font-medium">{isLinkLibero(i.email) ? 'Link senza email · la scrive chi lo apre' : i.email}</span>
                <span className="text-text-secondary">{i.vede_tutti_lead ? 'Tutta la pipeline' : 'Solo i suoi'}</span>
                <span className={scaduto ? 'text-warning' : 'text-text-tertiary'}>
                  {scaduto ? 'Scaduto' : `Scade il ${new Date(i.expires_at).toLocaleDateString('it-IT', { timeZone: 'Europe/Rome' })}`}
                </span>
                {!scaduto && (
                  <button onClick={() => copia(i.token)} aria-label={`Copia il link per ${isLinkLibero(i.email) ? 'questo invito' : i.email}`} className="p-1.5 text-text-secondary hover:text-text-primary">
                    <Copy className="w-4 h-4" />
                  </button>
                )}
                <button onClick={() => revoca(i.id)} disabled={pending} aria-label={`Revoca l’invito a ${isLinkLibero(i.email) ? 'questo link' : i.email}`} className="p-1.5 text-error disabled:opacity-40">
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
