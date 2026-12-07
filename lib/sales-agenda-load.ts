import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { personalGoogleCalendar } from '@/lib/google-calendar'
import { normalize, addDays, blocchiAssenza, type RawLeave, type RawRequest } from '@/lib/leave-calendar'
import { nonLavorativo } from '@/lib/calendario-lavorativo'
import { istanteRoma } from '@/lib/sales-timeline'
import { ORARIO, type Impegno } from '@/lib/sales-agenda'

/**
 * Gli impegni di **una persona** in un intervallo, da tutte le fonti (§439): Google, calendario del tool,
 * follow-up, ferie, task. È la sola definizione di «quando è libera»: la usano il selettore del follow-up
 * (la propria agenda) e la prenotazione dell'audit (quella di chi lo tiene). Non è un'azione: chi la chiama
 * ha già verificato i permessi.
 */
export type StatoGoogle = 'collegato' | 'non_collegato' | 'non_configurato' | 'non_raggiungibile'
  /** §505 — account fuori dal dominio: il collegamento non gli spetta, e non si propone */
  | 'non_previsto'

export async function impegniDi(profileId: string, dal: string, al: string): Promise<{ impegni: Impegno[]; google: StatoGoogle }> {
  const timeMin = istanteRoma(dal, '00:00')!
  const timeMax = istanteRoma(addDays(al, 1), '00:00')!
  const admin = createAdminClient()
  const impegni: Impegno[] = []

  // 1. Google
  const { data: chi } = await admin.from('profiles').select('email').eq('id', profileId).single()
  let google: StatoGoogle = chi?.email?.toLowerCase().endsWith('@twobee.it') ? 'collegato' : 'non_previsto'
  if (google === 'collegato') try {
    const cal = await personalGoogleCalendar(admin, profileId)
    const { data } = await cal.events.list({ calendarId: 'primary', timeMin, timeMax, singleEvents: true, orderBy: 'startTime', maxResults: 250 })
    for (const e of data.items ?? []) {
      if (e.status === 'cancelled') continue
      // i follow-up nostri arrivano dal diario, con il nome del lead: qui sarebbero un doppione
      if (e.extendedProperties?.private?.twobeeDeal) continue
      if (e.attendees?.some(a => a.self && a.responseStatus === 'declined')) continue
      const tutto = !e.start?.dateTime
      const inizio = e.start?.dateTime ?? (e.start?.date ? istanteRoma(e.start.date, '00:00') : null)
      const fine = e.end?.dateTime ?? (e.end?.date ? istanteRoma(e.end.date, '00:00') : null)
      if (!inizio || !fine) continue
      impegni.push({ id: `g:${e.id}`, tipo: 'google', titolo: e.summary || '(senza titolo)', inizio, fine,
        tuttoIlGiorno: tutto, occupa: e.transparency !== 'transparent' && !tutto })
    }
  } catch (e) {
    const m = e instanceof Error ? e.message : ''
    google = m === 'google_not_configured' ? 'non_configurato' : m === 'not_connected' ? 'non_collegato' : 'non_raggiungibile'
  }

  const [eventi, followup, richieste, registro, assegnate] = await Promise.all([
    // 2. il calendario del tool: le ferie approvate ci scrivono, ma arrivano già dalla loro tabella
    admin.from('calendar_events').select('id, external_event_id, title, start_at, end_at, all_day, hr_request_id')
      .eq('profile_id', profileId).lt('start_at', timeMax).gt('end_at', timeMin),
    // 3. i follow-up già fissati
    admin.from('deal_activities').select('id, deal_id, occurred_at, duration_min, content, deals(company_name)')
      .eq('type', 'followup').eq('stato', 'in_programma').eq('created_by', profileId)
      .gte('occurred_at', timeMin).lt('occurred_at', timeMax),
    // 4. ferie e permessi
    admin.from('hr_requests').select('id, profile_id, type, status, start_date, end_date, notes, is_full_day, start_time, end_time').eq('profile_id', profileId),
    admin.from('team_leaves').select('id, user_id, type, status, start_date, end_date, notes, days_count').eq('user_id', profileId),
    // 5. le task in scadenza
    admin.from('task_assignees').select('task_id').eq('profile_id', profileId),
  ])

  for (const e of (eventi.data ?? []) as { id: string; external_event_id: string | null; title: string; start_at: string | null; end_at: string | null; all_day: boolean; hr_request_id: string | null }[]) {
    if (!e.start_at || !e.end_at || e.hr_request_id) continue
    if (google === 'collegato' && e.external_event_id) continue
    if (e.external_event_id?.startsWith('tb')) continue
    impegni.push({ id: `c:${e.id}`, tipo: 'interno', titolo: e.title, inizio: e.start_at, fine: e.end_at, tuttoIlGiorno: e.all_day, occupa: !e.all_day })
  }

  for (const f of (followup.data ?? []) as unknown as { id: string; occurred_at: string; duration_min: number | null; content: string | null; deals: { company_name: string } | null }[]) {
    impegni.push({ id: `f:${f.id}`, tipo: 'followup', titolo: `Follow-up · ${f.deals?.company_name ?? 'lead'}`,
      inizio: f.occurred_at, fine: new Date(Date.parse(f.occurred_at) + (f.duration_min ?? 30) * 60_000).toISOString(),
      tuttoIlGiorno: false, occupa: true })
  }

  /* §446 — le assenze come blocchi d'orario: le ferie la giornata di lavoro
     (9–18), un permesso le sue ore. Un permesso dalle 14 alle 16 lascia libera
     la mattina, e prima lo trattavamo come giornata intera. */
  const { spans } = normalize((richieste.data ?? []) as RawRequest[], (registro.data ?? []) as RawLeave[])
  for (const s of spans) {
    if (s.status === 'rifiutata' || s.to < dal || s.from > al) continue
    const approvata = s.status === 'approvata'
    for (const b of blocchiAssenza(s, ORARIO, nonLavorativo)) {
      const inizio = istanteRoma(b.giorno, b.da), fine = istanteRoma(b.giorno, b.a)
      if (!inizio || !fine) continue
      impegni.push({ id: `l:${s.id}:${b.giorno}`, tipo: 'ferie', titolo: s.kind === 'ferie' ? 'Ferie' : s.kind === 'permesso' ? 'Permesso' : 'Assenza',
        inizio, fine, tuttoIlGiorno: false, occupa: approvata, daConfermare: !approvata })
    }
  }

  const idTask = Array.from(new Set(((assegnate.data ?? []) as { task_id: string }[]).map(t => t.task_id)))
  const [{ data: miePerId }, { data: miePrimarie }] = await Promise.all([
    idTask.length
      ? admin.from('tasks').select('id, title, due_date, status').in('id', idTask).gte('due_date', dal).lte('due_date', al).neq('status', 'completato')
      : Promise.resolve({ data: [] as unknown[] }),
    admin.from('tasks').select('id, title, due_date, status').eq('assignee_id', profileId).gte('due_date', dal).lte('due_date', al).neq('status', 'completato'),
  ])
  const viste = new Set<string>()
  for (const t of [...(miePerId ?? []), ...(miePrimarie ?? [])] as { id: string; title: string; due_date: string }[]) {
    if (viste.has(t.id)) continue
    viste.add(t.id)
    const inizio = istanteRoma(t.due_date, '00:00'), fine = istanteRoma(addDays(t.due_date, 1), '00:00')
    if (inizio && fine) impegni.push({ id: `t:${t.id}`, tipo: 'task', titolo: t.title, inizio, fine, tuttoIlGiorno: true, occupa: false })
  }

  impegni.sort((a, b) => a.inizio.localeCompare(b.inizio))
  return { impegni, google }
}
