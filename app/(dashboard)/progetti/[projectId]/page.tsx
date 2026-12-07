import { createClient } from '@/lib/supabase/server'
import { conSmm } from '@/lib/social-lavori'
import { SalesHandoff } from '@/components/sales/SalesHandoff'
import { getSessionUser, getSessionProfile } from '@/lib/auth'
import { redirect, notFound } from 'next/navigation'
import { ProjectDetailClient } from '@/components/projects/ProjectDetailClient'
import { ProjectEconomics } from '@/components/projects/ProjectEconomics'
import { ProjectPortalPanel } from '@/components/projects/ProjectPortalPanel'
import { INTERNAL_COARSE_ROLES, canManageClientPortal } from '@/lib/permissions'
import { accordiDelProgetto, type RevenueStream, type Installment, type Coverage, type Shares } from '@/lib/revenue'
import type { CostItem, CostActual } from '@/lib/costs'
import { supplierCosts } from '@/lib/project-supplier-costs'
import { monthKey } from '@/lib/pl'
import type {
  Project, ProjectWorkstream, Milestone, Task, RecurringTaskTemplate,
} from '@/lib/types/database'

export const revalidate = 0

export default async function ProjectDetailPage({ params, searchParams }: { params: { projectId: string }; searchParams: { tab?: string } }) {
  const user = await getSessionUser()
  if (!user) redirect('/login')
  const supabase = await createClient()
  const profile = await getSessionProfile()
  if (profile?.role !== 'admin') redirect('/dashboard')

  const { data: project } = await supabase
    .from('projects').select('*').eq('id', params.projectId).is('deleted_at', null).single()
  if (!project) notFound()

  const [
    { data: client }, { data: workstreams }, { data: milestones },
    { data: tasks }, { data: recurring }, { data: members }, { data: profiles },
  ] = await Promise.all([
    supabase.from('clients').select('id, company_name, display_name').eq('id', project.client_id).single(),
    supabase.from('project_workstreams').select('*').eq('project_id', params.projectId).order('sort_order'),
    supabase.from('milestones').select('*').eq('project_id', params.projectId).order('sort_order'),
    supabase.from('tasks').select('*').eq('project_id', params.projectId).is('deleted_at', null).order('created_at'),
    supabase.from('recurring_task_templates').select('*').eq('project_id', params.projectId).order('created_at'),
    supabase.from('project_members').select('profile_id, role_in_project').eq('project_id', params.projectId),
    supabase.from('profiles').select('id, full_name, avatar_url, avatar_color').eq('is_active', true).in('role', INTERNAL_COARSE_ROLES),
  ])

  const memberIds = (members ?? []).map(m => m.profile_id)

  // Economics: solo admin, e degrada in silenzio se la 164/165 non è applicata
  /* Un accordo condiviso (§188, §531) può avere questo progetto solo nel ponte: leggere
     soltanto `project_id` lo faceva sparire dalla scheda di chi non è il «principale». */
  const { data: mioPonte } = await supabase.from('revenue_stream_projects')
    .select('stream_id').eq('project_id', params.projectId)
  const sharedIds = (mioPonte ?? []).map((r: { stream_id: string }) => r.stream_id)
  const { data: streams, error: streamErr } = await supabase
    .from('revenue_streams').select('*')
    .or(sharedIds.length ? `project_id.eq.${params.projectId},id.in.(${sharedIds.join(',')})` : `project_id.eq.${params.projectId}`)
    .order('created_at')
  const { data: ponteAccordi } = sharedIds.length
    ? await supabase.from('revenue_stream_projects').select('stream_id, project_id, share_pct').in('stream_id', sharedIds)
    : { data: [] }
  const { data: installments } = streamErr || !(streams ?? []).length
    ? { data: [] }
    : await supabase.from('revenue_installments')
        .select('*').in('stream_id', (streams ?? []).map(s => s.id)).order('due_month')
  const { data: services } = streamErr
    ? { data: [] }
    : await supabase.from('service_catalog')
        .select('id, service_type, service_subtype, label, standard_price, price_unit, area')
        .eq('is_active', true).order('area').order('sort_order')

  // §173: lavorazioni affidate fuori + quanto ne è già uscito nel mese in corso.
  // Se la 171/173 non è applicata le query danno errore e restano liste vuote:
  // la scheda economics funziona lo stesso, senza il blocco margine.
  const plMonth = monthKey(new Date())
  const { data: costItems } = await supabase.from('cost_items').select('*').eq('project_id', params.projectId).order('sort_order')
  // il consuntivo sono le fatture ricevute dei fornitori del progetto (§519): niente righe del vecchio conto economico
  const [{ data: allSupplierItems }, { data: receivedRows }] = await Promise.all([
    supabase.from('cost_items').select('id, project_id, supplier, is_active').not('project_id', 'is', null),
    supabase.from('invoices').select('id, number, issued_on, counterparty_name, taxable, sign, paid_on, excluded_reason')
      .eq('direction', 'ricevuta').gte('issued_on', plMonth).lt('issued_on', `${new Date(new Date(plMonth).setMonth(new Date(plMonth).getMonth() + 1)).toISOString().slice(0, 7)}-01`),
  ])
  const { actuals: costActuals } = supplierCosts(params.projectId, plMonth,
    ((receivedRows ?? []) as Record<string, unknown>[]).map(r => ({ id: String(r.id), number: String(r.number ?? ''), issuedOn: String(r.issued_on), counterparty: String(r.counterparty_name ?? ''), taxable: Number(r.taxable ?? 0), sign: r.sign === -1 ? -1 : 1, paidOn: (r.paid_on as string) ?? null, excluded: !!r.excluded_reason })),
    (allSupplierItems ?? []) as { id: string; project_id: string | null; supplier: string | null; is_active: boolean }[])

  // gli altri lavori dello stesso cliente con la loro quotazione: un progetto
  // attivo che nessuno ha quotato non deve restare invisibile
  const { data: others } = streamErr || !project.client_id
    ? { data: [] }
    : await supabase.from('projects').select('id, name, status')
        .eq('client_id', project.client_id).is('deleted_at', null)
        .neq('id', params.projectId).order('created_at', { ascending: false })
  const otherIds = (others ?? []).map((p: { id: string }) => p.id)
  /* gli accordi del cliente per intero + il loro ponte: un fratello coperto solo da un accordo
     condiviso non è «da quotare», e il suo valore è la sua quota, non l'importo intero */
  const { data: clientStreams } = otherIds.length && project.client_id
    ? await supabase.from('revenue_streams').select('*').eq('client_id', project.client_id)
    : { data: [] }
  const { data: clientBridge } = (clientStreams ?? []).length
    ? await supabase.from('revenue_stream_projects').select('stream_id, project_id, share_pct')
        .in('stream_id', (clientStreams ?? []).map((x: { id: string }) => x.id))
    : { data: [] }
  const sibCoverage: Coverage = new Map()
  const sibShares: Shares = new Map()
  for (const r of (clientBridge ?? []) as { stream_id: string; project_id: string; share_pct: number | string | null }[]) {
    sibCoverage.set(r.stream_id, [...(sibCoverage.get(r.stream_id) ?? []), r.project_id])
    const per = sibShares.get(r.stream_id) ?? new Map<string, number | null>()
    per.set(r.project_id, r.share_pct === null ? null : Number(r.share_pct))
    sibShares.set(r.stream_id, per)
  }
  const siblings = (others ?? []).map((p: { id: string; name: string; status: string }) => {
    const own = accordiDelProgetto((clientStreams ?? []) as RevenueStream[], p.id, sibCoverage, sibShares)
    return {
      id: p.id, name: p.name, status: p.status,
      contracts: own.length,
      recurring: own.filter(s => s.billing === 'recurring' && s.status === 'attivo')
        .reduce((n, s) => n + Number(s.amount ?? 0), 0),
      oneOff: own.filter(s => s.billing === 'one_off' && s.status !== 'bozza')
        .reduce((n, s) => n + Number(s.amount ?? 0), 0),
    }
  })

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
      /* §342 — `panoramica` ora è una scelta esplicita: il default è passato
         alle workstream, quindi un link che la voleva deve poterla chiedere. */
      initialTab={searchParams.tab === 'workstream' ? 'workstream'
        : searchParams.tab === 'economics' ? 'economics'
        : searchParams.tab === 'panoramica' ? 'panoramica'
        : searchParams.tab === 'portale' ? 'portale' : undefined}
      /* §395 — la pubblicazione è un gesto di chi tiene il rapporto: stessa
         regola degli accessi al portale, e solo su un progetto di un cliente */
      portale={canManageClientPortal(profile) && project.client_id ? (
        <ProjectPortalPanel project={project as Project}
          clientName={(client?.display_name || client?.company_name) ?? '—'} />
      ) : undefined}
      /* §176: l'economics nasce dal cliente. Un progetto interno o esterno non
         ha un accordo economico da gestire: la scheda non compare proprio */
      economics={streamErr || !project.client_id ? undefined : (
        <ProjectEconomics
          projectId={params.projectId}
          clientId={project.client_id ?? null}
          projectKind={project.area === 'digital' ? 'digital' : 'growth'}
          projectStart={project.start_date}
          projectEnd={project.target_end_date}
          streams={(streams ?? []) as RevenueStream[]}
          installments={(installments ?? []) as Installment[]}
          copertura={(ponteAccordi ?? []) as { stream_id: string; project_id: string; share_pct: number | null }[]}
          services={(services ?? []) as never}
          profiles={(persone ?? []) as { id: string; full_name: string }[]}
          canEdit
          siblings={siblings}
          costItems={(costItems ?? []) as CostItem[]}
          costActuals={(costActuals ?? []) as CostActual[]}
        />
      )}
    /></>
  )
}
