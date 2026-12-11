import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { socialClienti } from '@/lib/storage/social-files'

/**
 * §583 — i clienti che si possono legare a un evento di calendario (uno shooting). L'account «solo Social»
 * vede i suoi clienti assegnati; manager e admin quelli visibili al team (mai i nascosti, mai i persi).
 * Gli altri non scelgono il cliente: il campo non compare.
 */
export async function clientiPerEvento(userId: string, appRole: string | null | undefined): Promise<{ id: string; nome: string }[] | undefined> {
  if (appRole === 'smm') return (await socialClienti(userId)).map(c => ({ id: c.id, nome: c.company_name }))
  if (!['manager', 'super_admin', 'founder', 'admin'].includes(appRole ?? '')) return undefined
  const { data } = await createAdminClient().from('clients').select('id, company_name, display_name')
    .eq('workspace_hidden', false).not('client_label', 'in', '(perso,lead)').order('company_name')
  return (data ?? []).map(c => ({ id: c.id as string, nome: ((c.display_name as string | null) || c.company_name) as string }))
}
