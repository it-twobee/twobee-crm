'use client'
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'

/* Raccordo automatico degli univoci: la stessa azione di Banca, con le stesse garanzie
   (importo intero, soggetto riconosciuto, nessuna alternativa). Ogni raccordo è atomico. */
export default function LabChainAutoButton({ basis, certain, ready }: { basis: string; certain: number; ready: boolean }) {
  const router = useRouter(), command = useRef<{ command: string; basis: string } | null>(null)
  const [busy, setBusy] = useState(false), [message, setMessage] = useState('')
  const run = async () => {
    if (busy) return
    setBusy(true); setMessage('Controllo aggiornato e salvataggio dei raccordi univoci…')
    command.current ??= { command: crypto.randomUUID(), basis }
    try {
      const r = await fetch('/api/economics/reconciliations/automatic', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command.current) })
      const body = await r.json()
      if (!r.ok) { if (r.status === 409 || r.status === 400) command.current = null; throw new Error(body.message) }
      setMessage(body.message + (body.failure ? ` ${body.failure}` : '')); command.current = null; router.refresh()
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Esito non disponibile: ricarica la pagina prima di riprovare.') }
    finally { setBusy(false) }
  }
  return <div className="space-y-2">
    <button type="button" onClick={run} disabled={busy || !ready || certain === 0} className="min-h-11 rounded-xl bg-gold px-4 text-sm font-semibold text-on-gold disabled:opacity-50">{busy ? 'Verifico e raccordo…' : `Raccorda in automatico gli univoci${certain > 20 ? ' · primi 20' : certain ? ` · ${certain}` : ''}`}</button>
    {!ready && <p className="text-2xs text-warning">Il registro dei raccordi non è attivo su questo database: nessun salvataggio.</p>}
    {ready && certain === 0 && <p className="text-2xs text-text-secondary">Nessun raccordo univoco da fare adesso.</p>}
    {message && <p role="status" className="text-2xs text-text-secondary">{message}</p>}
  </div>
}
