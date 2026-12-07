'use server'

import { revalidatePath } from 'next/cache'
import { createActorClient } from '@/lib/supabase/admin'
import { requireDealAccess } from '@/lib/sales-guard'
import { leggiFasi, leggiMotiviPerso } from '@/lib/sales-fasi'
import { faseConRuolo } from '@/lib/sales-stages'

/**
 * §567 — chiudere un lead come perso, dicendo perché.
 *
 * Il motivo è uno dell'elenco (`sales_motivi_perso`, governato da /impostazioni/commerciale) o scritto a mano.
 * Quello a mano non crea un motivo nuovo — un elenco che cresce a ogni lead diventa quaranta grafie di
 * «prezzo» e rende inservibile il grafico dei persi (§428): il lead prende il motivo «Altro» e il testo
 * va nel diario, dove chi riprende la riga lo legge.
 */
export async function chiudiComePerso(dealId: string, input: unknown) {
  const { actor } = await requireDealAccess(dealId)
  const v = (input ?? {}) as { motivo?: unknown; testo?: unknown }
  const testo = typeof v.testo === 'string' ? v.testo.trim() : ''
  if (testo.length > 500) throw new Error('Il motivo può essere lungo al massimo 500 caratteri')
  const [fasi, motivi] = await Promise.all([leggiFasi(), leggiMotiviPerso()])
  let chiave = typeof v.motivo === 'string' ? v.motivo : ''
  if (chiave && !motivi.some(m => m.chiave === chiave)) throw new Error('Motivo non valido')
  if (!chiave && testo) chiave = motivi.find(m => m.chiave === 'altro')?.chiave ?? ''
  if (!chiave) throw new Error('Scegli un motivo o scrivilo')
  const perso = faseConRuolo(fasi, 'perso')
  if (!perso) throw new Error('Nelle impostazioni non c’è una fase «perso»')

  const db = createActorClient(actor)
  const { error } = await db.from('deals').update({ stage: perso.chiave, motivo_perso: chiave, updated_at: new Date().toISOString() }).eq('id', dealId)
  if (error) throw new Error('Non è stato possibile chiudere il lead')
  const etichetta = motivi.find(m => m.chiave === chiave)?.etichetta ?? chiave
  const { error: e2 } = await db.from('deal_activities').insert({
    deal_id: dealId, type: 'nota', stato: 'fatta', occurred_at: new Date().toISOString(), has_time: true, created_by: actor,
    content: `Segnato come perso · ${etichetta}${testo ? `: ${testo}` : ''}`,
  })
  revalidatePath('/commerciale'); revalidatePath('/workspace/commerciale'); revalidatePath('/vendite', 'layout')
  return { fase: perso.chiave, scritto: !e2 }
}
