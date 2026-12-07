import { richiediConsenso } from '@/lib/privacy-gate'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { Suspense } from 'react'
import { getViewer } from '@/lib/auth'
import { getSalesAccess, puoInvitareSales } from '@/lib/sales-guard'
import { isPortalRole } from '@/lib/portal/model'
import { isSalesOnly, isSocialOnly } from '@/lib/permissions'
import { Logo } from '@/components/shared/Logo'
import { HeaderActions } from '@/components/shared/HeaderActions'
import { NavMemory } from '@/components/shared/BackLink'
import { PresenceBeat } from '@/components/shared/PresenceBeat'
import { VenditeNav } from '@/components/vendite/VenditeNav'

/**
 * §505 — la sezione Vendite: il commerciale e nient'altro. Stesso CRM dei due
 * portali, con intorno solo quello che serve a lavorarlo. Il gate è qui e nelle
 * azioni; il middleware instrada soltanto.
 */
export default async function VenditeLayout({ children }: { children: React.ReactNode }) {
  const { user, profile, isWorkspace } = await getViewer()
  if (!user) redirect('/login')
  await richiediConsenso(user.id)
  if (isPortalRole(profile)) redirect('/portale')
  if (isSocialOnly(profile?.app_role)) redirect('/smm')
  const solo = isSalesOnly(profile?.app_role)
  const [accesso, puoInvitare] = await Promise.all([getSalesAccess(), puoInvitareSales()])
  // chi ha un altro portale ci torna; chi ha solo questo non può essere rimandato altrove
  // §517 — Vendite è di admin e commerciali; il team con `can_view_deals` lavora dal Commerciale
  if (!solo && accesso?.access !== 'admin') redirect(isWorkspace ? '/workspace' : '/dashboard')

  return (
    <div className="flex flex-col h-[100dvh] bg-background overflow-hidden">
      <header className="h-14 md:h-16 bg-surface border-b border-border flex items-center gap-2 lg:gap-6 px-3 lg:px-6 shrink-0 pt-safe">
        <Link href="/vendite" aria-label="TwoBee — vendite" className="flex items-center gap-2 shrink-0">
          <Logo variant="mark" className="w-6 h-6" priority />
          <span className="hidden lg:block text-sm font-bold text-text-primary font-heading">Vendite</span>
        </Link>
        {accesso && <VenditeNav puoInvitare={puoInvitare} variante="alto" />}
        <div className="flex items-center gap-3 ml-auto">
          {!solo && (
            <Link href={isWorkspace ? '/workspace' : '/dashboard'} className="hidden md:block text-xs text-text-secondary hover:text-text-primary whitespace-nowrap">
              Gestionale
            </Link>
          )}
          <HeaderActions profile={profile} portal="vendite" />
        </div>
      </header>
      <main className="relative flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
        <Suspense fallback={null}><NavMemory /></Suspense>
        <PresenceBeat />
        {accesso ? children : (
          <div className="p-6 max-w-md mx-auto text-center space-y-2">
            <h1 className="text-xl font-semibold text-text-primary">Accesso non attivo</h1>
            <p className="text-sm text-text-secondary">Il tuo account non è abilitato al commerciale. Chiedi a un amministratore di TwoBee di riattivarlo.</p>
          </div>
        )}
      </main>
      {accesso && <VenditeNav puoInvitare={puoInvitare} variante="basso" />}
    </div>
  )
}
