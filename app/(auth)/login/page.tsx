'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { Loader2 } from 'lucide-react'
import { Logo } from '@/components/shared/Logo'
import { sezioneUnica } from '@/lib/permissions'
import { portalLoginDestination } from '@/lib/portal/access'

export default function LoginPage() {
  const router = useRouter()
  const [blocco, setBlocco] = useState<'attesa' | 'profilo' | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [resetMode, setResetMode] = useState(false)
  // §525 — il secondo passaggio: il codice dell'app di autenticazione
  const [fattore, setFattore] = useState<string | null>(null)
  const [codice, setCodice] = useState('')

  /* dove si va dopo l'accesso. `null` = non si entra: senza profilo o non attivo si chiude la
     sessione e si dice perché, restando qui. Chi ha una sezione sola va dritto lì. */
  const destinazione = useCallback(async () => {
    const meta = portalLoginDestination(window.location.search)
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setLoading(false); return null }
    const { data: p, error } = await supabase.from('profiles').select('app_role, is_active').eq('id', user.id).maybeSingle()
    if (error) return meta // la lettura è fallita: decide il middleware
    if (!p || p.is_active === false) {
      setBlocco(p ? 'attesa' : 'profilo')
      setLoading(false)
      await supabase.auth.signOut()
      return null
    }
    return meta === '/dashboard' ? sezioneUnica(p.app_role) ?? meta : meta
  }, [])

  /* dopo la password: se c'è un codice da dare si chiede qui, altrimenti si entra.
     Il controllo vero sta nel middleware; questo è il modo di superarlo. */
  const dopoAccesso = useCallback(async () => {
    const supabase = createClient()
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
      const { data: f } = await supabase.auth.mfa.listFactors()
      const totp = f?.totp?.[0]
      if (totp) { setFattore(totp.id); setLoading(false); return }
    }
    const meta = await destinazione()
    if (!meta) return
    router.push(meta)
    router.refresh()
  }, [router, destinazione])

  useEffect(() => {
    // arrivati dal middleware con un account che non può entrare: si dice perché e si chiude la sessione
    const q = new URLSearchParams(window.location.search)
    const motivo = q.has('attesa') ? 'attesa' : q.has('profilo') ? 'profilo' : null
    if (motivo) { setBlocco(motivo); void createClient().auth.signOut() }
  }, [])

  useEffect(() => {
    const supabase = createClient()
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && event === 'PASSWORD_RECOVERY') {
        router.replace('/reset-password')
      } else if (session && (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED')) {
        void dopoAccesso()
      }
    })
    // arrivati qui dal middleware con la password già data: si chiede subito il codice
    if (new URLSearchParams(window.location.search).has('mfa')) {
      void supabase.auth.getSession().then(({ data }) => { if (data.session) void dopoAccesso() })
    }
    return () => subscription.unsubscribe()
  }, [router, dopoAccesso])

  const handleCodice = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!fattore) return
    setLoading(true)
    const { error } = await createClient().auth.mfa.challengeAndVerify({ factorId: fattore, code: codice.replace(/\s/g, '') })
    if (error) { toast.error('Codice non valido o scaduto. Riprova.'); setCodice(''); setLoading(false); return }
    const meta = await destinazione()
    if (!meta) return
    router.push(meta)
    router.refresh()
  }

  const esci = async () => { await createClient().auth.signOut(); setFattore(null); setCodice(''); setPassword('') }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)

    const supabase = createClient()
    const { error } = await supabase.auth.signInWithPassword({ email, password })

    if (error) {
      toast.error('Credenziali non valide. Riprova.')
      setLoading(false)
      return
    }

    await dopoAccesso()
  }

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)

    const supabase = createClient()
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    })

    setLoading(false)

    if (error) {
      toast.error('Errore nell\'invio della email. Riprova.')
    } else {
      toast.success('Email inviata! Controlla la tua casella.')
      setResetMode(false)
    }
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="text-center mb-10">
          <h1 className="mb-2 flex justify-center">
            <Logo className="h-12" priority />
            <span className="sr-only">TwoBee</span>
          </h1>
          <p className="text-overlay/30 text-sm tracking-[0.2em] uppercase">
            Gestionale Interno
          </p>
        </div>

        {blocco && <p role="status" className="mb-4 rounded-2xl border border-border bg-surface px-4 py-3 text-center text-sm text-text-secondary">{blocco === 'attesa'
          ? 'Il tuo accesso non è ancora attivo: se ti sei appena registrato, un amministratore di TwoBee deve approvarlo.'
          : 'Questo account non ha un profilo in TwoBee OS: chiedi a un amministratore un nuovo invito.'}</p>}

        {/* Card */}
        <div className="glass-strong rounded-3xl p-8 shadow-pop animate-scale-in">
          {fattore ? (
            <>
              <h2 className="text-xl font-bold mb-2 text-center font-heading">Codice di verifica</h2>
              <p className="text-overlay/40 text-sm text-center mb-6">Apri l’app di autenticazione e scrivi il codice a sei cifre di TwoBee.</p>
              <form onSubmit={handleCodice} className="space-y-4">
                <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} autoFocus required
                  value={codice} onChange={e => setCodice(e.target.value)} aria-label="Codice di verifica"
                  className="w-full bg-overlay/[0.03] border border-overlay/[0.08] rounded-xl px-4 py-3 text-center text-2xl tracking-[0.4em] text-text-primary focus:outline-none focus:border-gold/40" placeholder="000000" />
                <button type="submit" disabled={loading || codice.replace(/\s/g, '').length < 6}
                  className="w-full gold-gradient text-on-gold font-bold py-3 rounded-xl hover:brightness-110 transition-all disabled:opacity-50 flex items-center justify-center gap-2">
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}Verifica
                </button>
              </form>
              <button onClick={() => void esci()} className="w-full text-center text-sm text-overlay/30 hover:text-gold-text mt-4 transition-colors">← Esci</button>
              <p className="text-center text-2xs text-overlay/30 mt-3">Hai perso il telefono? Un amministratore può azzerare il codice.</p>
            </>
          ) : !resetMode ? (
            <>
              <h2 className="text-xl font-bold mb-6 text-center font-heading">Accedi</h2>
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-sm text-overlay/40 mb-1.5">
                    Email
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="w-full bg-overlay/[0.03] border border-overlay/[0.08] rounded-xl px-4 py-3 text-sm text-text-primary placeholder-overlay/20 focus:outline-none focus:border-gold/40 transition-colors"
                    placeholder="marco@twobee.it"
                  />
                </div>

                <div>
                  <label className="block text-sm text-overlay/40 mb-1.5">
                    Password
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="w-full bg-overlay/[0.03] border border-overlay/[0.08] rounded-xl px-4 py-3 text-sm text-text-primary placeholder-overlay/20 focus:outline-none focus:border-gold/40 transition-colors"
                    placeholder="••••••••"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full gold-gradient text-on-gold font-bold py-3 rounded-xl hover:brightness-110 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  Accedi
                </button>
              </form>

              <button
                onClick={() => setResetMode(true)}
                className="w-full text-center text-sm text-overlay/30 hover:text-gold-text mt-4 transition-colors"
              >
                Password dimenticata?
              </button>
            </>
          ) : (
            <>
              <h2 className="text-xl font-bold mb-2 text-center font-heading">Reset Password</h2>
              <p className="text-overlay/40 text-sm text-center mb-6">
                Inserisci la tua email per ricevere il link di reset.
              </p>
              <form onSubmit={handleReset} className="space-y-4">
                <div>
                  <label className="block text-sm text-overlay/40 mb-1.5">
                    Email
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="w-full bg-overlay/[0.03] border border-overlay/[0.08] rounded-xl px-4 py-3 text-sm text-text-primary placeholder-overlay/20 focus:outline-none focus:border-gold/40 transition-colors"
                    placeholder="marco@twobee.it"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full gold-gradient text-on-gold font-bold py-3 rounded-xl hover:brightness-110 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  Invia Link Reset
                </button>
              </form>

              <button
                onClick={() => setResetMode(false)}
                className="w-full text-center text-sm text-overlay/30 hover:text-gold-text mt-4 transition-colors"
              >
                ← Torna al login
              </button>
            </>
          )}
        </div>

        <p className="text-center text-overlay/15 text-xs mt-6">
          Accesso riservato ai membri del team TWO BEE
        </p>
      </div>
    </div>
  )
}
