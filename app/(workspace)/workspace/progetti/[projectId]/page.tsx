import { createClient } from '@/lib/supabase/server'
import { conSmm } from '@/lib/social-lavori'
import { SalesHandoff } from '@/components/sales/SalesHandoff'
import { getSessionProfile } from '@/lib/auth'
import { redirect, notFound } from 'next/navigation'
import { ProjectDetailClient } from '@/components/projects/ProjectDetailClient'
import type {
  Project, ProjectWorkstream, Milestone, Task, RecurringTaskTemplate,
} from '@/lib/types/database'
import { INTERNAL_COARSE_ROLES, canGovernProjects, canManageClientPortal } from '@/lib/permissions'
import { ProjectPortalPanel } from '@/components/projects/ProjectPortalPanel'

export const revalidate = 0

export default async function WorkspaceProjectDetailPage({ params, searchParams }: { params: { projectId: string }; searchParams: { tab?: string } }) {
  const profile = await getSessionProfile()
  if (!profile) redirect('/login')
  if (profile.role !== 'team' && profile.role !== 'admin') redirect('/workspace')
  const supabase = await createClient()
  const userId = profile.id

  // Il cliente arriva in join col progetto, così l'intera pagina è un solo
  // giro: prima il progetto si leggeva da solo e tutto il resto aspettava.
  // RLS: se l'utente non può vederlo, single() torna vuoto → 404
  const [
    { data: project }, { data: workstreams }, { data: milestones },
    { data: tasks }, { data: recurring }, { data: members }, { data: profiles },
  ] = await Promise.all([
    supabase.from('projects')
      .select('*, client:clients(id, company_name, display_name)')
      .eq('id', params.projectId).is('deleted_at', null).maybeSingle(),
    supabase.from('project_workstreams').select('*').eq('project_id', params.projectId).order('sort_order'),
    supabase.from('milestones').select('*').eq('project_id', params.projectId).order('sort_order'),
    supabase.from('tasks').select('*').eq('project_id', params.projectId).is('deleted_at', null).order('created_at'),
    supabase.from('recurring_task_templates').select('*').eq('project_id', params.projectId).order('created_at'),
    supabase.from('project_members').select('profile_id, role_in_project').eq('project_id', params.projectId),
    supabase.from('profiles').select('id, full_name, avatar_url, avatar_color').eq('is_active', true).in('role', INTERNAL_COARSE_ROLES),
  ])

  if (!project) notFound()
  const client = (project as { client?: { company_name: string; display_name: string | null } | null }).client ?? null

  const memberIds = (members ?? []).map(m => m.profile_id)
  /* §339 — il governo è del ruolo, non della colonna: `role_in_project` è
     nullo su quasi tutte le righe, e la condizione che lo leggeva spegneva la
     pagina a ogni manager. La regola sta in `lib/permissions.ts`, una volta. */
  const canManageProject = canGovernProjects(profile)

  // §513 — sui progetti social si assegnano anche le SMM «solo Social»
  const persone = await conSmm(supabase, profiles, project)

  return (
    <><SalesHandoff projectId={params.projectId} />
    <ProjectDetailClient
      project={project as Project}
      clientName={(client?.display_name || client?.company_name) ?? '—'}
      workstreams={(workstreams ?? []) as ProjectWorkstream[]}
      milestones={(milestones ?? []) as Milestone[]}
      tasks={(tasks ?? []) as Task[]}
      recurring={(recurring ?? []) as RecurringTaskTemplate[]}
      memberIds={memberIds}
      profiles={(persone ?? []) as { id: string; full_name: string; avatar_url: string | null; avatar_color: string | null }[]}
      backHref="/workspace/progetti"
      canManageProject={canManageProject}
      canEditTasks
      initialTab={searchParams.tab === 'workstream' ? 'workstream'
        : searchParams.tab === 'panoramica' ? 'panoramica'
        : searchParams.tab === 'portale' ? 'portale' : undefined}
      /* §395 — stessa regola degli accessi al portale: il manager pubblica
         per le aziende che il workspace gli mostra, l'action ricontrolla */
      portale={canManageClientPortal(profile) && (project as Project).client_id ? (
        <ProjectPortalPanel project={project as Project}
          clientName={(client?.display_name || client?.company_name) ?? '—'} />
      ) : undefined}
    /></>
  )
}
