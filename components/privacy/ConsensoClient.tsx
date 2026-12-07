'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ShieldCheck } from 'lucide-react'
import { accettaPrivacy } from '@/app/actions/privacy'
import { consensiMancanti, type Consenso } from '@/lib/privacy'

export function ConsensoClient({ version, informativa, consensi }: { version: number; informativa: string; consensi: Consenso[] }) {
  const router = useRouter()
  const [scelti, setScelti] = useState<string[]>([])
  const [pending, start] = useTransition()
  const manca = consensiMancanti(consensi, scelti).length > 0
  const alterna = (k: string) => setScelti(s => s.includes(k) ? s.filter(x => x !== k) : [...s, k])
  return (
    <div className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 px-4 py-8">
      <header className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gold-dim"><ShieldCheck className="h-5 w-5 text-gold-text" aria-hidden="true" /></span>
        <div>
          <h1 className="font-heading text-xl font-bold text-text-primary">Privacy e consensi</h1>
          <p className="text-xs text-text-secondary">Prima di entrare leggi l’informativa e conferma. Lo chiediamo una volta, e di nuovo solo se cambia.</p>
        </div>
      </header>
      <div tabIndex={0} aria-label="Informativa" className="max-h-[50vh] overflow-y-auto whitespace-pre-line rounded-2xl border border-border bg-surface p-4 text-sm leading-relaxed text-text-primary">{informativa}</div>
      <ul className="space-y-2">
        {consensi.map(c => (
          <li key={c.key}>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-text-primary">
              <input type="checkbox" checked={scelti.includes(c.key)} onChange={() => alterna(c.key)} className="mt-0.5 accent-gold" />
              <span>{c.label}{c.obbligatorio ? <span className="text-error"> *</span> : <span className="text-text-tertiary"> (facoltativo)</span>}</span>
            </label>
          </li>
        ))}
      </ul>
      <button type="button" disabled={manca || pending} onClick={() => start(async () => {
        const r = await accettaPrivacy(version, scelti)
        if (!r.ok) { toast.error(r.error); return }
        router.replace('/'); router.refresh()
      })} className="rounded-xl bg-gold px-4 py-3 text-sm font-bold text-on-gold disabled:opacity-40">Accetto e continuo</button>
    </div>
  )
}
