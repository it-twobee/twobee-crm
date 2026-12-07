'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { faCiclo } from '@/lib/org-chart'

async function assertAdmin() {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) throw new Error('Non autenticato')
  const { data: profile } = await sb.from('profiles').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') throw new Error('Permesso negato')
}

export async function createOrgUnit(name: string, color: string, position: number, parentId: string | null = null) {
  await assertAdmin()
  const { data, error } = await createAdminClient()
    .from('org_units').insert({ name, color, position, parent_id: parentId }).select().single()
  if (error) throw new Error(error.message)
  revalidatePath('/hr')
  return data
}

export async function updateOrgUnit(id: string, updates: {
  name?: string; color?: string; responsibilities?: string | null; lead_id?: string | null
  parent_id?: string | null; pos_x?: number | null; pos_y?: number | null
}) {
  await assertAdmin()
  const db = createAdminClient()
  // §521 — il grafico non gira su sé stesso: il controllo sta qui, non nel disegno
  if (updates.parent_id) {
    const { data: tutte } = await db.from('org_units').select('id, parent_id')
    if (faCiclo((tutte ?? []) as { id: string; parent_id: string | null }[], id, updates.parent_id)) throw new Error('Un’unità non può dipendere da una delle sue dipendenti')
  }
  for (const k of ['pos_x', 'pos_y'] as const) {
    const v = updates[k]
    if (v != null && (!Number.isFinite(v) || Math.abs(v) > 20000)) throw new Error('Posizione non valida')
  }
  const { error } = await db.from('org_units').update(updates).eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/hr')
}

export async function deleteOrgUnit(id: string) {
  await assertAdmin()
  await createAdminClient().from('org_units').delete().eq('id', id)
  revalidatePath('/hr')
}

export async function addOrgMember(unitId: string, profileId: string, roleInUnit: string | null) {
  await assertAdmin()
  const { data, error } = await createAdminClient()
    .from('org_members')
    .upsert({ unit_id: unitId, profile_id: profileId, role_in_unit: roleInUnit }, { onConflict: 'unit_id,profile_id' })
    .select().single()
  if (error) throw new Error(error.message)
  revalidatePath('/hr')
  return data
}

export async function removeOrgMember(id: string) {
  await assertAdmin()
  await createAdminClient().from('org_members').delete().eq('id', id)
  revalidatePath('/hr')
}
