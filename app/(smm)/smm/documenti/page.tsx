import { redirect } from 'next/navigation'
import { getViewer } from '@/lib/auth'
import { isSocialOnly } from '@/lib/permissions'
import { socialClienti } from '@/lib/storage/social-files'
import { DocumentiSocial } from '@/components/smm/DocumentiSocial'

export const dynamic = 'force-dynamic'

/** §536 — i file dei clienti assegnati all'account «solo Social»: legge quelli del team, organizza i propri */
export default async function Page() {
  const { user, profile } = await getViewer()
  if (!user) redirect('/login')
  if (!isSocialOnly(profile?.app_role) || profile?.is_active === false) redirect('/smm')
  return <DocumentiSocial clienti={await socialClienti(user.id)} />
}
