'use client'

import { useEffect, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { AssistantPanel, type Surface } from './AssistantPanel'

interface Props {
  surface: Surface
  userName?: string | null
}

export function AssistantLauncher({ surface, userName }: Props) {
  const [open, setOpen] = useState(false)
  const [ask, setAsk] = useState<{ id: number; text: string } | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault()
        setOpen((v) => !v)
      }
    }
    // altre pagine (es. l'agente opportunità di /clienti) aprono il pannello con una domanda già scritta
    const onAsk = (e: Event) => {
      const text = (e as CustomEvent<{ message?: string }>).detail?.message
      if (text) { setOpen(true); setAsk({ id: Date.now(), text }) }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('assistant-ask', onAsk)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('assistant-ask', onAsk) }
  }, [])

  return (
    <>
      {!open && (
        <button
          onClick={() => setOpen(true)}
          aria-label="Apri l'assistente AI (Ctrl+J)"
          title="Assistente AI · Ctrl+J"
          className="fixed bottom-5 right-5 z-30 w-11 h-11 rounded-full bg-gold text-on-gold shadow-lg flex items-center justify-center hover:scale-105 active:scale-95 transition-transform"
        >
          <Sparkles className="w-4 h-4" aria-hidden="true" />
        </button>
      )}
      <AssistantPanel open={open} onClose={() => setOpen(false)} surface={surface} userName={userName} ask={ask} />
    </>
  )
}
