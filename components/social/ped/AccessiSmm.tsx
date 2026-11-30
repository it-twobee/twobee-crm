'use client'

import { useState } from 'react'
import { Copy, Trash2, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { attivaSmm, invitaSmm, revocaInvitoSmm } from '@/app/actions/social-inviti'
import type { DatiSocial } from '@/lib/social-ped-types'
import { Chip, Pannello, bottone, campo, primario, useAzione } from './parti'

const link = (token: string) => `${window.location.origin}/registrati?token=${token}`

export function AccessiSmm({ accessi }: { accessi: NonNullable<DatiSocial['accessi']> }) {
  const [email, setEmail] = useState('')
  const { esegui, inCorso } = useAzione()
  const copia = async (token: string) => {
    try { await navigator.clipboard.writeText(link(token)); toast.success('Link copiato: mandalo alla persona invitata') }
    catch { toast.error(`Copia non riuscita. Il link è ${link(token)}`) }
  }
  return (
    <Pannello titolo="Invita una SMM" spiega="Con qualunque email. Entra solo in Social e vede i clienti che le assegni.">
      <form onSubmit={e => {
        e.preventDefault()
        let token = ''
        esegui(async () => { const r = await invitaSmm(email); if (r.ok) token = r.token; return r }, 'Invito creato', () => { setEmail(''); void copia(token) })
      }} className="flex flex-wrap gap-2 p-4">
        <input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="nome@esempio.it" aria-label="Email da invitare" className={`${campo} sm:w-80`} />
        <button type="submit" disabled={inCorso} className={primario}><UserPlus className="h-4 w-4" aria-hidden />Crea invito</button>
        <p className="w-full text-2xs text-text-tertiary">Il link vale 7 giorni. Il gestionale non lo invia: copialo e mandalo tu. Dopo la registrazione assegna i clienti qui sopra.</p>
      </form>
      {(accessi.inviti.length > 0 || accessi.persone.length > 0) && (
        <ul className="divide-y divide-border border-t border-border">
          {accessi.inviti.map(i => {
            const scaduto = Date.parse(i.expires_at) < Date.now()
            return (
              <li key={i.id} className="flex flex-wrap items-center gap-2 px-4 py-3">
                <span className="min-w-0 flex-1 break-all text-sm">{i.email}</span>
                <Chip tono={scaduto ? 'rosso' : 'attesa'}>{scaduto ? 'Invito scaduto' : 'Invito in attesa'}</Chip>
                {!scaduto && <button type="button" onClick={() => copia(i.token)} className={bottone}><Copy className="h-4 w-4" aria-hidden />Copia link</button>}
                <button type="button" disabled={inCorso} onClick={() => esegui(() => revocaInvitoSmm(i.id), 'Invito revocato')} className={bottone} aria-label={`Revoca l’invito a ${i.email}`}><Trash2 className="h-4 w-4" aria-hidden />Revoca</button>
              </li>
            )
          })}
          {accessi.persone.map(p => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 px-4 py-3">
              <span className="min-w-0 flex-1"><strong className="block text-sm">{p.nome}</strong><span className="block break-all text-2xs text-text-tertiary">{p.email}</span></span>
              <Chip tono={p.attiva ? 'verde' : 'neutro'}>{p.attiva ? 'Attiva' : 'Disattivata'}</Chip>
              <button type="button" disabled={inCorso} onClick={() => esegui(() => attivaSmm(p.id, !p.attiva), p.attiva ? 'Accesso disattivato' : 'Accesso riattivato')} className={bottone}>
                {p.attiva ? 'Disattiva accesso' : 'Riattiva'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Pannello>
  )
}
