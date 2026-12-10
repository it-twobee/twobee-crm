import { redirect } from 'next/navigation'
import { TrendingUp } from 'lucide-react'
import { getSessionProfile } from '@/lib/auth'
import { PORTAL_STAFF_ROLES } from '@/lib/permissions'
import { leggiGrowth } from '@/lib/growth-load'
import { GrowthClient } from '@/components/growth/GrowthClient'

export const dynamic = 'force-dynamic'

/**
 * §582 — Growth: l'andamento dei lead per lo staff interno. Il perimetro è qui e in `leggiGrowth`:
 * freelance, partner e portale cliente non entrano, e a chi entra non arriva la fase vera del lead.
 */
export default async function GrowthPage() {
  const profile = await getSessionProfile()
  if (!profile) redirect('/login')
  if (profile.is_active === false || !(PORTAL_STAFF_ROLES as readonly string[]).includes(profile.app_role ?? '')) redirect('/workspace')
  const { righe, oggi, errore } = await leggiGrowth()
  return (
    <div className="min-h-full p-4 sm:p-6">
      <header className="mb-5 flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gold-dim"><TrendingUp className="h-5 w-5 text-gold-text" aria-hidden="true" /></span>
        <div>
          <h1 className="font-heading text-2xl font-bold text-text-primary">Growth</h1>
          <p className="text-2xs text-text-tertiary">Quanti lead arrivano, da quale campagna, che aziende sono e quanto dichiarano di fatturare.</p>
        </div>
      </header>
      {errore ? <p role="alert" className="text-warning">{errore}</p> : <GrowthClient righe={righe} oggi={oggi} />}
    </div>
  )
}
