import { redirect } from 'next/navigation'
import { getViewer } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { politicaValida, type PoliticaMfa } from '@/lib/sicurezza'
import { SicurezzaAdminClient, type PersonaSicurezza } from '@/components/privacy/SicurezzaAdminClient'

export const dynamic = 'force-dynamic'

/* §525 — la politica del codice a due passaggi e chi lo ha attivo. Super admin. */
export default async function SicurezzaAdminPage() {
  const { user, isSuperAdmin, profile } = await getViewer()
  if (!user || !isSuperAdmin || profile?.is_active === false) redirect('/dashboard')
  const db = createAdminClient()
  const [{ data: imp, error }, { data: profili }] = await Promise.all([
    db.from('security_settings').select('mfa_required').eq('id', true).maybeSingle(),
    db.from('profiles').select('id, full_name, email, app_role, is_active').eq('is_active', true).order('full_name'),
  ])
  const persone: PersonaSicurezza[] = await Promise.all(((profili ?? []) as { id: string; full_name: string | null; email: string; app_role: string | null }[]).map(async p => {
    const r = await db.auth.admin.mfa.listFactors({ userId: p.id })
    return { id: p.id, nome: p.full_name || p.email, email: p.email, ruolo: p.app_role ?? '', attivo: (r.data?.factors ?? []).some(f => f.factor_type === 'totp' && f.status === 'verified') }
  }))
  const politica: PoliticaMfa = politicaValida(imp?.mfa_required) ? imp!.mfa_required as PoliticaMfa : 'nessuno'
  return <SicurezzaAdminClient politica={politica} persone={persone} manca={!!error} />
}
