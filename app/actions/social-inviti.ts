'use server'

import { revalidatePath } from 'next/cache'
import { createActorClient, createAdminClient } from '@/lib/supabase/admin'
import { requireSocialDirezione } from '@/lib/social-ped-server'
import { isStorageUuid } from '@/lib/storage/access'

/**
 * §509 — gli accessi «solo Social»: invito, revoca, spegnimento. Aprire il
 * gestionale a un indirizzo di fuori lo decide la direzione (super admin,
 * founder, admin). Il ruolo è scritto qui e non arriva dal browser.
 */
type Esito<T = object> = ({ ok: true } & T) | { ok: false; errore: string }

function aggiorna() { revalidatePath('/social'); revalidatePath('/workspace/social') }

export async function invitaSmm(email: string): Promise<Esito<{ token: string }>> {
  try {
    const chi = await requireSocialDirezione()
    const indirizzo = String(email ?? '').trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(indirizzo) || indirizzo.length > 200) return { ok: false, errore: 'Email non valida' }
    const { data: esiste } = await createAdminClient().from('profiles').select('id').ilike('email', indirizzo.replace(/[\\%_]/g, '\\$&')).limit(1)
    if (esiste?.length) return { ok: false, errore: 'Questa email ha già un account: se è del team, assegnale i clienti dall’elenco qui sopra.' }
    const db = createActorClient(chi.userId)
    // un invito solo per indirizzo, di qualunque tipo: due link con due accessi sono uno di troppo
    const { data: aperti } = await db.from('invitations').select('id, app_role').eq('email', indirizzo).is('accepted_at', null)
    if (aperti?.some(i => i.app_role !== 'smm')) return { ok: false, errore: 'C’è già un invito aperto per questa email con un altro accesso: revocalo prima.' }
    if (aperti?.length) await db.from('invitations').delete().in('id', aperti.map(i => i.id))
    const { data, error } = await db.from('invitations')
      .insert({ email: indirizzo, app_role: 'smm', invited_by: chi.userId }).select('token').single()
    if (error || !data) return { ok: false, errore: 'Invito non creato. Riprova.' }
    aggiorna()
    return { ok: true, token: data.token as string }
  } catch (e) { return { ok: false, errore: (e as Error).message } }
}

export async function revocaInvitoSmm(id: string): Promise<Esito> {
  try {
    const chi = await requireSocialDirezione()
    if (!isStorageUuid(id)) return { ok: false, errore: 'Richiesta non valida' }
    const { error } = await createActorClient(chi.userId).from('invitations').delete().eq('id', id).eq('app_role', 'smm').is('accepted_at', null)
    if (error) return { ok: false, errore: 'Revoca non riuscita' }
    aggiorna()
    return { ok: true }
  } catch (e) { return { ok: false, errore: (e as Error).message } }
}

export async function attivaSmm(profileId: string, attiva: boolean): Promise<Esito> {
  try {
    const chi = await requireSocialDirezione()
    if (!isStorageUuid(profileId) || typeof attiva !== 'boolean') return { ok: false, errore: 'Richiesta non valida' }
    // solo gli account «solo Social»: da qui non si spegne un collega
    const { data, error } = await createActorClient(chi.userId).from('profiles')
      .update({ is_active: attiva }).eq('id', profileId).eq('app_role', 'smm').select('id')
    if (error || !data?.length) return { ok: false, errore: 'Operazione non riuscita' }
    aggiorna()
    return { ok: true }
  } catch (e) { return { ok: false, errore: (e as Error).message } }
}
