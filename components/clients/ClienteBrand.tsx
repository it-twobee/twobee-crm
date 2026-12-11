'use client'

/**
 * §586 — Cliente e brand, dalla scheda del brand: a quale Cliente (ragione sociale) appartiene e quali altri brand ha.
 * Lo spostamento lo fa un admin; i dati fiscali sono del Cliente e si riflettono su tutti i suoi brand.
 */
import { useCallback, useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { separaBrandDalCliente, spostaBrandInCliente, statoCliente, type StatoCliente } from '@/app/actions/clients'

export function ClienteBrand({ clientId, canEdit }: { clientId: string; canEdit: boolean }) {
  const router = useRouter()
  const [stato, setStato] = useState<StatoCliente | null>(null)
  const [scelto, setScelto] = useState('')
  const [pending, start] = useTransition()
  const carica = useCallback(() => { void statoCliente(clientId).then(setStato).catch(() => setStato(null)) }, [clientId])
  useEffect(carica, [carica])
  if (!stato) return null
  const esegui = (fn: () => Promise<unknown>, ok: string) => start(async () => {
    try { await fn(); toast.success(ok); setScelto(''); carica(); router.refresh() }
    catch (e) { toast.error((e as Error).message || 'Operazione non riuscita') }
  })
  const altri = stato.brand.filter(b => b.id !== clientId)
  return (
    <section className="rounded-xl border border-dashed border-border bg-surface p-3 sm:col-span-2 lg:col-span-3" aria-label="Cliente e brand">
      <p className="text-2xs font-semibold uppercase tracking-wider text-text-secondary">Cliente (ragione sociale)</p>
      <p className="mt-1 text-sm text-text-primary">
        <span className="font-semibold">{stato.cliente.nome}</span>{stato.cliente.piva ? ` · P.IVA ${stato.cliente.piva}` : ''}
        {altri.length > 0
          ? <> · altri brand: {altri.map((b, i) => <span key={b.id}>{i > 0 && ', '}<Link href={`/clienti/${b.id}`} className="font-semibold text-gold-text hover:underline">{b.nome}</Link></span>)}. I dati fiscali sono condivisi e un accordo può coprire i progetti di tutti.</>
          : ' · questo è l’unico brand.'}
      </p>
      {canEdit && altri.length > 0 && (
        <button type="button" disabled={pending} onClick={() => esegui(() => separaBrandDalCliente(clientId), 'Brand separato')} className="mt-2 text-2xs font-semibold text-text-secondary hover:text-text-primary">Separa in un Cliente a sé</button>
      )}
      {canEdit && stato.scelte.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select value={scelto} onChange={e => setScelto(e.target.value)} aria-label="Sposta il brand in un altro Cliente"
            className="max-w-sm rounded-lg border border-border-interactive bg-background px-3 py-2 text-sm text-text-primary">
            <option value="">Sposta in un altro Cliente…</option>
            {stato.scelte.map(s => <option key={s.id} value={s.id}>{s.nome}{s.brand && s.brand !== s.nome ? ` (${s.brand})` : ''}{s.suggerito ? ' · stessa P.IVA o ragione sociale' : ''}</option>)}
          </select>
          <button type="button" disabled={!scelto || pending} onClick={() => esegui(() => spostaBrandInCliente(clientId, scelto), 'Brand spostato')}
            className="rounded-lg bg-gold px-3 py-2 text-sm font-bold text-on-gold disabled:opacity-50">Sposta</button>
          <p className="basis-full text-2xs text-text-tertiary">Il brand prende i dati fiscali del Cliente. Chi ha già accordi o fatture non si sposta.</p>
        </div>
      )}
    </section>
  )
}
