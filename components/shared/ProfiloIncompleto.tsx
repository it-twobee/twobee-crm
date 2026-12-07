import Link from 'next/link'
import { UserCog } from 'lucide-react'
import { datiMancanti, type ProfiloMinimo } from '@/lib/profilo-completo'

/** §520 — il promemoria sopra ogni pagina finché mancano nome e cognome o il telefono */
export function ProfiloIncompleto({ profile, href }: { profile: ProfiloMinimo | null; href: string }) {
  const mancano = datiMancanti(profile)
  if (!mancano.length) return null
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 border-b border-warning/40 bg-warning-dim px-4 py-2 text-sm text-text-primary sm:px-6">
      <UserCog className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
      <span className="min-w-0 flex-1">Completa il tuo profilo: mancano <strong>{mancano.join(' e ')}</strong>.</span>
      <Link href={href} className="shrink-0 rounded-lg bg-gold px-3 py-1 text-xs font-bold text-on-gold">Completa</Link>
    </div>
  )
}
