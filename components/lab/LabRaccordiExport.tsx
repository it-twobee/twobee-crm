'use client'
import { useState } from 'react'
import { Download } from 'lucide-react'

const campo = 'min-h-11 w-full rounded-xl border border-border-interactive bg-surface px-3 text-sm text-text-primary'
const TIPI = [
  ['anno', 'Anno intero'], ['t1', '1° trimestre'], ['t2', '2° trimestre'], ['t3', '3° trimestre'], ['t4', '4° trimestre'], ['personalizzato', 'Date personalizzate'], ['tutto', 'Tutto l’archivio'],
] as const

/** Scarica il file dal servizio con un normale invio GET: il browser lo salva da solo, e un periodo sbagliato lo dice il server. */
export default function LabRaccordiExport({ anni, oggi }: { anni: number[]; oggi: string }) {
  const [periodo, setPeriodo] = useState<string>('t3')
  const personalizzato = periodo === 'personalizzato'
  return (
    <details className="relative">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl border border-border-interactive px-3 text-sm text-text-primary hover:bg-surface-hover">
        <Download className="h-4 w-4" aria-hidden />Esporta per il commercialista
      </summary>
      <form method="get" action="/api/economics/raccordi/export" className="absolute right-0 z-30 mt-2 w-72 max-w-[90vw] space-y-3 rounded-2xl border border-border bg-surface p-4 shadow-soft">
        <label className="block space-y-1 text-sm font-semibold text-text-primary">Periodo
          <select name="periodo" value={periodo} onChange={e => setPeriodo(e.target.value)} className={campo}>
            {TIPI.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
          </select>
        </label>
        {personalizzato ? (
          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1 text-sm font-semibold text-text-primary">Dal
              <input type="date" name="da" required defaultValue={`${oggi.slice(0, 4)}-01-01`} max={oggi} className={campo} />
            </label>
            <label className="block space-y-1 text-sm font-semibold text-text-primary">Al
              <input type="date" name="al" required defaultValue={oggi} max={oggi} className={campo} />
            </label>
          </div>
        ) : periodo !== 'tutto' && (
          <label className="block space-y-1 text-sm font-semibold text-text-primary">Anno
            <select name="anno" defaultValue={anni[0]} className={campo}>{anni.map(a => <option key={a} value={a}>{a}</option>)}</select>
          </label>
        )}
        <p className="text-2xs text-text-tertiary">Movimenti del periodo e fatture emesse o pagate nel periodo. Il file contiene nomi e importi di persone.</p>
        <button type="submit" className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-gold px-3 text-sm font-semibold text-on-gold">
          <Download className="h-4 w-4" aria-hidden />Scarica Excel
        </button>
      </form>
    </details>
  )
}
