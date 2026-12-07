'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { isAdminRole, isSuperAdminRaw, SUPER_ADMIN_EMAILS } from '@/lib/permissions'
import { createAdHocTask } from '@/app/actions/ad-hoc-tasks'
import { STATUS_LABELS } from '@/components/feedback/types'
import type { FeedbackKind, FeedbackStatus } from '@/components/feedback/types'

// L'insert passa dal client server-side: la RLS impone author_id = auth.uid(),
// quindi non serve il service role e nessuno può firmare a nome di altri.
export async function createFeedback(input: {
  sourcePortal: 'admin' | 'workspace'
  kind: FeedbackKind
  targetSectionKey?: string | null
  proposedSectionName?: string | null
  title: string
  description: string
  impact?: 'bassa' | 'media' | 'alta'
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Non autenticato' }
  if (!input.title.trim() || !input.description.trim()) return { ok: false, error: 'Titolo e descrizione obbligatori' }
  if (input.kind === 'improvement' && !input.targetSectionKey) return { ok: false, error: 'Seleziona la sezione' }
  if (input.kind === 'new_section' && !input.proposedSectionName?.trim()) return { ok: false, error: 'Indica il nome della nuova sezione' }

  const { data, error } = await supabase.from('feedback').insert({
    author_id: user.id,
    source_portal: input.sourcePortal,
    kind: input.kind,
    target_section_key: input.targetSectionKey ?? null,
    proposed_section_name: input.proposedSectionName?.trim() || null,
    title: input.title.trim(),
    description: input.description.trim(),
    impact: input.impact ?? 'media',
  } as never)
    .select('id')
    .single()

  if (error) return { ok: false, error: error.message }
  await avvisaItManager(input.title, user.id)
  revalidatePath('/workspace/feedback')
  revalidatePath('/feedback')
  return { ok: true, id: (data as { id: string }).id }
}

export async function voteFeedback(feedbackId: string, on: boolean) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Non autenticato' }

  const { error } = on
    ? await supabase.from('feedback_votes').upsert({ feedback_id: feedbackId, profile_id: user.id } as never, { onConflict: 'feedback_id,profile_id' })
    : await supabase.from('feedback_votes').delete().eq('feedback_id', feedbackId).eq('profile_id', user.id)

  if (error) return { ok: false, error: error.message }
  revalidatePath('/workspace/feedback')
  revalidatePath('/feedback')
  return { ok: true }
}

/** §535 — l'autore risponde al chiarimento: la risposta si aggiunge al testo e il feedback torna in valutazione */
export async function rispondiChiarimento(feedbackId: string, testo: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Non autenticato' }
  const risposta = (testo ?? '').trim()
  if (risposta.length < 3) return { ok: false, error: 'Scrivi la risposta' }
  if (risposta.length > 2000) return { ok: false, error: 'Risposta troppo lunga' }
  const { data: f } = await supabase.from('feedback').select('title, description, status, author_id').eq('id', feedbackId).eq('author_id', user.id).maybeSingle()
  const fb = f as { title: string; description: string; status: string } | null
  if (!fb) return { ok: false, error: 'Feedback non trovato' }
  if (fb.status !== 'chiarimento') return { ok: false, error: 'Non è in attesa di un chiarimento' }
  const quando = new Date().toLocaleDateString('it-IT')
  const { error } = await supabase.from('feedback')
    .update({ description: `${fb.description}\n\n— Chiarimento del ${quando}: ${risposta}`, status: 'in_valutazione', updated_at: new Date().toISOString() } as never)
    .eq('id', feedbackId).eq('author_id', user.id)
  if (error) return { ok: false, error: error.message }
  await avvisaItManager(`Risposta al chiarimento: ${fb.title}`, user.id)
  revalidatePath('/feedback'); revalidatePath('/workspace/feedback')
  return { ok: true }
}

// Solo l'admin: la RLS (feedback_admin_all) rifiuta l'update a chi non lo è.
export async function setFeedbackStatus(feedbackId: string, status: FeedbackStatus, adminNote?: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Non autenticato' }

  /* §534 — chiudere senza dire com'è andata non è chiudere: «realizzato» e
     «archiviato» chiedono l'esito, e lo chiede l'azione, non solo il modulo.
     Anche il chiarimento: senza la domanda l'autore non sa cosa rispondere. */
  if (['realizzato', 'archiviato', 'chiarimento'].includes(status) && (adminNote ?? '').trim().length < 5) {
    return { ok: false, error: status === 'chiarimento' ? 'Scrivi cosa ti serve sapere' : 'Spiega l’esito: cosa è stato fatto, o perché non si fa' }
  }
  const { data: prima } = await supabase.from('feedback').select('status, author_id, title').eq('id', feedbackId).maybeSingle()
  const { error } = await supabase.from('feedback')
    .update({ status, admin_note: adminNote ?? null, updated_at: new Date().toISOString() } as never)
    .eq('id', feedbackId)

  if (error) return { ok: false, error: error.message }
  await avvisaAutore(prima as { status: string; author_id: string; title: string } | null, status, adminNote, user.id)
  revalidatePath('/feedback')
  revalidatePath('/workspace/feedback')
  return { ok: true }
}


/** §520 — l'IT Manager lo viene a sapere dalla campanella; mai a chi l'ha scritto */
async function avvisaItManager(titolo: string, autore: string) {
  try {
    const db = createAdminClient()
    const dest = (await itManagerIds(db)).filter(id => id !== autore)
    if (dest.length) await db.from('notifications').insert(dest.map(id => ({
      user_id: id, profile_id: id, type: 'task_assigned', title: 'Nuovo feedback', body: titolo.trim().slice(0, 140), link: '/feedback',
    })))
  } catch { /* il feedback è registrato lo stesso */ }
}

/** chi riceve i feedback: i designati; se non ce n'è nessuno, il super admin */
async function itManagerIds(db: ReturnType<typeof createAdminClient>): Promise<string[]> {
  const { data } = await db.from('profile_permissions').select('profile_id').eq('permission', 'is_it_manager').eq('granted', true)
  const attivi = async (ids: string[]) => {
    if (!ids.length) return []
    const { data: p } = await db.from('profiles').select('id').in('id', ids).eq('is_active', true)
    return (p ?? []).map(r => r.id as string)
  }
  const designati = await attivi((data ?? []).map(r => r.profile_id as string))
  if (designati.length) return designati
  // manca (o non è più attivo): il super admin; se non c'è nemmeno lui, un admin — una segnalazione non resta senza destinatario
  const { data: sa } = await db.from('profiles').select('id').in('email', SUPER_ADMIN_EMAILS).eq('is_active', true)
  if (sa?.length) return sa.map(r => r.id as string)
  const { data: ad } = await db.from('profiles').select('id').in('app_role', ['admin', 'founder']).eq('is_active', true)
  return (ad ?? []).map(r => r.id as string)
}

/** §534 — a ogni passo l'autore legge cosa è successo, con le parole di quel passo */
const TITOLO_AVVISO: Record<string, string> = {
  in_valutazione: 'Il tuo feedback è stato preso in carico',
  chiarimento: 'Serve un chiarimento sul tuo feedback',
  pianificato: 'Il tuo feedback è stato pianificato',
  in_corso: 'Stiamo lavorando al tuo feedback',
  da_verificare: 'La soluzione al tuo feedback è pronta: verificala',
  realizzato: 'Il tuo feedback è stato realizzato',
  archiviato: 'Il tuo feedback è stato archiviato',
}

/** §520 — l'autore sa a che punto è il suo feedback, a ogni cambio di stato */
async function avvisaAutore(prima: { status: string; author_id: string; title: string } | null, status: string, nota: string | undefined, attore: string) {
  if (!prima || prima.status === status || prima.author_id === attore) return
  try {
    await createAdminClient().from('notifications').insert({
      user_id: prima.author_id, profile_id: prima.author_id, type: 'task_assigned',
      title: TITOLO_AVVISO[status] ?? `Il tuo feedback è «${STATUS_LABELS[status as keyof typeof STATUS_LABELS] ?? status}»`,
      body: [prima.title.slice(0, 100), nota?.trim()].filter(Boolean).join(' · ').slice(0, 200),
      link: '/workspace/feedback',
    })
  } catch { /* lo stato è cambiato lo stesso */ }
}

async function requireAdminFeedback() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non autenticato')
  const { data: p } = await supabase.from('profiles').select('email, app_role, is_active').eq('id', user.id).single()
  if (!(isSuperAdminRaw(p?.email, p?.app_role) || isAdminRole(p?.app_role)) || p?.is_active === false) throw new Error('Solo un admin')
  return { uid: user.id, super: isSuperAdminRaw(p?.email, p?.app_role) }
}

/** §520 — l'IT Manager trasforma il feedback in una task con una data; l'autore lo viene a sapere */
export async function creaTaskDaFeedback(feedbackId: string, v: { assigneeId: string | null; dueDate: string }) {
  try {
    const { uid } = await requireAdminFeedback()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.dueDate)) return { ok: false, error: 'Indica la scadenza' }
    const db = createAdminClient()
    const { data: f } = await db.from('feedback').select('title, description, status, author_id').eq('id', feedbackId).maybeSingle()
    const fb = f as { title: string; description: string; status: string; author_id: string } | null
    if (!fb) return { ok: false, error: 'Feedback non trovato' }
    const taskId = await createAdHocTask({
      client_id: null, title: `Feedback: ${fb.title}`.slice(0, 200), description: fb.description,
      assignee_id: v.assigneeId || uid, due_date: v.dueDate, priority: 'media',
    })
    const nuovo = fb.status === 'nuovo' || fb.status === 'in_valutazione' ? 'pianificato' : fb.status
    // il legame con la task: dal feedback si arriva a chi lo sta realizzando
    await db.from('feedback').update({ status: nuovo, updated_at: new Date().toISOString(), ...(taskId ? { task_id: taskId } : {}) } as never).eq('id', feedbackId)
    await avvisaAutore(fb, nuovo, `previsto per il ${new Date(v.dueDate + 'T00:00:00').toLocaleDateString('it-IT')}`, uid)
    revalidatePath('/feedback'); revalidatePath('/workspace/feedback')
    return { ok: true }
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : 'Errore' } }
}

/** §520 — chi è l'IT Manager: una persona sola, scelta da un admin */
export async function impostaItManager(profileId: string | null) {
  try {
    const { uid } = await requireAdminFeedback()
    const db = createAdminClient()
    if (profileId && !/^[0-9a-f-]{36}$/i.test(profileId)) return { ok: false, error: 'Persona non valida' }
    const del = await db.from('profile_permissions').delete().eq('permission', 'is_it_manager')
    if (del.error) return { ok: false, error: del.error.message }
    if (profileId) {
      const ins = await db.from('profile_permissions').insert({ profile_id: profileId, permission: 'is_it_manager', granted: true, granted_by: uid } as never)
      if (ins.error) return { ok: false, error: ins.error.message }
    }
    revalidatePath('/feedback')
    return { ok: true }
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : 'Errore' } }
}
