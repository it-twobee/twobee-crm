'use server'

import { createHash } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { createActorClient, createAdminClient } from '@/lib/supabase/admin'
import { requireDealAccess, requireSalesAccess } from '@/lib/sales-guard'
import { personalGoogleCalendar } from '@/lib/google-calendar'
import { impegniDi, type StatoGoogle } from '@/lib/sales-agenda-load'
import { addDays } from '@/lib/leave-calendar'
import { giornoEOraRoma } from '@/lib/sales-timeline'
import { conflittoOspiti, DURATE_AUDIT, OSPITI_AUDIT_EMAIL, type Ospite } from '@/lib/sales-audit'
import type { Impegno } from '@/lib/sales-agenda'

/**
 * L'audit gratuito si fissa sull'agenda di chi lo tiene, non su quella di chi lo vende (§567).
 *
 * Il commerciale vede **solo quando** i due ospiti sono liberi — mai i titoli dei loro impegni: ogni
 * impegno esce come «Occupato». La prenotazione ricontrolla la disponibilità sul server (due commerciali
 * che scelgono la stessa fascia nello stesso momento: passa il primo) e scrive l'evento sul Google
 * Calendar di **ciascun ospite**, più il follow-up nel diario del lead.
 */

const MAX_GIORNI = 21

async function ospiti(): Promise<(Ospite & { email: string })[]> {
  const { data } = await createAdminClient().from('profiles').select('id, full_name, email, is_active')
    .in('email', [...OSPITI_AUDIT_EMAIL])
  const rows = (data ?? []) as { id: string; full_name: string | null; email: string; is_active: boolean | null }[]
  return OSPITI_AUDIT_EMAIL.flatMap(e => {
    const r = rows.find(x => x.email.toLowerCase() === e && x.is_active !== false)
    return r ? [{ id: r.id, nome: (r.full_name ?? e).split(' ')[0], email: e }] : []
  })
}

async function leggi(dal: string, al: string) {
  const hosts = await ospiti()
  const impegni: Record<string, Impegno[]> = {}
  const google: Record<string, StatoGoogle> = {}
  await Promise.all(hosts.map(async h => {
    const r = await impegniDi(h.id, dal, al)
    google[h.id] = r.google
    // il commerciale non deve leggere i titoli: solo l'orario occupato
    impegni[h.id] = r.impegni.filter(i => i.occupa && !i.tuttoIlGiorno || i.tipo === 'ferie')
      .map(i => ({ ...i, titolo: 'Occupato' }))
  }))
  return { hosts, impegni, google }
}

export async function leggiDisponibilitaAudit(dal: string, al: string) {
  await requireSalesAccess()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dal) || !/^\d{4}-\d{2}-\d{2}$/.test(al) || al < dal) throw new Error('Intervallo non valido')
  if ((Date.parse(al) - Date.parse(dal)) / 86_400_000 > MAX_GIORNI) throw new Error('Al massimo tre settimane alla volta')
  const { hosts, impegni, google } = await leggi(dal, al)
  return { ospiti: hosts.map(({ id, nome }) => ({ id, nome })), impegni, google }
}

export async function fissaAudit(dealId: string, input: unknown) {
  const { actor } = await requireDealAccess(dealId)
  const v = (input ?? {}) as { inizio?: unknown; durata?: unknown; richiesta?: unknown; note?: unknown }
  const ms = typeof v.inizio === 'string' ? Date.parse(v.inizio) : NaN
  if (!Number.isFinite(ms)) throw new Error('Scegli giorno e ora')
  const durata = Number(v.durata)
  if (!(DURATE_AUDIT as readonly number[]).includes(durata)) throw new Error('Durata non valida')
  if (typeof v.richiesta !== 'string' || v.richiesta.length < 8) throw new Error('Richiesta non valida')
  const note = typeof v.note === 'string' ? v.note.trim().slice(0, 500) : ''

  const admin = createAdminClient()
  const { data: deal } = await admin.from('deals').select('company_name, contact_name, contact_email, contact_phone').eq('id', dealId).single()
  if (!deal) throw new Error('Lead non trovato')

  const giorno = giornoEOraRoma(ms).giorno
  const { hosts, impegni } = await leggi(giorno, addDays(giorno, 1))
  if (hosts.length < OSPITI_AUDIT_EMAIL.length) throw new Error('Non trovo i due ospiti dell’audit: controlla i profili')
  const problema = conflittoOspiti(ms, durata, hosts, new Map(Object.entries(impegni)), Date.now())
  if (problema) throw new Error(problema)

  const titolo = `Audit gratuito · ${deal.company_name}`
  const descrizione = [
    `Lead: ${deal.company_name}`,
    deal.contact_name ? `Referente: ${deal.contact_name}` : '',
    deal.contact_phone ? `Telefono: ${deal.contact_phone}` : '',
    deal.contact_email ? `Email: ${deal.contact_email}` : '',
    note ? `Note del commerciale: ${note}` : '',
  ].filter(Boolean).join('\n')
  const fine = new Date(ms + durata * 60_000).toISOString()
  const inizio = new Date(ms).toISOString()

  // un evento per ospite, con id deterministico: un doppio clic non lo duplica
  const esiti = await Promise.all(hosts.map(async h => {
    try {
      const cal = await personalGoogleCalendar(admin, h.id)
      const id = 'tb' + createHash('sha256').update(`audit:${dealId}:${v.richiesta}:${h.id}`).digest('hex')
      try {
        await cal.events.insert({ calendarId: 'primary', requestBody: {
          id, summary: titolo, description: descrizione,
          start: { dateTime: inizio, timeZone: 'Europe/Rome' }, end: { dateTime: fine, timeZone: 'Europe/Rome' },
          extendedProperties: { private: { twobeeAudit: dealId } }, reminders: { useDefault: true },
        } })
      } catch (e) { if ((e as { code?: number }).code !== 409) throw e }
      return { id: h.id, nome: h.nome, ok: true as const }
    } catch {
      return { id: h.id, nome: h.nome, ok: false as const }
    }
  }))

  const { error } = await createActorClient(actor).from('deal_activities').insert({
    deal_id: dealId, type: 'followup', stato: 'in_programma', occurred_at: inizio, duration_min: durata,
    content: `${titolo} (con ${hosts.map(h => h.nome).join(' e ')})`, has_time: true, created_by: actor, is_meeting: true,
  })
  if (error) throw new Error('L’audit è su Google ma non è stato salvato nel diario del lead')

  revalidatePath('/commerciale'); revalidatePath('/workspace/commerciale'); revalidatePath('/vendite', 'layout')
  return { esiti }
}
