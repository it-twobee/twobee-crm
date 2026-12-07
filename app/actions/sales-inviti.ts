'use server'

import { revalidatePath } from 'next/cache'
import { createActorClient, createAdminClient } from '@/lib/supabase/admin'
import { requireSalesInvite } from '@/lib/sales-guard'
import { uuid } from '@/lib/sales'

/**
 * §505 — l'invito alla sola sezione commerciale. Il ruolo è scritto qui e non
 * arriva dal browser; cosa vede l'invitato viaggia con l'invito e diventa un
 * permesso quando accetta (`/api/invite/accept`).
 */
export async function invitaCommerciale(email: string, vedeTutti: boolean): Promise<{ token: string }> {
  const { actor } = await requireSalesInvite()
  const indirizzo = String(email ?? '').trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(indirizzo) || indirizzo.length > 200) throw new Error('Email non valida')
  const db = createActorClient(actor)
  const { data: esiste } = await createAdminClient().from('profiles').select('id').ilike('email', indirizzo.replace(/[\\%_]/g, '\\$&')).limit(1)
  if (esiste?.length) throw new Error('Questa email ha già un account: abilitala dall’elenco «Chi lavora i lead»')

  // un invito aperto per la stessa email si sostituisce: due link validi con due perimetri sono uno di troppo
  await db.from('invitations').delete().eq('email', indirizzo).eq('app_role', 'commerciale').is('accepted_at', null)
  const { data, error } = await db.from('invitations')
    .insert({ email: indirizzo, app_role: 'commerciale', invited_by: actor, vede_tutti_lead: vedeTutti === true })
    .select('token').single()
  if (error || !data) {
    throw new Error(['42703', 'PGRST204'].includes(error?.code ?? '') ? 'Inviti da attivare: manca la migration sul database' : 'Invito non creato')
  }
  revalidatePath('/impostazioni/commerciale')
  revalidatePath('/vendite/inviti')
  return { token: data.token as string }
}

export async function revocaInvitoCommerciale(id: string) {
  const { actor } = await requireSalesInvite()
  uuid(id)
  const { error } = await createActorClient(actor).from('invitations')
    .delete().eq('id', id).eq('app_role', 'commerciale').is('accepted_at', null)
  if (error) throw new Error('Revoca non riuscita')
  revalidatePath('/impostazioni/commerciale')
  revalidatePath('/vendite/inviti')
}
