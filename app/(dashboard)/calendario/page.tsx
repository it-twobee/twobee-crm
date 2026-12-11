import { createClient } from '@/lib/supabase/server'
import { getSessionUser, getSessionProfile } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { clientiPerEvento } from '@/lib/calendario-clienti'
import { puoInvitareEsterni } from '@/lib/calendario-esterni'
import { CalendarioClient } from '@/components/calendario/CalendarioClient'
import type { Profile } from '@/lib/types/database'
import { INTERNAL_COARSE_ROLES } from '@/lib/permissions'

export const revalidate = 0

export default async function CalendarioPage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')
  const supabase = await createClient()

  // Verità unica: profiles.google_connected (i token stanno in google_credentials).
  // Niente fallback al metadata: darebbe "connesso" a chi ha token vecchi lì ma
  // nessuna credenziale valida, e il calendario non sincronizzerebbe.
  const meProfile = await getSessionProfile()
  const isGoogleConnected = Boolean(meProfile?.google_connected)

  const [meetingsRes, profilesRes] = await Promise.all([
    supabase.from('meetings')
      .select('id, title, meeting_date, duration_minutes, description')
      .gte('meeting_date', new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1).toISOString())
      .order('meeting_date'),
    /* §409 — i colleghi sono lo staff interno: un account del portale cliente
       non ha un calendario da mostrare al team, e il filtro sta nella query */
    supabase.from('profiles').select('id, full_name, avatar_url, avatar_color').eq('is_active', true)
      .in('role', INTERNAL_COARSE_ROLES as unknown as string[]).order('full_name'),
  ])

  const clienti = await clientiPerEvento(user.id, meProfile?.app_role)
  return (
    <CalendarioClient
      isGoogleConnected={isGoogleConnected}
      localMeetings={meetingsRes.data ?? []}
      profiles={(profilesRes.data ?? []) as unknown as Pick<Profile, 'id' | 'full_name' | 'avatar_url' | 'avatar_color'>[]}
      currentUserId={user.id}
      base=""
    />
  )
}
