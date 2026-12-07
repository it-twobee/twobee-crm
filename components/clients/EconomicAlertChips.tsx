'use client'
import { FileWarning, Landmark } from 'lucide-react'

export type EconomicAlert = { kind: 'da_emettere' | 'senza_riscontro'; text: string }

/* Solo ciò che intacca i conti: una fattura da emettere, una emessa che la banca non conferma.
   Il clic porta alla scheda Economics della stessa pagina. */
export default function EconomicAlertChips({ items }: { items: EconomicAlert[] }) {
  const open = () => window.dispatchEvent(new CustomEvent('client-open-tab', { detail: 5 }))
  return (
    <ul className="flex flex-wrap items-center gap-2" aria-label="Avvisi economici">
      {items.map((a, i) => (
        <li key={i}>
          <button type="button" onClick={open} title="Apri l'Economics del cliente"
            className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-2xs font-semibold transition-colors hover:bg-surface-hover ${
              a.kind === 'da_emettere' ? 'border-warning/40 bg-warning-dim text-warning' : 'border-error/40 bg-error-dim text-error'}`}>
            {a.kind === 'da_emettere' ? <FileWarning className="h-3.5 w-3.5 shrink-0" aria-hidden /> : <Landmark className="h-3.5 w-3.5 shrink-0" aria-hidden />}
            {a.text}
          </button>
        </li>
      ))}
    </ul>
  )
}
