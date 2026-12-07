'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { allineaFattureRighe } from '@/app/actions/catena'

export default function LabAlignButton({ count }: { count: number }) {
  const router = useRouter(), [pending, start] = useTransition(), [message, setMessage] = useState('')
  return <div className="space-y-2">
    <button type="button" disabled={pending || count === 0} onClick={() => start(async () => {
      try { const r = await allineaFattureRighe(); setMessage(`${r.agganciate} fatture agganciate a ${r.righe} righe. Restano ${r.ambigue} ambigue e ${r.senzaRiga} senza una riga che torni.`); router.refresh() }
      catch (e) { setMessage(e instanceof Error ? e.message : 'Non riuscito') }
    })} className="min-h-11 rounded-xl bg-gold px-4 text-sm font-semibold text-on-gold disabled:opacity-50">{pending ? 'Aggancio…' : count ? `Aggancia le ${count} fatture che tornano` : 'Nessuna fattura da agganciare'}</button>
    {message && <p role="status" className="text-2xs text-text-secondary">{message}</p>}
  </div>
}
