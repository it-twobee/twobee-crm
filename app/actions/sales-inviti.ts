'use server'

import { revalidatePath } from 'next/cache'
import { createActorClient, createAdminClient } from '@/lib/supabase/admin'
import { requireSalesConfig, requireSalesInvite } from '@/lib/sales-guard'
import { uuid } from '@/lib/sales'
import { randomBytes } from 'crypto'
import { emailSegnaposto } from '@/lib/sales-link-libero'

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

/** un link da mandare a chiunque: l'email la scrive chi lo apre, e l'accesso lo approva un admin */
export async function creaLinkLibero(vedeTutti: boolean): Promise<{ token: string }> {
  const { actor } = await requireSalesInvite()
  const { data, error } = await createActorClient(actor).from('invitations')
    .insert({ email: emailSegnaposto(randomBytes(6).toString('hex')), app_role: 'commerciale', invited_by: actor, vede_tutti_lead: vedeTutti === true })
    .select('token').single()
  if (error || !data) throw new Error(['42703', 'PGRST204'].includes(error?.code ?? '') ? 'Inviti da attivare: manca la migration sul database' : 'Link non creato')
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

/**
 * Chi si registra dal link entra come «commerciale» ma inattivo: l'admin (o il manager vendite)
 * lo approva qui. Si tocca solo un profilo commerciale con una richiesta aperta, mai un altro account.
 */
async function richiesta(id: string) {
  const { actor } = await requireSalesInvite()
  uuid(id)
  const db = createAdminClient()
  const { data: inv } = await db.from('invitations').select('id, email')
    .eq('id', id).eq('app_role', 'commerciale').not('accepted_at', 'is', null).maybeSingle()
  if (!inv) throw new Error('Richiesta non trovata')
  const { data: p } = await db.from('profiles').select('id, is_active')
    .eq('app_role', 'commerciale').ilike('email', String(inv.email).replace(/[\\%_]/g, '\\$&')).maybeSingle()
  if (!p || p.is_active !== false) throw new Error('Questa richiesta non è più in attesa')
  return { db, actor, invito: inv.id as string, profilo: p.id as string }
}

/* rispondono, non lanciano (§420): in produzione Next nasconde il messaggio di un throw */
export type EsitoRichiesta = { ok: true } | { ok: false; errore: string }

export async function approvaCommerciale(id: string): Promise<EsitoRichiesta> {
  try {
    const { db, invito, profilo } = await richiesta(id)
    const { error } = await db.from('profiles').update({ is_active: true }).eq('id', profilo).eq('app_role', 'commerciale')
    if (error) throw new Error(`Approvazione non riuscita: ${error.message}`)
    await db.from('invitations').delete().eq('id', invito)
    revalidatePath('/vendite/inviti'); revalidatePath('/impostazioni/commerciale')
    return { ok: true }
  } catch (e) {
    console.error('[richiesta commerciale]', e)
    return { ok: false, errore: (e as Error).message }
  }
}

export async function rifiutaCommerciale(id: string): Promise<EsitoRichiesta> {
  try {
    const { actor } = await requireSalesInvite()
    const { invito, profilo } = await richiesta(id)
    // con l'attore (§420): la cancellazione di un profilo scrive in cronologia e senza `x-actor-id` si ferma
    const db = createActorClient(actor)
    const { error } = await db.from('profiles').delete().eq('id', profilo).eq('app_role', 'commerciale').eq('is_active', false)
    if (error) throw new Error(`Richiesta non eliminata: ${error.message}`)
    const { error: accesso } = await db.auth.admin.deleteUser(profilo)
    if (accesso && !/not.?found/i.test(accesso.message)) throw new Error(`Profilo eliminato ma l’accesso è rimasto: ${accesso.message}`)
    await db.from('invitations').delete().eq('id', invito)
    revalidatePath('/vendite/inviti'); revalidatePath('/impostazioni/commerciale')
    return { ok: true }
  } catch (e) {
    console.error('[richiesta commerciale]', e)
    return { ok: false, errore: (e as Error).message }
  }
}

/** accesso di un account «solo Commerciale»: spento non entra, acceso sì. Lo decide l'admin, e mai su un altro ruolo */
export async function setCommercialeAttivo(profileId: string, attivo: boolean) {
  const actor = await requireSalesConfig()
  uuid(profileId)
  if (typeof attivo !== 'boolean') throw new Error('Richiesta non valida')
  if (profileId === actor) throw new Error('Non puoi spegnere il tuo accesso')
  const db = createAdminClient()
  const { data: p } = await db.from('profiles').select('app_role').eq('id', profileId).maybeSingle()
  if (!p || p.app_role !== 'commerciale') throw new Error('Vale solo per gli account «solo Commerciale»')
  const { error } = await db.from('profiles').update({ is_active: attivo }).eq('id', profileId).eq('app_role', 'commerciale')
  if (error) throw new Error('Operazione non riuscita')
  revalidatePath('/vendite/inviti'); revalidatePath('/impostazioni/commerciale')
}
