'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireSalesAccess, requireSalesConfig } from '@/lib/sales-guard'
import { leggiModelli } from '@/lib/sales-modelli'
import { problemiModelli, type Modelli } from '@/lib/sales-messaggi'

/** §505 — i testi pronti e il nome di chi li firma. */
export async function testiFlusso(): Promise<{ modelli: Modelli; mioNome: string }> {
  const { actor } = await requireSalesAccess()
  const [modelli, { data }] = await Promise.all([
    leggiModelli(),
    createAdminClient().from('profiles').select('full_name').eq('id', actor).single(),
  ])
  return { modelli, mioNome: data?.full_name ?? '' }
}

export async function salvaModelli(modelli: Modelli) {
  const actor = await requireSalesConfig()
  const pulito: Modelli = {
    email: { oggetto: String(modelli?.email?.oggetto ?? ''), testo: String(modelli?.email?.testo ?? '') },
    whatsapp: { oggetto: '', testo: String(modelli?.whatsapp?.testo ?? '') },
  }
  const problemi = problemiModelli(pulito)
  if (problemi.length) throw new Error(problemi[0])
  const { error } = await createAdminClient().from('sales_messaggi').upsert(
    (['email', 'whatsapp'] as const).map(chiave => ({ chiave, ...pulito[chiave], updated_by: actor, updated_at: new Date().toISOString() })),
    { onConflict: 'chiave' },
  )
  if (error) throw new Error(['42P01', 'PGRST205'].includes(error.code ?? '') ? 'Testi da attivare: manca la migration sul database' : 'Salvataggio non riuscito')
  revalidatePath('/impostazioni/commerciale')
}
