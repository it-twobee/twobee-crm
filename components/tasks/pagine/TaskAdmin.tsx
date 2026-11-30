import { createClient } from '@/lib/supabase/server'
import { getSessionUser, getSessionProfile } from '@/lib/auth'
import { canCreateClients } from '@/lib/permissions'
import { redirect } from 'next/navigation'
import { TaskList, type TaskRow } from '@/components/tasks/TaskList'
import { caricaSerieAdHoc } from '@/lib/serie-ad-hoc'
import type { MilestoneInput } from '@/lib/task-board'
import { perimetroSocial, taskSocial, type Ambito } from '@/lib/social-lavori'

/* §512 — la stessa pagina due volte: senza il social in «Task», solo il social
   dentro Social */
export async function TaskAdmin({ ambito }: { ambito: Ambito }) {
  const user = await getSessionUser()
  if (!user) redirect('/login')
  const supabase = await createClient()
  const profile = await getSessionProfile()
  if (profile?.role !== 'admin') redirect('/dashboard')
  // §501 — tutte le serie ad hoc: la sezione Task contiene tutto il lavoro (§340)
  const serieP = caricaSerieAdHoc(supabase, { io: user.id, admin: true, soloMie: false })

  const [{ data: tasks }, { data: clients }, { data: projects }, { data: profiles }, { data: workstreams }, { data: assignments }, { data: assegnazioni }, { data: milestones }] = await Promise.all([
    /* §340 — **tutte**, non le sole ad hoc. La sezione rispondeva a metà della
       domanda «cosa c'è da fare», e l'altra metà stava nella scheda di ogni
       progetto: per vedere il carico di una persona bisognava sapere già dove
       cercarlo. `task_type` e `project_id` restano, e il selettore in pagina
       rifà la separazione quando serve. */
    supabase.from('tasks')
      // §283 — `completed_at` serve alla sezione delle completate: senza, non si
      // sa da quando contare i sessanta giorni né quando è stata chiusa
      .select('id, client_id, title, description, status, priority, due_date, visibility, assignee_id, created_at, completed_at, task_type, project_id, milestone_id, workstream_id')
      .is('deleted_at', null)
      .order('created_at', { ascending: false }),
    supabase.from('clients').select('id, company_name, display_name').order('company_name'),
    // §346 — `client_id` del progetto: la milestone non ce l'ha, e senza le
    // tappe non si filtrano per cliente come tutto il resto della pagina
    supabase.from('projects').select('id, name, client_id, service_type').order('name'),
    supabase.from('profiles').select('id, full_name, avatar_url, app_role').eq('is_active', true).order('full_name'),
    // §346 — i nomi delle corsie: sulla riga della task il workstream è l'unica
    // cosa che distingue due lavori dello stesso progetto
    supabase.from('project_workstreams').select('id, name, project_id'),
    // referenti lato cliente: servono a sapere a quale anagrafica appartengono
    supabase.from('client_assignments').select('profile_id, client_id'),
    /* §347 — chi ha assegnato: sta su `task_assignees`, che è la sorgente
       canonica dell'assegnazione. Solo il titolare, che è quello che la riga
       mostra. `assigned_by` nullo = assegnata prima della 231. */
    supabase.from('task_assignees').select('task_id, assigned_by').eq('is_primary_owner', true),
    /* §346 — le tappe. Le `system` le scarta `tappeRows`, non la query: la
       regola di cosa è una tappa sta in un posto solo, e le tre pagine che la
       chiedono non devono ricordarsene una per una. */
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
      clients={(clients ?? []).map(c => ({ id: c.id, name: c.display_name || c.company_name }))}
      projects={(projects ?? []) as { id: string; name: string; client_id: string | null }[]}
      workstreams={(workstreams ?? []) as { id: string; name: string; project_id: string }[]}
      milestones={tappe}
      assignedBy={assignedBy}
      profiles={(profiles ?? []).map(p => ({ ...p, client_id: clientOf.get(p.id) ?? null }))}
      canManage
      canCreateClient={canCreateClients(profile?.app_role)}
    />
  )
}
