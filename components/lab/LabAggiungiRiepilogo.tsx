'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { aggiungiFatturaAlRiepilogo } from '@/app/actions/lab-hr-invoice-link'

export type DaAggiungere = { invoiceId: string; persona: string; numero: string; data: string; totale: string }

export default function LabAggiungiRiepilogo({ righe }: { righe: DaAggiungere[] }) {
  const router = useRouter()
  const [errori, setErrori] = useState<Record<string, string>>({})
  const [pending, start] = useTransition()
  if (!righe.length) return null
  return <section aria-label="Fatture da aggiungere" className="space-y-2 rounded-2xl border border-border bg-surface p-4">
    <h2 className="text-base font-semibold text-text-primary">Fatture di professionisti non ancora nel riepilogo risorse</h2>
    <p className="text-sm text-text-secondary">Il costo di queste persone, finché la fattura non è nel riepilogo, risulta «n/d». «Aggiungi» copia la fattura già registrata (numero, data, importi): non si digita niente, e il pagamento parte «da pagare» finché la banca non lo conferma.</p>
    <ul className="divide-y divide-border">{righe.map(r => <li key={r.invoiceId} className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div className="min-w-0"><p className="text-sm font-semibold text-text-primary">{r.persona} · {r.numero}</p><p className="text-2xs text-text-secondary">{r.data} · {r.totale}</p>{errori[r.invoiceId] && <p role="alert" className="text-2xs text-warning">{errori[r.invoiceId]}</p>}</div>
      <button type="button" disabled={pending} className="min-h-11 rounded-xl bg-gold px-4 text-sm font-semibold text-on-gold disabled:opacity-50"
        onClick={() => start(async () => { const x = await aggiungiFatturaAlRiepilogo(r.invoiceId); if (x.ok) router.refresh(); else setErrori(e => ({ ...e, [r.invoiceId]: x.message })) })}>Aggiungi al riepilogo</button>
    </li>)}</ul>
  </section>
}
