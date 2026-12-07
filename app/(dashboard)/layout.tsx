import { richiediConsenso } from '@/lib/privacy-gate'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { getViewer } from '@/lib/auth'
import { Sidebar } from '@/components/shared/Sidebar'
import { Header } from '@/components/shared/Header'
import { AssistantLauncher } from '@/components/ai/AssistantLauncher'
import type { Profile } from '@/lib/types/database'
import { Suspense } from 'react'
import { NavMemory } from '@/components/shared/BackLink'
import { PresenceBeat } from '@/components/shared/PresenceBeat'
import { isPortalRole } from '@/lib/portal/model'
import { sezioneUnica } from '@/lib/permissions'
import { ProfiloIncompleto } from '@/components/shared/ProfiloIncompleto'

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  // Identità e profilo in una lettura sola, riusata dalla pagina figlia.
  // `select('*')` portava anche monthly_cost fino all'Header, che è un client
  // component: il costo di una risorsa finiva nel browser di chi apriva il tool.
  const { user, profile, isWorkspace } = await getViewer()
  if (!user) redirect('/login')
  if (!profile) redirect('/login?profilo=1')
  if (profile.is_active === false) redirect('/login?attesa=1')
  await richiediConsenso(user.id)
  if (isPortalRole(profile)) redirect('/portale')
  const casa = sezioneUnica(profile?.app_role)
  if (casa) redirect(casa)

  // Il gate non sta solo nel middleware: lì il ruolo è tenuto in memoria per
  // mezzo minuto, qui si rilegge dal database a ogni caricamento. Chi viene
  // retrocesso a workspace non entra nel tool admin nemmeno in quella finestra.
  // Il proprio profilo resta raggiungibile: è l'unica pagina di questo gruppo
  // che la sidebar del workspace linka, e il middleware la lascia passare.
  const pathname = (await headers()).get('x-pathname') ?? ''
  if (isWorkspace && pathname !== '/impostazioni/profilo') redirect('/workspace')
  await richiediConsenso(user.id)

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <Header profile={profile as Profile | null} />
        {/* relative: gli input sr-only (absolute) si ancorano qui, non al body — altrimenti allungano la pagina (§451) */}
        <main className="relative flex-1 overflow-y-auto overflow-x-hidden">
          <Suspense fallback={null}><NavMemory /></Suspense>
          <PresenceBeat />
          <ProfiloIncompleto profile={profile} href="/impostazioni/profilo" />
          {children}
        </main>
      </div>
      <AssistantLauncher surface="dashboard" userName={(profile as Profile | null)?.full_name ?? null} />
    </div>
  )
}
