import { redirect } from 'next/navigation'
import { getSessionProfile } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { INTERNAL_COARSE_ROLES } from '@/lib/permissions'
import { CalendarioClient } from './CalendarioClient'

/**
 * §517 — il calendario di chi ha una sezione sola. Vendite: la propria agenda,
 * le proprie task e milestone. Social: in più gli impegni del team, mai in
 * chiaro (l'API risponde «Occupato»), e può fissare riunioni dalla propria agenda.
 */
export async function PaginaCalendarioSolo({ base }: { base: '/smm' | '/vendite' }) {
  const me = await getSessionProfile()
  if (!me) redirect('/login')
  const db = createAdminClient()
  // il Social vede gli impegni del team (sempre «Occupato») per fissare riunioni; Vendite solo i propri
  const { data } = base === '/smm'
    ? await db.from('profiles').select('id, full_name, avatar_url, avatar_color').eq('is_active', true)
        .in('role', INTERNAL_COARSE_ROLES as unknown as string[]).order('full_name')
    : await db.from('profiles').select('id, full_name, avatar_url, avatar_color').eq('id', me.id)
  const persone = (data ?? []) as { id: string; full_name: string; avatar_url: string | null; avatar_color: string | null }[]
  if (!persone.some(p => p.id === me.id)) {
    const { data: io } = await db.from('profiles').select('id, full_name, avatar_url, avatar_color').eq('id', me.id).single()
    if (io) persone.unshift(io as typeof persone[number])
  }
  return (
    <CalendarioClient
      isGoogleConnected={Boolean(me.google_connected)}
      localMeetings={[]}
      profiles={persone}
      currentUserId={me.id}
      base={base}
    />
  )
}
