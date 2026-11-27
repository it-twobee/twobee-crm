'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireInternalStaff } from '@/lib/tracking/guards'
import { run } from '@/lib/tracking/action-result'
import { TrackingError } from '@/lib/tracking/errors'
import { seal, open } from '@/lib/tracking/crypto'
import { normalizeUrl, text } from '@/lib/tracking/validate'
import type { ClientLoginRow } from '@/lib/types/database'

function revalidate(clientId: string) {
  revalidatePath(`/clienti/${clientId}`)
  revalidatePath(`/workspace/clienti/${clientId}`)
}

/* ── Accessi ad account (utente + password) ────────────────────────────── */

const LOGIN_COLUMNS = 'id, client_id, service, label, username, url, note, secret_blob, sort, created_at, updated_at'

type LoginDb = Omit<ClientLoginRow, 'has_secret'> & { secret_blob: string | null }

const present = ({ secret_blob, ...r }: LoginDb): ClientLoginRow => ({ ...r, has_secret: !!secret_blob })

export type LoginInput = {
  service?: string; label?: string; username?: string; url?: string; note?: string; sort?: number
  /** assente = non toccare la password; '' = cancellarla */
  secret?: string
}

function sanitizeLogin(input: LoginInput): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if ('service' in input) {
    out.service = text(input.service, 60)
    if (!out.service) throw new TrackingError(400, 'Il servizio è obbligatorio')
  }
  if ('label' in input) out.label = text(input.label, 120)
  if ('username' in input) out.username = text(input.username, 200)
  if ('url' in input) out.url = input.url?.trim() ? normalizeUrl(input.url) : ''
  if ('note' in input) out.note = text(input.note, 2000)
  if ('sort' in input) out.sort = Number.isFinite(input.sort) ? Math.trunc(input.sort!) : 0
  if ('secret' in input) out.secret_blob = input.secret ? seal(input.secret) : null
  return out
}

export async function listLogins(clientId: string) {
  return run(async (): Promise<ClientLoginRow[]> => {
    await requireInternalStaff()
    const { data, error } = await createAdminClient()
      .from('client_logins').select(LOGIN_COLUMNS).eq('client_id', clientId)
      .order('sort').order('created_at')
    if (error) throw new Error(error.message)
    return ((data ?? []) as LoginDb[]).map(present)
  })
}

export async function createLogin(clientId: string, input: LoginInput) {
  return run(async (): Promise<ClientLoginRow> => {
    const { uid } = await requireInternalStaff()
    const row = sanitizeLogin({ service: '', label: '', username: '', url: '', note: '', ...input })
    const { data, error } = await createAdminClient()
      .from('client_logins')
      .insert({ client_id: clientId, ...row, updated_by: uid })
      .select(LOGIN_COLUMNS).single()
    if (error) throw new Error(error.message)
    revalidate(clientId)
    return present(data as LoginDb)
  })
}

export async function updateLogin(clientId: string, id: string, input: LoginInput) {
  return run(async (): Promise<ClientLoginRow> => {
    const { uid } = await requireInternalStaff()
    const row = sanitizeLogin(input)
    if (Object.keys(row).length === 0) throw new TrackingError(400, 'Nessun campo da salvare')
    const { data, error } = await createAdminClient()
      .from('client_logins')
      .update({ ...row, updated_at: new Date().toISOString(), updated_by: uid })
      .eq('id', id).eq('client_id', clientId)
      .select(LOGIN_COLUMNS).maybeSingle()
    if (error) throw new Error(error.message)
    if (!data) throw new TrackingError(404, 'Accesso non trovato')
    revalidate(clientId)
    return present(data as LoginDb)
  })
}

export async function revealLoginSecret(clientId: string, id: string) {
  return run(async (): Promise<string> => {
    await requireInternalStaff()
    const { data, error } = await createAdminClient()
      .from('client_logins').select('secret_blob').eq('id', id).eq('client_id', clientId).maybeSingle()
    if (error) throw new Error(error.message)
    if (!data) throw new TrackingError(404, 'Accesso non trovato')
    if (!data.secret_blob) throw new TrackingError(404, 'Nessuna password salvata')
    return open(data.secret_blob as string)
  })
}

export async function deleteLogin(clientId: string, id: string) {
  return run(async (): Promise<void> => {
    await requireInternalStaff()
    const { error } = await createAdminClient().from('client_logins').delete().eq('id', id).eq('client_id', clientId)
    if (error) throw new Error(error.message)
    revalidate(clientId)
  })
}
