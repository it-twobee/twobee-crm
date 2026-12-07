'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { pairTransfers } from '@/app/actions/bank'

/** Appaia i giroconti fra conti propri (importo opposto, data vicina): l'azione è la stessa del popup dei raccordi. */
export function LabPairTransfersButton() {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [message, setMessage] = useState('')
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-3">
      <p className="min-w-0 flex-1 text-sm text-text-secondary">Ci sono giroconti con un solo lato: li appaio per importo opposto e data vicina, come nei raccordi.</p>
      <button type="button" disabled={pending} aria-label="Appaia i giroconti fra conti propri"
        onClick={() => start(async () => { try { const r = await pairTransfers(); setMessage(`${r.coppie} coppie appaiate`); router.refresh() } catch { setMessage('Non sono riuscito ad appaiare: riprova o fallo dal movimento') } })}
        className="min-h-11 rounded-xl bg-gold px-4 text-sm font-medium text-on-gold disabled:opacity-50">{pending ? 'Appaio…' : 'Appaia i giroconti'}</button>
      {message && <p role="status" className="w-full text-2xs text-text-secondary">{message}</p>}
    </div>
  )
}
