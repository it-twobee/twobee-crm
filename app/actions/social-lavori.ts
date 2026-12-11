'use server'

import { revalidatePath } from 'next/cache'
import { createActorClient, createAdminClient } from '@/lib/supabase/admin'
import { requireSocial } from '@/lib/social-ped-server'
import { scriviAssegnatari } from '@/lib/task-assignees'
import { SOCIAL_SERVICE_TYPE } from '@/lib/social'
import { giornoValido, isRisorsaSocial } from '@/lib/social-ped'
import { STATI_MILESTONE, STATI_TASK, puoAssegnareTask, puoCreareIn, puoLavorareTask, puoVedereTask, type ChiTask } from '@/lib/social-lavori'
import { isStorageUuid } from '@/lib/storage/access'

/* §513, §514 — le scritture di Social → Lavori, per il team e per le SMM «solo
   Social» (a cui le azioni di Progetti e Task restano chiuse). Ogni chiamata
   rilegge ruolo, assegnazione e incarico, perché sono endpoint (§329). */
type Esito = { ok: true } | { ok: false; errore: string }
class Rifiuto extends Error {}
const uuid = (v: unknown) => { if (!isStorageUuid(v)) throw new Rifiuto('Richiesta non valida'); return v as string }

async function esegui<T>(fn: () => Promise<T>): Promise<({ ok: true; valore: T }) | { ok: false; errore: string }> {
  try { return { ok: true, valore: await fn() } } catch (e) {
    if (e instanceof Rifiuto) return { ok: false, errore: e.message }
    console.error('Social lavori', (e as Error).message)
    return { ok: false, errore: 'Operazione non riuscita. Riprova.' }
  }
}
async function scrivi(fn: () => Promise<void>): Promise<Esito> {
  const r = await esegui(fn)
  if (r.ok) { revalidatePath('/smm'); revalidatePath('/social'); revalidatePath('/workspace/social') }
  return r.ok ? { ok: true } : r
}
function controlla(r: { error: { message: string } | null }) { if (r.error) throw new Error(r.error.message) }

async function contesto() {
  const io = await requireSocial()
  const db = createAdminClient()
  let progetti = db.from('projects').select('id').eq('service_type', SOCIAL_SERVICE_TYPE).is('deleted_at', null).eq('status', 'active')
  if (!io.capacita.gestione) {
    const a = await db.from('social_assignments').select('client_id').eq('smm_id', io.userId)
    controlla(a)
    // nessun cliente assegnato: nessun progetto, non «tutti»
    progetti = progetti.in('client_id', (a.data ?? []).length ? a.data!.map(x => x.client_id as string) : ['00000000-0000-0000-0000-000000000000'])
  }
  const p = await progetti
  controlla(p)
  const chi: ChiTask = {
    io: io.userId, progettiVisibili: new Set((p.data ?? []).map(x => x.id as string)),
    gestione: io.capacita.gestione, solaLettura: io.capacita.sola_lettura,
  }
  return { chi, db, scrive: createActorClient(io.userId) }
}

async function taskDi(id: unknown, serve: 'vedere' | 'lavorare') {
  const c = await contesto()
  const taskId = uuid(id)
  const [t, a] = await Promise.all([
    c.db.from('tasks').select('id, title, description, status, due_date, project_id, milestone_id, assignee_id').eq('id', taskId).is('deleted_at', null).maybeSingle(),
    c.db.from('task_assignees').select('profile_id').eq('task_id', taskId),
  ])
  controlla(t); controlla(a)
  const task = t.data as { id: string; title: string; description: string | null; status: string; due_date: string | null; project_id: string | null; assignee_id: string | null } | null
  const assegnatari = (a.data ?? []).map(x => x.profile_id as string)
  if (!task || !puoVedereTask({ ...task, assegnatari }, c.chi)) throw new Rifiuto('Questa task non è disponibile')
  const mia = puoLavorareTask({ ...task, assegnatari }, c.chi)
  if (serve === 'lavorare' && !mia) throw new Rifiuto('La modifica chi l’ha in carico, un admin o un manager')
  return { ...c, task, mia, assegnatari }
}

export type SchedaTask = {
  descrizione: string; mia: boolean; assegnatari: string[]
  checklist: { id: string; content: string; is_done: boolean }[]
  commenti: { id: string; content: string; autore: string; quando: string }[]
}

export async function leggiLavoro(id: string) {
  return esegui(async (): Promise<SchedaTask> => {
    const { db, task, mia, assegnatari } = await taskDi(id, 'vedere')
    const [liste, commenti] = await Promise.all([
      db.from('task_checklist_items').select('id, content, is_done').eq('task_id', task.id).order('sort_order'),
      // solo gli interni: quello che si scrive col cliente non passa di qui
      db.from('task_comments').select('id, content, author_id, created_at').eq('task_id', task.id).eq('visibility', 'internal').order('created_at'),
    ])
    controlla(liste); controlla(commenti)
    const ids = Array.from(new Set([...assegnatari, ...(commenti.data ?? []).map(c => c.author_id as string)]))
    const p = ids.length ? await db.from('profiles').select('id, full_name').in('id', ids) : { data: [], error: null }
    controlla(p)
    const nome = new Map((p.data ?? []).map(x => [x.id as string, (x.full_name as string | null) ?? 'Senza nome']))
    return {
      descrizione: task.description ?? '', mia, assegnatari: assegnatari.map(x => nome.get(x) ?? 'Ex collega'),
      checklist: (liste.data ?? []) as SchedaTask['checklist'],
      commenti: (commenti.data ?? []).map(c => ({ id: c.id as string, content: c.content as string, autore: nome.get(c.author_id as string) ?? 'Ex collega', quando: c.created_at as string })),
    }
  })
}

export async function statoLavoro(id: string, status: string) {
  return scrivi(async () => {
    if (!(STATI_TASK as readonly string[]).includes(status)) throw new Rifiuto('Stato non valido')
    const { scrive, task } = await taskDi(id, 'lavorare')
    controlla(await scrive.from('tasks').update({ status, completed_at: status === 'completato' ? new Date().toISOString() : null }).eq('id', task.id))
  })
}

export async function datiLavoro(id: string, v: { scadenza: string | null; note: string }) {
  return scrivi(async () => {
    if (v?.scadenza && !giornoValido(v.scadenza)) throw new Rifiuto('Data non valida')
    const note = String(v?.note ?? '').trim()
    if (note.length > 8000) throw new Rifiuto('Note troppo lunghe')
    const { scrive, task } = await taskDi(id, 'lavorare')
    controlla(await scrive.from('tasks').update({ due_date: v.scadenza || null, description: note || null }).eq('id', task.id))
  })
}

/** solo la data, dalla riga: non tocca le note */
export async function scadenzaLavoro(id: string, scadenza: string | null) {
  return scrivi(async () => {
    if (scadenza && !giornoValido(scadenza)) throw new Rifiuto('Data non valida')
    const { scrive, task } = await taskDi(id, 'lavorare')
    controlla(await scrive.from('tasks').update({ due_date: scadenza || null }).eq('id', task.id))
  })
}

export async function commentaLavoro(id: string, testo: string) {
  return scrivi(async () => {
    const t = String(testo ?? '').trim()
    if (!t || t.length > 4000) throw new Rifiuto('Scrivi un commento di al massimo 4000 caratteri')
    const { scrive, task, chi } = await taskDi(id, 'vedere')
    if (chi.solaLettura) throw new Rifiuto('Accesso in sola lettura')
    controlla(await scrive.from('task_comments').insert({ task_id: task.id, author_id: chi.io, content: t, visibility: 'internal' }))
  })
}

export async function spuntaLavoro(taskId: string, voceId: string, fatta: boolean) {
  return scrivi(async () => {
    const { scrive, task } = await taskDi(taskId, 'lavorare')
    // la voce deve essere di quella task: un id preso altrove non tocca niente
    controlla(await scrive.from('task_checklist_items').update({ is_done: fatta === true }).eq('id', uuid(voceId)).eq('task_id', task.id))
  })
}

/**
 * §583 — la milestone che accoglie una task «senza milestone». Nel database una task di progetto ha sempre
 * progetto, sottoprogetto e milestone (vincolo 147), ma ogni sottoprogetto nasce con «Operatività continua»,
 * la milestone di sistema senza data: la task social ci cade dentro e chi lavora non sceglie niente.
 */
async function milestoneDiSistema(db: ReturnType<typeof createAdminClient>, projectId: string) {
  const w = await db.from('project_workstreams').select('id').eq('project_id', projectId).order('created_at')
  controlla(w)
  const ids = (w.data ?? []).map(x => x.id as string)
  if (!ids.length) throw new Rifiuto('Il progetto non ha un sottoprogetto: chiedi a un admin o a un manager')
  const m = await db.from('milestones').select('id, workstream_id').in('workstream_id', ids).eq('milestone_type', 'system').order('created_at').limit(1)
  controlla(m)
  if (!m.data?.length) throw new Rifiuto('Il progetto non ha la milestone «Operatività continua»: chiedi a un admin o a un manager')
  return { milestoneId: m.data[0].id as string, workstreamId: m.data[0].workstream_id as string }
}

async function clienteDelProgetto(db: ReturnType<typeof createAdminClient>, projectId: string) {
  const p = await db.from('projects').select('client_id').eq('id', projectId).maybeSingle()
  controlla(p)
  return (p.data?.client_id as string | null) ?? null
}

export async function creaLavoro(v: { progettoId: string; titolo: string; scadenza: string | null; assegnatario?: string | null }) {
  return scrivi(async () => {
    const titolo = String(v?.titolo ?? '').trim()
    if (!titolo || titolo.length > 200) throw new Rifiuto('Il titolo va da 1 a 200 caratteri')
    if (v.scadenza && !giornoValido(v.scadenza)) throw new Rifiuto('Data non valida')
    const { db, scrive, chi } = await contesto()
    const progetto = uuid(v.progettoId)
    if (!puoCreareIn(progetto, chi)) throw new Rifiuto('Il progetto non è fra quelli dei tuoi clienti')
    const m = await milestoneDiSistema(db, progetto)
    const nuova = await scrive.from('tasks').insert({
      // il cliente lo dice il progetto, mai chi scrive (§583)
      client_id: await clienteDelProgetto(db, progetto), task_type: 'project', project_id: progetto,
      workstream_id: m.workstreamId, milestone_id: m.milestoneId, title: titolo, priority: 'media',
      due_date: v.scadenza || null, visibility: 'internal', created_by: chi.io,
    }).select('id').single()
    controlla(nuova)
    // nasce in carico a chi la scrive; chi governa può darla subito a un altro
    const aChi = v.assegnatario && chi.gestione ? await persona(db, v.assegnatario) : chi.io
    await scriviAssegnatari(scrive, { taskId: nuova.data!.id as string, ids: [aChi], autore: chi.io, titolo })
  })
}

/** titolo e progetto della task. Cambiare progetto riallinea anche il cliente: è il rimedio alla task finita sul cliente sbagliato */
export async function modificaLavoro(id: string, v: { titolo: string; progettoId?: string | null }) {
  return scrivi(async () => {
    const titolo = String(v?.titolo ?? '').trim()
    if (!titolo || titolo.length > 200) throw new Rifiuto('Il titolo va da 1 a 200 caratteri')
    const { scrive, db, chi, task } = await taskDi(id, 'lavorare')
    const campi: Record<string, unknown> = { title: titolo }
    if (v.progettoId && v.progettoId !== task.project_id) {
      const progetto = uuid(v.progettoId)
      if (!puoCreareIn(progetto, chi)) throw new Rifiuto('Il progetto non è fra quelli dei tuoi clienti')
      const m = await milestoneDiSistema(db, progetto)
      Object.assign(campi, { project_id: progetto, client_id: await clienteDelProgetto(db, progetto), workstream_id: m.workstreamId, milestone_id: m.milestoneId })
    }
    controlla(await scrive.from('tasks').update(campi).eq('id', task.id))
  })
}

/** va nel cestino, non si cancella: la ripristina chi l'ha tolta, o chi governa */
export async function eliminaLavoro(id: string) {
  return scrivi(async () => {
    const { scrive, chi, task } = await taskDi(id, 'lavorare')
    controlla(await scrive.from('tasks').update({ deleted_at: new Date().toISOString(), deleted_by: chi.io }).eq('id', task.id))
  })
}

export type TaskNelCestino = { id: string; title: string; progetto: string; quando: string }
const GIORNI_CESTINO = 30

export async function cestinoLavori() {
  return esegui(async (): Promise<TaskNelCestino[]> => {
    const { db, chi } = await contesto()
    const da = new Date(Date.now() - GIORNI_CESTINO * 86_400_000).toISOString()
    const r = await db.from('tasks').select('id, title, project_id, deleted_at, deleted_by').not('deleted_at', 'is', null).gte('deleted_at', da)
      .in('project_id', Array.from(chi.progettiVisibili).length ? Array.from(chi.progettiVisibili) : ['00000000-0000-0000-0000-000000000000'])
      .order('deleted_at', { ascending: false }).limit(100)
    controlla(r)
    const righe = (r.data ?? []).filter(t => chi.gestione || t.deleted_by === chi.io)
    const ids = Array.from(new Set(righe.map(t => t.project_id as string)))
    const p = ids.length ? await db.from('projects').select('id, name').in('id', ids) : { data: [], error: null }
    controlla(p)
    const nomi = new Map((p.data ?? []).map(x => [x.id as string, x.name as string]))
    return righe.map(t => ({ id: t.id as string, title: t.title as string, progetto: nomi.get(t.project_id as string) ?? '', quando: t.deleted_at as string }))
  })
}

export async function ripristinaLavoro(id: string) {
  return scrivi(async () => {
    const { db, scrive, chi } = await contesto()
    const t = await db.from('tasks').select('id, project_id, deleted_at, deleted_by').eq('id', uuid(id)).maybeSingle()
    controlla(t)
    const d = t.data as { id: string; project_id: string | null; deleted_at: string | null; deleted_by: string | null } | null
    if (!d?.deleted_at || !d.project_id || !chi.progettiVisibili.has(d.project_id)) throw new Rifiuto('Questa task non è nel cestino')
    if (chi.solaLettura || (!chi.gestione && d.deleted_by !== chi.io)) throw new Rifiuto('La ripristina chi l’ha tolta, un admin o un manager')
    controlla(await scrive.from('tasks').update({ deleted_at: null, deleted_by: null }).eq('id', d.id))
  })
}

/** una persona a cui si può dare lavoro social: una risorsa Social attiva */
async function persona(db: ReturnType<typeof createAdminClient>, id: string) {
  const p = await db.from('profiles').select('role, app_role, job_title, is_active').eq('id', uuid(id)).maybeSingle()
  controlla(p)
  if (!p.data || p.data.is_active === false || !isRisorsaSocial(p.data)) {
    throw new Rifiuto('Si assegna solo a una risorsa Social attiva')
  }
  return id
}

export async function assegnaLavoro(taskId: string, profileId: string | null) {
  return scrivi(async () => {
    const { chi, db, scrive, task, assegnatari } = await taskDi(taskId, 'vedere')
    if (!puoAssegnareTask({ ...task, assegnatari }, chi)) throw new Rifiuto('Assegnano admin e manager, sui progetti social')
    const nuovo = profileId ? await persona(db, profileId) : null
    controlla(await scrive.from('task_assignees').delete().eq('task_id', task.id))
    if (nuovo) await scriviAssegnatari(scrive, { taskId: task.id, ids: [nuovo], autore: chi.io, titolo: task.title })
    else controlla(await scrive.from('tasks').update({ assignee_id: null }).eq('id', task.id))
  })
}

/** §322 — la milestone in carico: stato e data. Titolo e struttura restano a chi governa */
export async function milestoneLavoro(id: string, v: { status: string; scadenza: string | null }) {
  return scrivi(async () => {
    if (!(STATI_MILESTONE as readonly string[]).includes(v?.status)) throw new Rifiuto('Stato non valido')
    if (v.scadenza && !giornoValido(v.scadenza)) throw new Rifiuto('Data non valida')
    const { db, scrive, chi } = await contesto()
    const m = await db.from('milestones').select('id, workstream_id, owner_id, status, approval_required').eq('id', uuid(id)).maybeSingle()
    controlla(m)
    if (!m.data || chi.solaLettura) throw new Rifiuto('La modifica chi l’ha in carico, un admin o un manager')
    // senza responsabile la lavora chi vede il progetto; di un altro, solo chi governa
    if (m.data.owner_id !== chi.io) {
      const w = await db.from('project_workstreams').select('project_id').eq('id', m.data.workstream_id).maybeSingle()
      controlla(w)
      if (!w.data || !chi.progettiVisibili.has(w.data.project_id as string)) throw new Rifiuto('La milestone non è di un progetto social')
      if (m.data.owner_id && !chi.gestione) throw new Rifiuto('La modifica chi l’ha in carico, un admin o un manager')
    }
    if (m.data.status === 'in_approvazione' || (m.data.approval_required && v.status === 'completata')) throw new Rifiuto('Questa milestone passa da un’approvazione: la chiude un manager')
    controlla(await scrive.from('milestones').update({
      status: v.status, due_date: v.scadenza || null, completed_at: v.status === 'completata' ? new Date().toISOString() : null,
    }).eq('id', m.data.id))
  })
}
