import { createClient } from '@/lib/supabase/server'
import { getSessionUser, getSessionProfile } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { ImpostazioniClient } from '@/components/impostazioni/ImpostazioniClient'
import { SUPER_ADMIN_EMAILS, isAdminRole } from '@/lib/permissions'
import type { Profile, RolePermission, Invitation } from '@/lib/types/database'
import { PROFILE_COLUMNS } from '@/lib/profile-columns'

export const revalidate = 0

export default async function ImpostazioniPage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')
  const supabase = await createClient()

  const profile = await getSessionProfile()
  if (!profile) redirect('/login')

  // §522 — un founder è admin di funzione: restava fuori dalla pagina che governa le persone
  const isAdmin = SUPER_ADMIN_EMAILS.includes(profile.email) || isAdminRole(profile.app_role)
  if (!isAdmin) redirect('/dashboard')

  const [
    { data: profiles },
    { data: permissions },
    { data: invitations },
    { data: clients },
  ] = await Promise.all([
    supabase.from('profiles').select(PROFILE_COLUMNS).order('full_name'),
    supabase.from('role_permissions').select('*').then(r => r.error ? { data: [] } : r),
    supabase.from('invitations').select('*').order('created_at', { ascending: false }).then(r => r.error ? { data: [] } : r),
    supabase.from('clients').select('id,company_name').order('company_name'),
  ])

  return (
    <ImpostazioniClient
      currentProfile={profile as Profile}
      profiles={(profiles ?? []) as Profile[]}
      permissions={(permissions ?? []) as RolePermission[]}
      invitations={(invitations ?? []) as Invitation[]}
      clients={(clients ?? []) as { id: string; company_name: string }[]}
    />
  )
}
