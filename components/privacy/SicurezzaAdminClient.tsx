'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ShieldCheck } from 'lucide-react'
import { azzeraDoppioCodice, impostaPoliticaMfa } from '@/app/actions/sicurezza'
import { POLITICHE, type PoliticaMfa } from '@/lib/sicurezza'

export type PersonaSicurezza = { id: string; nome: string; email: string; ruolo: string; attivo: boolean }

export function SicurezzaAdminClient({ politica, persone, manca }: { politica: PoliticaMfa; persone: PersonaSicurezza[]; manca: boolean }) {
  const router = useRouter()
  const [scelta, setScelta] = useState(politica)
  const [pending, start] = useTransition()
  const attivi = persone.filter(p => p.attivo).length

  const salva = (p: PoliticaMfa) => {
    if (p !== 'nessuno' && !confirm('Attivare l’obbligo? Chi non ha il codice dovrà configurarlo al prossimo accesso. Fallo solo dopo aver attivato il tuo.')) return
    start(async () => {
      const r = await impostaPoliticaMfa(p)
      if (!r.ok) { toast.error(r.error); return }
      setScelta(p); toast.success('Politica aggiornata'); router.refresh()
    })
  }
  const azzera = (p: PersonaSicurezza) => {
    if (!confirm(`Azzerare il codice di ${p.nome}? Dovrà riattivarlo da zero.`)) return
    start(async () => { const r = await azzeraDoppioCodice(p.id); if (!r.ok) toast.error(r.error); else { toast.success('Codice azzerato'); router.refresh() } })
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <header className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gold-dim"><ShieldCheck className="h-5 w-5 text-gold-text" aria-hidden="true" /></span>
        <div>
          <h1 className="font-heading text-2xl font-black text-text-primary sm:text-3xl">Sicurezza dell’accesso</h1>
          <p className="text-sm text-text-secondary">Il codice a due passaggi: {attivi} su {persone.length} lo hanno attivo.</p>
        </div>
      </header>
      {manca && <p role="alert" className="rounded-xl border border-warning/40 bg-warning-dim px-3 py-2 text-sm text-text-primary">Da attivare: manca la migration sul database. Finché non c’è, il codice resta facoltativo.</p>}

      <section className="space-y-2">
        <h2 className="font-heading text-base font-bold text-text-primary">A chi lo chiediamo</h2>
        {POLITICHE.map(p => (
          <label key={p.chiave} className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 ${scelta === p.chiave ? 'border-gold bg-gold-dim' : 'border-border bg-surface'}`}>
            <input type="radio" name="politica" checked={scelta === p.chiave} disabled={pending} onChange={() => salva(p.chiave)} className="mt-1 accent-gold" />
            <span><span className="block text-sm font-semibold text-text-primary">{p.nome}</span><span className="block text-2xs text-text-secondary">{p.spiega}</span></span>
          </label>
        ))}
        <p className="text-2xs text-text-tertiary">Prima di rendere obbligatorio il codice attiva il tuo da <a href="/sicurezza" className="font-semibold text-gold-text underline">Codice a due passaggi</a>. Se qualcosa va storto e nessuno riesce più a entrare, mettere <code>MFA_DISABLED=1</code> nelle variabili del server riapre l’accesso.</p>
      </section>

      <section className="space-y-2">
        <h2 className="font-heading text-base font-bold text-text-primary">Persone</h2>
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
          {persone.map(p => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-text-primary">{p.nome}</span><span className="block truncate text-2xs text-text-tertiary">{p.email} · {p.ruolo}</span></span>
              <span className={`rounded-full px-2 py-0.5 text-2xs font-semibold ${p.attivo ? 'bg-success-dim text-success' : 'bg-surface-active text-text-tertiary'}`}>{p.attivo ? 'Attivo' : 'Non attivo'}</span>
              {p.attivo && <button type="button" disabled={pending} onClick={() => azzera(p)} className="rounded-lg border border-border px-2.5 py-1 text-xs font-semibold text-text-secondary hover:bg-surface-hover disabled:opacity-40">Azzera</button>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
