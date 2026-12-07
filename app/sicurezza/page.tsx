import { redirect } from 'next/navigation'
import { getSessionUser } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { politicaValida, type PoliticaMfa } from '@/lib/sicurezza'
import { SicurezzaClient } from '@/components/privacy/SicurezzaClient'

export const dynamic = 'force-dynamic'

/* §525 — il proprio codice a due passaggi: si attiva e si disattiva da qui, da
   qualunque portale. Fuori dai gruppi di ruolo perché serve a tutti. */
export default async function SicurezzaPage({ searchParams }: { searchParams: { obbligatorio?: string } }) {
  const user = await getSessionUser()
  if (!user) redirect('/login')
  const { data } = await createAdminClient().from('security_settings').select('mfa_required').eq('id', true).maybeSingle()
  const politica: PoliticaMfa = politicaValida(data?.mfa_required) ? data!.mfa_required as PoliticaMfa : 'nessuno'
  return <SicurezzaClient obbligatorio={searchParams.obbligatorio === '1'} politica={politica} />
}
