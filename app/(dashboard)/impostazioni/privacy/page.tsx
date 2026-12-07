import { redirect } from 'next/navigation'
import { getViewer } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { PrivacyAdminClient, type VersioneRiga } from '@/components/privacy/PrivacyAdminClient'
import { DATI_VUOTI, type DatiPrivacy } from '@/lib/privacy'

export const dynamic = 'force-dynamic'

/* §524 — dove si genera e si pubblica l'informativa. Solo il super admin: è un
   atto del titolare. La pagina rilegge il ruolo, e le azioni lo chiedono di nuovo. */
export default async function PrivacyPage() {
  const { user, isSuperAdmin, profile } = await getViewer()
  if (!user || !isSuperAdmin || profile?.is_active === false) redirect('/dashboard')
  const db = createAdminClient()
  const [versioni, consensi, attivi] = await Promise.all([
    db.from('privacy_versions').select('version, informativa, consensi, dati, published_at, created_at').order('version', { ascending: false }),
    db.from('privacy_consents').select('version'),
    db.from('profiles').select('id', { count: 'exact', head: true }).eq('is_active', true),
  ])
  const manca = !!versioni.error
  const accettate: Record<number, number> = {}
  for (const c of (consensi.data ?? []) as { version: number }[]) accettate[c.version] = (accettate[c.version] ?? 0) + 1
  const righe = ((versioni.data ?? []) as unknown as Omit<VersioneRiga, 'accettate'>[]).map(v => ({ ...v, accettate: accettate[v.version] ?? 0 }))
  const ultimiDati = (righe[0]?.dati ?? null) as DatiPrivacy | null
  return <PrivacyAdminClient versioni={righe} attivi={attivi.count ?? 0} manca={manca} datiIniziali={{ ...DATI_VUOTI, ...(ultimiDati ?? {}) }} />
}
