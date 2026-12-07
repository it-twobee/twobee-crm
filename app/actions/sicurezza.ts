'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isSuperAdminRaw } from '@/lib/permissions'
import { politicaValida } from '@/lib/sicurezza'

type Esito = { ok: true } | { ok: false; error: string }

/** la politica e l'azzeramento dei codici sono del super admin: si rilegge il ruolo dal database */
async function requireSicurezzaAdmin(): Promise<string> {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) throw new Error('Non autenticato')
  const { data: p } = await sb.from('profiles').select('email, app_role, is_active').eq('id', user.id).single()
  if (!isSuperAdminRaw(p?.email, p?.app_role) || p?.is_active === false) throw new Error('La sicurezza la governa il super admin')
  return user.id
}

export async function impostaPoliticaMfa(politica: string): Promise<Esito> {
  try {
    const uid = await requireSicurezzaAdmin()
    if (!politicaValida(politica)) return { ok: false, error: 'Politica non valida' }
    const { error } = await createAdminClient().from('security_settings')
      .upsert({ id: true, mfa_required: politica, updated_by: uid, updated_at: new Date().toISOString() } as never, { onConflict: 'id' })
    if (error) return { ok: false, error: error.code === '42P01' ? 'Sicurezza da attivare: manca la migration sul database' : 'Salvataggio non riuscito' }
    revalidatePath('/impostazioni/sicurezza')
    return { ok: true }
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : 'Errore' } }
}

/** chi ha perso il telefono: si cancellano i suoi fattori, e al prossimo accesso entra con la sola password (o deve riattivarlo) */
export async function azzeraDoppioCodice(profileId: string): Promise<Esito> {
  try {
    await requireSicurezzaAdmin()
    if (!/^[0-9a-f-]{36}$/i.test(profileId)) return { ok: false, error: 'Persona non valida' }
    const admin = createAdminClient()
    const { data, error } = await admin.auth.admin.mfa.listFactors({ userId: profileId })
    if (error) return { ok: false, error: 'Lettura dei codici non riuscita' }
    for (const f of data?.factors ?? []) {
      const r = await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: profileId })
      if (r.error) return { ok: false, error: 'Azzeramento non riuscito' }
    }
    revalidatePath('/impostazioni/sicurezza')
    return { ok: true }
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : 'Errore' } }
}
