'use client'

/**
 * §585 — due clienti, una sola anagrafica fiscale: il collegamento si fa da qui, e solo da un admin.
 * Il capofila tiene fatture e accordo; il collegato porta brand, progetti, SMM e PED.
 */
import { useCallback, useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { collegaAnagrafica, statoAnagraficaCondivisa, type StatoAnagraficaCondivisa } from '@/app/actions/clients'

export function AnagraficaCondivisa({ clientId, canEdit }: { clientId: string; canEdit: boolean }) {
  const router = useRouter()
  const [stato, setStato] = useState<StatoAnagraficaCondivisa | null>(null)
  const [scelto, setScelto] = useState('')
  const [pending, start] = useTransition()
  const carica = useCallback(() => { void statoAnagraficaCondivisa(clientId).then(setStato).catch(() => setStato(null)) }, [clientId])
  useEffect(carica, [carica])
  if (!stato) return null
  const esegui = (capofila: string | null, ok: string) => start(async () => {
    try { await collegaAnagrafica(clientId, capofila); toast.success(ok); setScelto(''); carica(); router.refresh() }
    catch (e) { toast.error((e as Error).message || 'Operazione non riuscita') }
  })
  const nulla = !stato.capofila && !stato.collegati.length
  if (nulla && (!canEdit || !stato.scelte.some(s => s.suggerito) && !stato.scelte.length)) return null
  return (
    <section className="rounded-xl border border-dashed border-border bg-surface p-3 sm:col-span-2 lg:col-span-3" aria-label="Anagrafica fiscale condivisa">
      <p className="text-2xs font-semibold uppercase tracking-wider text-text-secondary">Anagrafica fiscale condivisa</p>
      {stato.capofila && (
        <>
          <p className="mt-1 text-sm text-text-primary">Stessa ragione sociale di <Link href={`/clienti/${stato.capofila.id}`} className="font-semibold text-gold-text hover:underline">{stato.capofila.nome}</Link>: fatture e accordo stanno lì. Questo cliente porta i suoi brand, progetti e PED.</p>
          {canEdit && <button type="button" disabled={pending} onClick={() => esegui(null, 'Anagrafica scollegata')} className="mt-2 text-2xs font-semibold text-text-secondary hover:text-text-primary">Scollega</button>}
        </>
      )}
      {stato.collegati.length > 0 && (
        <p className="mt-1 text-sm text-text-primary">Capofila di: {stato.collegati.map((c, i) => <span key={c.id}>{i > 0 && ', '}<Link href={`/clienti/${c.id}`} className="font-semibold text-gold-text hover:underline">{c.nome}</Link></span>)}. L’accordo e le fatture di questa ragione sociale stanno qui e coprono anche i loro progetti.</p>
      )}
      {nulla && canEdit && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select value={scelto} onChange={e => setScelto(e.target.value)} aria-label="Cliente con cui condivide l’anagrafica fiscale"
            className="max-w-xs rounded-lg border border-border-interactive bg-background px-3 py-2 text-sm text-text-primary">
            <option value="">Stessa ragione sociale di…</option>
            {stato.scelte.map(s => <option key={s.id} value={s.id}>{s.nome}{s.suggerito ? ' · stessa P.IVA o ragione sociale' : ''}</option>)}
          </select>
          <button type="button" disabled={!scelto || pending} onClick={() => esegui(scelto, 'Anagrafica collegata')}
            className="rounded-lg bg-gold px-3 py-2 text-sm font-bold text-on-gold disabled:opacity-50">Collega</button>
          <p className="basis-full text-2xs text-text-tertiary">I campi fiscali vuoti si riempiono da quelli del capofila. Contratti e fatture non si spostano.</p>
        </div>
      )}
    </section>
  )
}
