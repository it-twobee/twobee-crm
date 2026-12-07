'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2, ShieldCheck, ShieldOff } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import type { PoliticaMfa } from '@/lib/sicurezza'

type Attivo = { id: string } | null
type InAttivazione = { id: string; qr: string; segreto: string }

export function SicurezzaClient({ obbligatorio, politica }: { obbligatorio: boolean; politica: PoliticaMfa }) {
  const router = useRouter()
  const [attivo, setAttivo] = useState<Attivo | undefined>(undefined)
  const [attivazione, setAttivazione] = useState<InAttivazione | null>(null)
  const [codice, setCodice] = useState('')
  const [busy, setBusy] = useState(false)

  const leggi = useCallback(async () => {
    const { data } = await createClient().auth.mfa.listFactors()
    setAttivo(data?.totp?.[0] ? { id: data.totp[0].id } : null)
  }, [])
  useEffect(() => { void leggi() }, [leggi])

  const inizia = async () => {
    setBusy(true)
    const sb = createClient()
    // un tentativo lasciato a metà blocca il successivo: si toglie
    const { data: tutti } = await sb.auth.mfa.listFactors()
    for (const f of (tutti?.all ?? []).filter(x => x.status !== 'verified')) await sb.auth.mfa.unenroll({ factorId: f.id })
    const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: `TwoBee ${new Date().toLocaleDateString('it-IT')}` })
    setBusy(false)
    if (error || !data) { toast.error('Attivazione non riuscita. Il codice a due passaggi potrebbe non essere abilitato sul database di autenticazione.'); return }
    setAttivazione({ id: data.id, qr: data.totp.qr_code, segreto: data.totp.secret })
  }
  const conferma = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!attivazione) return
    setBusy(true)
    const { error } = await createClient().auth.mfa.challengeAndVerify({ factorId: attivazione.id, code: codice.replace(/\s/g, '') })
    setBusy(false)
    if (error) { toast.error('Codice non valido. Controlla l’ora del telefono e riprova.'); setCodice(''); return }
    toast.success('Codice a due passaggi attivato')
    setAttivazione(null); setCodice(''); await leggi()
    router.refresh()
    if (obbligatorio) router.replace('/')
  }
  const disattiva = async () => {
    if (!attivo || !confirm('Disattivare il codice a due passaggi? L’accesso tornerà a chiedere solo la password.')) return
    setBusy(true)
    const { error } = await createClient().auth.mfa.unenroll({ factorId: attivo.id })
    setBusy(false)
    if (error) { toast.error('Disattivazione non riuscita: riesegui l’accesso e riprova.'); return }
    toast.success('Codice a due passaggi disattivato'); await leggi(); router.refresh()
  }

  return (
    <div className="mx-auto max-w-lg space-y-5 px-4 py-8">
      <header className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gold-dim">
          {attivo ? <ShieldCheck className="h-5 w-5 text-gold-text" aria-hidden="true" /> : <ShieldOff className="h-5 w-5 text-text-tertiary" aria-hidden="true" />}
        </span>
        <div>
          <h1 className="font-heading text-xl font-bold text-text-primary">Codice a due passaggi</h1>
          <p className="text-xs text-text-secondary">Oltre alla password, un codice di sei cifre dall’app di autenticazione sul tuo telefono.</p>
        </div>
      </header>

      {obbligatorio && <p role="alert" className="rounded-xl border border-warning/40 bg-warning-dim px-3 py-2 text-sm text-text-primary">Per continuare devi attivare il codice a due passaggi: {politica === 'tutti' ? 'è richiesto a tutto lo staff' : 'è richiesto agli amministratori'}.</p>}

      {attivo === undefined && <p className="flex items-center gap-2 text-sm text-text-secondary"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Controllo…</p>}

      {attivo && !attivazione && (
        <div className="space-y-3 rounded-2xl border border-border bg-surface p-4">
          <p className="text-sm text-text-primary"><strong className="text-success">Attivo.</strong> A ogni accesso ti chiederemo il codice.</p>
          {politica === 'nessuno'
            ? <button type="button" onClick={() => void disattiva()} disabled={busy} className="rounded-xl border border-border px-4 py-2 text-sm font-semibold text-text-secondary hover:bg-surface-hover disabled:opacity-40">Disattiva</button>
            : <p className="text-2xs text-text-tertiary">Non si può disattivare: è obbligatorio.</p>}
        </div>
      )}

      {attivo === null && !attivazione && (
        <div className="space-y-3 rounded-2xl border border-border bg-surface p-4">
          <ol className="list-decimal space-y-1 pl-5 text-sm text-text-primary">
            <li>Installa sul telefono un’app di autenticazione (Google Authenticator, Microsoft Authenticator, 1Password…).</li>
            <li>Premi «Attiva» e inquadra il codice QR con l’app.</li>
            <li>Scrivi qui il codice di sei cifre che l’app ti mostra.</li>
          </ol>
          <button type="button" onClick={() => void inizia()} disabled={busy} className="rounded-xl bg-gold px-4 py-2 text-sm font-bold text-on-gold disabled:opacity-40">{busy ? 'Attendi…' : 'Attiva'}</button>
        </div>
      )}

      {attivazione && (
        <form onSubmit={conferma} className="space-y-3 rounded-2xl border border-gold/40 bg-surface p-4">
          <p className="text-sm text-text-primary">Inquadra il QR con l’app, poi scrivi il codice.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={attivazione.qr} alt="Codice QR per l’app di autenticazione" className="mx-auto h-44 w-44 rounded-lg bg-white p-2" />
          <p className="text-center text-2xs text-text-tertiary">Se non puoi inquadrarlo, scrivi nell’app questa chiave: <code className="select-all break-all text-text-primary">{attivazione.segreto}</code></p>
          <input inputMode="numeric" autoComplete="one-time-code" maxLength={7} required value={codice} onChange={e => setCodice(e.target.value)} aria-label="Codice a sei cifre" placeholder="000000"
            className="w-full rounded-xl border border-border-interactive bg-background px-4 py-3 text-center text-2xl tracking-[0.4em] text-text-primary" />
          <div className="flex gap-2">
            <button type="submit" disabled={busy || codice.replace(/\s/g, '').length < 6} className="flex-1 rounded-xl bg-gold px-4 py-2.5 text-sm font-bold text-on-gold disabled:opacity-40">Conferma e attiva</button>
            <button type="button" onClick={() => { setAttivazione(null); void createClient().auth.mfa.unenroll({ factorId: attivazione.id }) }} className="rounded-xl border border-border px-4 py-2.5 text-sm font-semibold text-text-secondary hover:bg-surface-hover">Annulla</button>
          </div>
        </form>
      )}
    </div>
  )
}
