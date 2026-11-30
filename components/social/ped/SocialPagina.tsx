import { redirect } from 'next/navigation'
import { caricaSocial, chiSocial } from '@/lib/social-ped-server'
import { SocialApp, type BaseSocial, type Stato } from './SocialApp'

/* §508 — la pagina, uguale nei due portali: cambia solo dove si torna. */
export async function SocialPagina({ base, searchParams }: { base: BaseSocial; searchParams: Record<string, string | string[] | undefined> }) {
  const chi = await chiSocial()
  // `/smm` non rimanda a sé stesso: l'accesso negato lo dice il suo layout
  if (!chi) redirect(base === '/workspace' ? '/workspace' : '/dashboard')
  const r = await caricaSocial(chi)
  if (!r.ok) {
    return (
      <div className="space-y-2 p-6">
        <h1 className="font-heading text-2xl font-bold text-text-primary">Social</h1>
        <p role="alert" className="text-sm text-warning">{r.errore}</p>
        {r.daAttivare && <p className="text-sm text-text-secondary">I dati del calendario precedente non sono stati toccati.</p>}
      </div>
    )
  }
  const iniziale = Object.fromEntries(Object.entries(searchParams).filter(([, v]) => typeof v === 'string')) as Partial<Stato>
  return <SocialApp dati={r.dati} base={base} iniziale={iniziale} />
}
