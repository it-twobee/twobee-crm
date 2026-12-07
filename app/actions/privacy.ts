'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isSuperAdminRaw } from '@/lib/permissions'
import { consensiMancanti, consensiValidi, problemiDati, type Consenso, type DatiPrivacy } from '@/lib/privacy'
import { requireUtenteAttivo, versionePubblicata } from '@/lib/privacy-server'

type Esito = { ok: true; version?: number } | { ok: false; error: string }

/** scrivere e pubblicare l'informativa è del super admin: è un atto del titolare */
async function requirePrivacyAdmin(): Promise<string> {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) throw new Error('Non autenticato')
  const { data: p } = await sb.from('profiles').select('email, app_role, is_active').eq('id', user.id).single()
  if (!isSuperAdminRaw(p?.email, p?.app_role) || p?.is_active === false) throw new Error('L’informativa la scrive e la pubblica il super admin')
  return user.id
}

/** salva una bozza come versione nuova (non pubblicata) */
export async function salvaBozzaPrivacy(input: { informativa: string; consensi: Consenso[]; dati: DatiPrivacy }): Promise<Esito> {
  try {
    const uid = await requirePrivacyAdmin()
    const testo = String(input?.informativa ?? '').trim()
    if (testo.length < 200 || testo.length > 40000) return { ok: false, error: 'L’informativa deve essere fra 200 e 40.000 caratteri' }
    if (!consensiValidi(input.consensi)) return { ok: false, error: 'I consensi non sono validi' }
    if (!input.consensi.some(c => c.obbligatorio)) return { ok: false, error: 'Serve almeno un consenso obbligatorio: la presa visione dell’informativa' }
    if (problemiDati(input.dati).length) return { ok: false, error: `Mancano ${problemiDati(input.dati).join(', ')}` }
    const db = createAdminClient()
    const { data: ultima } = await db.from('privacy_versions').select('version').order('version', { ascending: false }).limit(1).maybeSingle()
    const version = ((ultima as { version: number } | null)?.version ?? 0) + 1
    const { error } = await db.from('privacy_versions').insert({ version, informativa: testo, consensi: input.consensi, dati: input.dati, created_by: uid } as never)
    if (error) return { ok: false, error: error.code === '42P01' ? 'Privacy da attivare: manca la migration sul database' : 'Salvataggio non riuscito' }
    revalidatePath('/impostazioni/privacy')
    return { ok: true, version }
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : 'Errore' } }
}

/** pubblica: da qui tutti devono accettare questa versione al prossimo accesso */
export async function pubblicaPrivacy(version: number): Promise<Esito> {
  try {
    await requirePrivacyAdmin()
    if (!Number.isInteger(version) || version < 1) return { ok: false, error: 'Versione non valida' }
    const { error } = await createAdminClient().from('privacy_versions').update({ published_at: new Date().toISOString() } as never).eq('version', version).is('published_at', null)
    if (error) return { ok: false, error: 'Pubblicazione non riuscita' }
    revalidatePath('/impostazioni/privacy')
    return { ok: true, version }
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : 'Errore' } }
}

/** chi accede registra la sua accettazione della versione in vigore */
export async function accettaPrivacy(version: number, accettati: string[]): Promise<Esito> {
  let uid: string
  try { uid = await requireUtenteAttivo() } catch (e) { return { ok: false, error: e instanceof Error ? e.message : 'Errore' } }
  const v = await versionePubblicata()
  if (!v || v.version !== version) return { ok: false, error: 'L’informativa è stata aggiornata: ricarica la pagina' }
  const scelti = Array.isArray(accettati) ? accettati.filter(k => typeof k === 'string' && v.consensi.some(c => c.key === k)) : []
  if (consensiMancanti(v.consensi, scelti).length) return { ok: false, error: 'Per proseguire serve la presa visione dell’informativa' }
  const { error } = await createAdminClient().from('privacy_consents')
    .upsert({ profile_id: uid, version, accepted: scelti, accepted_at: new Date().toISOString() } as never, { onConflict: 'profile_id,version' })
  if (error) return { ok: false, error: 'Registrazione non riuscita' }
  return { ok: true, version }
}
