'use client'

/* §516 — il contesto del brand da portare in un assistente AI: si copia o si
   scarica. Il gestionale non lo manda a nessuno. */
import { useState } from 'react'
import { ClipboardCopy, Download, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { PROMPT_PRONTI, memoria, prompt, type ContestoBrand } from '@/lib/social-contesto-ai'
import { Pannello, bottone, campo, primario } from './parti'

async function copia(testo: string, ok: string) {
  try { await navigator.clipboard.writeText(testo); toast.success(ok) } catch { toast.error('Copia non riuscita') }
}

export function PerAI({ contesto }: { contesto: ContestoBrand }) {
  const [libera, setLibera] = useState('')
  const scarica = () => {
    const url = URL.createObjectURL(new Blob([memoria(contesto)], { type: 'text/markdown;charset=utf-8' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: `memoria-${contesto.brand.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md` })
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <Pannello titolo="Per l’AI" spiega="Brief, reference e contributi verificati, pronti da incollare in ChatGPT, Claude o altro.">
      <div className="space-y-3 p-4">
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => void copia(memoria(contesto), 'Contesto copiato')} className={bottone}><ClipboardCopy className="h-4 w-4" aria-hidden />Copia contesto</button>
          <button type="button" onClick={scarica} className={bottone}><Download className="h-4 w-4" aria-hidden />Memoria .md</button>
        </div>
        <p className="text-2xs font-semibold text-text-secondary">Prompt pronti, con il contesto dentro</p>
        <div className="flex flex-wrap gap-1.5">
          {PROMPT_PRONTI.map(p => <button key={p.chiave} type="button" onClick={() => void copia(prompt(contesto, p.richiesta), `Prompt copiato: ${p.nome}`)}
            className="rounded-full border border-border-interactive px-3 py-1.5 text-2xs font-semibold text-text-secondary hover:bg-surface-hover">{p.nome}</button>)}
        </div>
        <textarea rows={2} value={libera} onChange={e => setLibera(e.target.value)} placeholder="Oppure scrivi la tua richiesta" aria-label="La tua richiesta" className={campo} />
        <button type="button" disabled={!libera.trim()} onClick={() => void copia(prompt(contesto, libera.trim()), 'Prompt copiato')} className={`${primario} w-full`}><Sparkles className="h-4 w-4" aria-hidden />Crea il prompt e copia</button>
        <p className="text-2xs text-text-tertiary">Contiene dati del cliente: incollalo solo in strumenti che il team può usare.</p>
      </div>
    </Pannello>
  )
}
