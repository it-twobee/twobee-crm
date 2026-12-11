'use client'

import { useState } from 'react'
import { CanvaCliente } from './CanvaCliente'
import { ClientFileArea } from '@/components/shared/file-area/ClientFileArea'

export function DocumentiSocial({ clienti }: { clienti: { id: string; company_name: string }[] }) {
  const [scelto, setScelto] = useState(clienti[0]?.id ?? '')
  if (!clienti.length) {
    return <p className="p-6 text-center text-sm text-text-secondary">Non hai ancora clienti assegnati: i file compaiono qui quando te ne viene assegnato uno.</p>
  }
  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 lg:p-6">
      <div>
        <h1 className="font-heading text-xl font-bold text-text-primary">Documenti</h1>
        <p className="text-sm text-text-secondary">I file del team per i clienti che ti sono assegnati: li vedi, li scarichi e ci aggiungi i tuoi. Modifichi ed elimini solo ciò che hai caricato o creato tu.</p>
      </div>
      <label className="block text-xs font-semibold text-text-secondary">Cliente
        <select value={scelto} onChange={e => setScelto(e.target.value)}
          className="mt-1 block w-full max-w-sm rounded-lg border border-border-interactive bg-background px-3 py-2 text-sm text-text-primary">
          {clienti.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}
        </select>
      </label>
      <CanvaCliente key={`canva-${scelto}`} clientId={scelto} />
      <ClientFileArea key={scelto} clientId={scelto} />
    </div>
  )
}
