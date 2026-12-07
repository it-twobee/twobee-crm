/**
 * §517 — ciò che è ancora in prova lo vede solo il super admin: la voce di menu
 * si nasconde, ma la barriera è la pagina. Le sezioni segnate qui restano
 * funzionanti per chi le apre con l'indirizzo giusto soltanto se è super admin.
 */
import { redirect } from 'next/navigation'
import { getViewer } from '@/lib/auth'

export async function requireSperimentale(): Promise<void> {
  const { user, isSuperAdmin, profile } = await getViewer()
  if (!user) redirect('/login')
  if (!isSuperAdmin || profile?.is_active === false) redirect('/dashboard')
}
