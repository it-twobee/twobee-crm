import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import type { Consenso } from '@/lib/privacy'

export type VersionePubblicata = { version: number; informativa: string; consensi: Consenso[] }

/** l'ultima versione **pubblicata**; `null` se non ce n'è (o la migration manca): nessun consenso da chiedere */
export async function versionePubblicata(): Promise<VersionePubblicata | null> {
  const { data, error } = await createAdminClient().from('privacy_versions')
    .select('version, informativa, consensi').not('published_at', 'is', null).order('version', { ascending: false }).limit(1).maybeSingle()
  if (error || !data) return null
  return data as unknown as VersionePubblicata
}

/** chi non ha ancora accettato la versione in vigore */
export async function consensoDaChiedere(profileId: string): Promise<VersionePubblicata | null> {
  const v = await versionePubblicata()
  if (!v) return null
  const { data, error } = await createAdminClient().from('privacy_consents')
    .select('version').eq('profile_id', profileId).eq('version', v.version).maybeSingle()
  if (error) return null
  return data ? null : v
}

/**
 * §524 — chi registra la **propria** accettazione: una persona con un account
 * attivo. Non è un permesso di ruolo — vale per chiunque abbia accesso, clienti
 * del portale compresi — ma la sessione e lo stato dell'account si rileggono dal
 * database, e la riga si scrive solo sull'id di chi chiama.
 */
export async function requireUtenteAttivo(): Promise<string> {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) throw new Error('Non autenticato')
  const { data: p } = await sb.from('profiles').select('is_active').eq('id', user.id).maybeSingle()
  if (!p || p.is_active === false) throw new Error('Account non attivo')
  return user.id
}
