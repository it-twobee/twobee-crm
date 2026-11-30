import { createClient } from '@/lib/supabase/server'
import { getSessionProfile } from '@/lib/auth'
import { canCreateClients } from '@/lib/permissions'
import { redirect } from 'next/navigation'
import { TaskList, type TaskRow } from '@/components/tasks/TaskList'
import { caricaSerieAdHoc } from '@/lib/serie-ad-hoc'
import type { MilestoneInput } from '@/lib/task-board'
import { perimetroSocial, taskSocial, type Ambito } from '@/lib/social-lavori'

/* §512 — la stessa pagina due volte: senza il social in «Task», solo il social
   dentro Social */
export async function TaskWorkspace({ ambito }: { ambito: Ambito }) {
  const profile = await getSessionProfile()
  if (!profile) redirect('/login')
  if (profile.role !== 'team' && profile.role !== 'admin') redirect('/workspace')
  const supabase = await createClient()
  /* §501 — tutte le serie ad hoc che la RLS lascia leggere, come le task; si
     toccano solo le proprie (`puoToccareSerie`) */
  const serieP = caricaSerieAdHoc(supabase, { io: profile.id, admin: profile.role === 'admin', soloMie: false })

  // clients_workspace = VIEW senza dati economici; le task le filtra la RLS
  const [{ data: tasks }, { data: clients }, { data: projects }, { data: profiles }, { data: workstreams }, { data: assignments }, { data: assegnazioni }, { data: milestones }] = await Promise.all([
    // §340 — tutte, non le sole ad hoc: la RLS decide già cosa questo ruolo vede
    supabase.from('tasks')
      .select('id, client_id, title, description, status, priority, due_date, visibility, assignee_id, created_at, completed_at, task_type, project_id, milestone_id, workstream_id')
      .is('deleted_at', null)
      .order('created_at', { ascending: false }),
    supabase.from('clients_workspace').select('id, company_name, display_name').order('company_name'),
    // §346 — `client_id` del progetto: senza, le tappe non si filtrano per cliente
    supabase.from('projects').select('id, name, client_id, service_type').order('name'),
    supabase.from('profiles').select('id, full_name, avatar_url, app_role').eq('is_active', true).order('full_name'),
    // §346 — i nomi delle corsie: sulla riga della task il workstream è l'unica
    // cosa che distingue due lavori dello stesso progetto
    supabase.from('project_workstreams').select('id, name, project_id'),
    // se la RLS non li espone al workspace il gruppo "lato cliente" resta vuoto
    supabase.from('client_assignments').select('profile_id, client_id'),
    /* §347 — chi ha assegnato, dal ponte canonico: la riga lo dice sotto il nome
       di chi ce l'ha in carico. */
    supabase.from('task_assignees').select('task_id, assigned_by').eq('is_primary_owner', true),
    /* §346 — le tappe, con la stessa porta delle task: quello che questo ruolo
       non deve vedere lo toglie la RLS, non una `select` diversa qui */
    supabase.from('milestones')
      .select('id, project_id, workstream_id, title, status, milestone_type, owner_id, due_date, approval_required, is_recurring_instance')
      .order('due_date', { ascending: true, nullsFirst: false }),
  ])

  const clientOf = new Map((assignments ?? []).map(a => [a.profile_id, a.client_id]))
  const assignedBy: Record<string, string | null> = {}
  ;((assegnazioni ?? []) as { task_id: string; assigned_by: string | null }[])
    .forEach(a => { assignedBy[a.task_id] = a.assigned_by })

  /* §512 — chi è «solo Social» e le task in cui compare: la regola è una, in
     `lib/social-lavori.ts` */
  const smm = (profiles ?? []).filter(p => p.app_role === 'smm').map(p => p.id as string)
  const { data: diSmm } = smm.length
    ? await supabase.from('task_assignees').select('task_id, profile_id').in('profile_id', smm)
    : { data: [] as { task_id: string; profile_id: string }[] }
  const perimetro = perimetroSocial(projects ?? [], profiles ?? [], (diSmm ?? []) as { task_id: string; profile_id: string }[])
  const social = ambito === 'social'
  const righe = ((tasks ?? []) as TaskRow[]).filter(t => taskSocial(t, perimetro) === social)
  const tappe = ((milestones ?? []) as MilestoneInput[]).filter(m => perimetro.progetti.has((m as { project_id: string }).project_id) === social)

  const serie = (await serieP).filter(r => (!!r.owner_id && perimetro.persone.has(r.owner_id)) === social)

  return (
    <TaskList
      serie={serie}
      rows={righe}
      titolo={social ? 'Task social' : undefined}
      clients={(clients ?? []).map((c: { id: string; company_name: string; display_name: string | null }) =>
        ({ id: c.id, name: c.display_name || c.company_name }))}
      projects={(projects ?? []) as { id: string; name: string; client_id: string | null }[]}
      workstreams={(workstreams ?? []) as { id: string; name: string; project_id: string }[]}
      milestones={tappe}
      assignedBy={assignedBy}
      profiles={(profiles ?? []).map(p => ({ ...p, client_id: clientOf.get(p.id) ?? null }))}
      canManage
      canCreateClient={canCreateClients(profile.app_role)}
      clientBase="/workspace/clienti"
      projectBase="/workspace/progetti"
    />
  )
}
