'use server'

import { revalidatePath } from 'next/cache'
import { createActorClient, createAdminClient } from '@/lib/supabase/admin'
import { requireDealAccess, requireSalesAccess } from '@/lib/sales-guard'
import { uuid } from '@/lib/sales'
import { leggiUltime } from '@/lib/sales-ultima'
import { impegniDi, type StatoGoogle } from '@/lib/sales-agenda-load'
import { validaFollowup, type Impegno } from '@/lib/sales-agenda'
import { CAMPI_DERIVATI, type Derivati } from '@/lib/sales-timeline'

/**
 * §439 — i miei impegni, per scegliere quando richiamare qualcuno.
 *
 * Si legge **solo l'agenda di chi chiama**: la domanda è «quando sono libero
 * io», e l'agenda di un collega non c'entra (per quella c'è il calendario, con
 * le sue regole di riservatezza). Le fonti sono cinque e ognuna può mancare
 * senza far cadere le altre — un Google scollegato non deve togliere le ferie:
 *
 *   · Google Calendar, se è collegato (e si dice se non lo è);
 *   · gli eventi del tool (`calendar_events`) che Google non ha;
 *   · i follow-up già fissati su altri lead, dal diario;
 *   · ferie e permessi, dalle due tabelle che `normalize` mette insieme;
 *   · le task in scadenza, come promemoria: non occupano l'orario.
 */

export type { StatoGoogle }

const MAX_GIORNI = 31

function refresh() {
  revalidatePath('/commerciale')
  revalidatePath('/workspace/commerciale')
  revalidatePath('/vendite', 'layout')
}

export async function leggiAgenda(dal: string, al: string): Promise<{ impegni: Impegno[]; google: StatoGoogle }> {
  const { actor } = await requireSalesAccess()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dal) || !/^\d{4}-\d{2}-\d{2}$/.test(al) || al < dal) throw new Error('Intervallo non valido')
  if ((Date.parse(al) - Date.parse(dal)) / 86_400_000 > MAX_GIORNI) throw new Error('Al massimo un mese alla volta')
  return impegniDi(actor, dal, al)
}

async function derivati(dealId: string): Promise<Derivati> {
  const admin = createAdminClient()
  const { data } = await admin.from('deals').select(CAMPI_DERIVATI).eq('id', dealId).single()
  return { ...(data as unknown as Derivati), ultima_voce: (await leggiUltime(admin, [dealId])).get(dealId) ?? null }
}

/**
 * Un follow-up senza Google: sta nel diario del lead, e un quarto d'ora prima
 * lo ricorda la campanella (`sales_promemoria_followup`, ogni cinque minuti).
 */
export async function pianificaFollowup(dealId: string, input: unknown) {
  const { actor } = await requireDealAccess(dealId)
  const v = validaFollowup(input, Date.now())
  if (!v.ok) throw new Error(v.motivo)
  const { error } = await createActorClient(actor).from('deal_activities').insert({
    deal_id: dealId, type: 'followup', stato: 'in_programma', occurred_at: v.valore.inizio,
    duration_min: v.valore.durata, content: v.valore.titolo, has_time: true, created_by: actor,
    is_meeting: v.valore.isMeeting === true,
  })
  if (error) throw new Error(error.code === '42703' ? 'Follow-up da attivare: manca la migration' : 'Non è stato possibile salvare il follow-up')
  refresh()
  return { derivati: await derivati(dealId) }
}

async function followupInterno(id: unknown) {
  uuid(id)
  const { data } = await createAdminClient().from('deal_activities')
    .select('deal_id, type, stato, google_event_id, created_by').eq('id', id).maybeSingle()
  if (!data || data.type !== 'followup') throw new Error('Questo follow-up non c’è più: ricarica la scheda')
  if (data.stato !== 'in_programma') throw new Error('Questo follow-up ha già un esito')
  if (data.google_event_id) throw new Error('È su Google Calendar: si sposta da lì')
  return data as { deal_id: string; created_by: string | null }
}

export async function spostaFollowup(id: string, input: unknown) {
  const f = await followupInterno(id)
  const { actor, access } = await requireDealAccess(f.deal_id)
  if (access !== 'admin' && f.created_by !== actor) throw new Error('Lo sposta chi l’ha fissato, o un amministratore')
  const v = validaFollowup(input, Date.now())
  if (!v.ok) throw new Error(v.motivo)
  const { error } = await createActorClient(actor).from('deal_activities').update({
    occurred_at: v.valore.inizio, duration_min: v.valore.durata, content: v.valore.titolo,
    updated_at: new Date().toISOString(), updated_by: actor,
  }).eq('id', id)
  if (error) throw new Error('Non è stato possibile spostare il follow-up')
  // spostato: il promemoria già mandato era per l'ora vecchia
  await createAdminClient().from('sales_promemoria').delete().eq('activity_id', id)
  refresh()
  return { derivati: await derivati(f.deal_id) }
}

export async function annullaFollowup(id: string) {
  const f = await followupInterno(id)
  const { actor, access } = await requireDealAccess(f.deal_id)
  if (access !== 'admin' && f.created_by !== actor) throw new Error('Lo annulla chi l’ha fissato, o un amministratore')
  const { error } = await createActorClient(actor).from('deal_activities')
    .update({ stato: 'annullata', updated_at: new Date().toISOString(), updated_by: actor }).eq('id', id)
  if (error) throw new Error('Non è stato possibile annullare il follow-up')
  refresh()
  return { derivati: await derivati(f.deal_id) }
}
