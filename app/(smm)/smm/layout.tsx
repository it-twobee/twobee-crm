import { richiediConsenso } from '@/lib/privacy-gate'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getViewer } from '@/lib/auth'
import { isSocialOnly, sezioneUnica } from '@/lib/permissions'
import { isPortalRole } from '@/lib/portal/model'
import { Logo } from '@/components/shared/Logo'
import { HeaderActions } from '@/components/shared/HeaderActions'

/**
 * §509 — l'accesso «solo Social»: la sezione e nient'altro. Il gate è qui, nelle
 * azioni e nel database; il middleware instrada soltanto.
 */
export default async function SmmLayout({ children }: { children: React.ReactNode }) {
  const { user, profile, isWorkspace } = await getViewer()
  if (!user) redirect('/login')
  await richiediConsenso(user.id)
  if (isPortalRole(profile)) redirect('/portale')
  // chi ha Social dentro il proprio portale ci va, e lì ha tutto il resto
  if (!isSocialOnly(profile?.app_role)) redirect(sezioneUnica(profile?.app_role) ?? (isWorkspace ? '/workspace/social' : '/social'))

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      <header className="flex h-16 shrink-0 items-center gap-2 border-b border-border bg-surface px-4 pt-safe lg:px-6">
        <Logo variant="mark" className="h-6 w-6" priority />
        <nav aria-label="Sezioni" className="flex items-center gap-4 text-sm font-semibold">
          <Link href="/smm" className="font-heading font-bold text-text-primary hover:text-gold-text">Social</Link>
          <Link href="/smm/documenti" className="text-text-secondary hover:text-text-primary">Documenti</Link>
        </nav>
        <div className="ml-auto flex items-center gap-3"><HeaderActions profile={profile} portal="smm" /></div>
      </header>
      <main className="relative flex-1 overflow-y-auto overflow-x-hidden">
        {profile?.is_active === false
          ? <p role="alert" className="p-6 text-center text-sm text-text-secondary">Il tuo accesso non è attivo. Chiedi a un amministratore di TwoBee.</p>
          : children}
      </main>
    </div>
  )
}
