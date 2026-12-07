import { createClient } from '@/lib/supabase/server'
import { getSessionUser, getSessionProfile } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { DashboardGrid } from '@/components/dashboard/DashboardGrid'
import type { DashboardData } from '@/components/dashboard/DashboardGrid'
import type { Client, Profile, ChatMessageWithSender, ChatChannel } from '@/lib/types/database'
import type { DashAlert, AlertSeverity } from '@/components/dashboard/AlertCenter'
import type { FocusItem } from '@/components/dashboard/DailyFocus'
import { SUPER_ADMIN_EMAILS } from '@/lib/permissions'
import { countsInStats, isLost, isPaused, pausedDays } from '@/lib/clients'
import { loadClientInvoiceHistory } from '@/lib/client-invoice-history'
import { risksFor, type RiskResult, type RiskRows } from '@/lib/risk'
import { Crown } from 'lucide-react'
import { PROFILE_COLUMNS } from '@/lib/profile-columns'

export const revalidate = 60

export default async function DashboardPage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')
  const supabase = await createClient()

  const profile = await getSessionProfile()
  if (!profile) redirect('/login')

  const isGod = SUPER_ADMIN_EMAILS.includes(profile.email)
  const appRole = isGod ? 'super_admin' : (profile.app_role ?? 'junior')
  const isAdminLevel = isGod || ['admin', 'manager'].includes(appRole)

  const twoMonthsAgoDate = new Date()
  twoMonthsAgoDate.setMonth(twoMonthsAgoDate.getMonth() - 2)
  twoMonthsAgoDate.setDate(1)
  const twoMonthsAgo = twoMonthsAgoDate.toISOString().slice(0, 10)

  // Supabase risolve con { error } invece di reject: logga per rendere osservabili i fallimenti.
  const noop = { data: null, error: null }
  const logErr = (label: string, err: unknown) =>
    console.error(`[dashboard] ${label}:`, err instanceof Error ? err.message : err)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const safe = (q: PromiseLike<unknown>, label = 'query') => Promise.resolve(q)
    .then((r: any) => { if (r?.error) logErr(label, r.error.message ?? r.error); return r })
    .catch((e) => { logErr(`${label} (throw)`, e); return noop }) as Promise<any>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const safeData = (q: PromiseLike<unknown>, label = 'query') => Promise.resolve(q)
    .then((r: any) => { if (r?.error) logErr(label, r.error.message ?? r.error); return r?.data ?? [] })
    .catch((e) => { logErr(`${label} (throw)`, e); return [] }) as Promise<any[]>

  const [
    clientsResult,
    assignmentsResult,
    allProfilesResult,
    membershipsResult,
    ticketsResult,
    urgentTicketsResult,
    kpiSnapshotResult,
    gridConfigResult,
  ] = await Promise.all([
    isAdminLevel
      ? safe(supabase.from('clients').select('*').order('company_name'), 'clients')
      : noop,
    !isAdminLevel
      ? safe(supabase.from('user_client_assignments').select('client_id').eq('user_id', user.id), 'assignments')
      : noop,
    isAdminLevel
      ? safe(supabase.from('profiles').select(PROFILE_COLUMNS).eq('is_active', true).order('full_name'), 'allProfiles')
      : noop,
    safe(supabase.from('channel_members').select('channel_id,last_read_at').eq('profile_id', user.id), 'memberships'),
    isAdminLevel
      ? safeData(supabase.from('tickets').select('status'), 'ticketsStatus')
      : Promise.resolve([]),
    isAdminLevel
      ? safe(supabase.from('tickets').select('id,title,sla_hours,created_at').in('status', ['aperto', 'in_lavorazione']).eq('priority', 'urgente').limit(2), 'urgentTickets')
      : noop,
    isAdminLevel
      ? safe(supabase.from('client_kpis')
          .select('client_id,month,mer,revenue_attributed,organic_sessions,uptime,leads_generated')
          .gte('month', twoMonthsAgo).order('month', { ascending: false }), 'kpiSnapshot')
      : noop,
    // La configurazione della griglia serve solo a questa pagina: si chiede qui
    // dentro, nel giro già parallelo, invece di allargare SESSION_PROFILE_COLUMNS
    // e portarla in ogni pagina del tool.
    safe(supabase.from('profiles').select('dashboard_config').eq('id', user.id).maybeSingle(), 'gridConfig'),
  ])

  // ─── Delivery: progetti, milestone, task ──────────────────────────────────
  const todayStr = new Date().toISOString().slice(0, 10)
  const in7Str = (() => { const d = new Date(); d.setDate(d.getDate() + 7); return d.toISOString().slice(0, 10) })()

  const [liveProjects, allMilestones, allTasks, myAssignments, riskStreams, riskInst, riskHistory] = await Promise.all([
    safeData(supabase.from('projects').select('id, name, client_id, status')
      .in('status', ['active', 'draft', 'on_hold']).is('deleted_at', null), 'liveProjects'),
    safeData(supabase.from('milestones')
      .select('id, project_id, workstream_id, title, due_date, status, milestone_type'), 'milestones'),
    safeData(supabase.from('tasks')
      .select('id, project_id, client_id, title, status, priority, due_date, assignee_id, is_recurring_instance')
      .is('deleted_at', null), 'tasks'),
    safeData(supabase.from('task_assignees').select('task_id').eq('profile_id', user.id), 'myAssignments'),
    /* §197: il rischio cliente si calcola qui e non si legge da
       `clients.risk_score`, ferma a zero da quando la 146 ha droppato il
       motore. Tre letture piccole nella stessa ondata: senza, gli insight
       «alto rischio» e «in deterioramento» non si accendono mai. */
    isAdminLevel ? safeData(supabase.from('revenue_streams').select('id, client_id, status, end_date'), 'riskStreams') : Promise.resolve([]),
    isAdminLevel ? safeData(supabase.from('revenue_installments').select('stream_id, amount, paid, due_month'), 'riskInst') : Promise.resolve([]),
    isAdminLevel ? loadClientInvoiceHistory(new Date().toISOString().slice(0, 10)).catch(() => null) : Promise.resolve(null),
  ])

  type P = { id: string; name: string; client_id: string | null; status: string }
  type M = { id: string; project_id: string; workstream_id: string | null; title: string; due_date: string | null; status: string; milestone_type: string }
  type T = { id: string; project_id: string | null; client_id: string | null; title: string; status: string; priority: string; due_date: string | null; assignee_id: string | null; is_recurring_instance: boolean }

  const projs = liveProjects as P[]
  const liveIds = new Set(projs.map(p => p.id))
  const msLive = (allMilestones as M[]).filter(m => liveIds.has(m.project_id))
  const tkLive = (allTasks as T[]).filter(t => !t.project_id || liveIds.has(t.project_id))
  const openTk = tkLive.filter(t => t.status !== 'completato')

  const lateProjectIds = new Set(
    openTk.filter(t => t.project_id && t.due_date && t.due_date < todayStr).map(t => t.project_id as string),
  )
  const delivery = {
    liveProjects: projs.length,
    lateProjects: lateProjectIds.size,
    milestonesSoon: msLive.filter(m => m.milestone_type === 'delivery' && m.status !== 'completata'
      && m.due_date && m.due_date >= todayStr && m.due_date <= in7Str).length,
    milestonesLate: msLive.filter(m => m.status !== 'completata' && m.due_date && m.due_date < todayStr).length,
    tasksOverdue: openTk.filter(t => t.due_date && t.due_date < todayStr).length,
    tasksUnassigned: openTk.filter(t => !t.assignee_id).length,
    tasksOpen: openTk.length,
    tasksDone: tkLive.length - openTk.length,
  }

  const projById = new Map(projs.map(p => [p.id, p]))
  // il nome cliente arriva dalla lista admin: la griglia è comunque solo per loro
  const clientNameById = new Map(
    ((clientsResult.data ?? []) as Client[]).map(c => [c.id, c.display_name || c.company_name]),
  )
  const nextDeliveries = msLive
    .filter(m => m.milestone_type === 'delivery' && m.status !== 'completata' && m.due_date)
    .sort((a, b) => (a.due_date! < b.due_date! ? -1 : 1))
    .slice(0, 8)
    .map(m => {
      const p = projById.get(m.project_id)
      return {
        id: m.id, title: m.title,
        project: p?.name ?? 'Progetto',
        client: p?.client_id ? (clientNameById.get(p.client_id) ?? '—') : 'Interno',
        dueDate: m.due_date!,
        href: m.workstream_id ? `/progetti/${m.project_id}/workstream/${m.workstream_id}?ms=${m.id}` : `/progetti/${m.project_id}`,
      }
    })

  const mineIds = new Set((myAssignments as { task_id: string }[]).map(r => r.task_id))
  const myOpen = (allTasks as T[]).filter(t =>
    t.status !== 'completato' && (t.assignee_id === user.id || mineIds.has(t.id)))
  const myOverdue = myOpen.filter(t => t.due_date && t.due_date < todayStr).length
  const myDay = myOpen
    .filter(t => t.due_date && t.due_date <= in7Str)
    .sort((a, b) => (a.due_date! < b.due_date! ? -1 : 1))
    .slice(0, 8)
    .map(t => ({
      id: t.id, title: t.title, dueDate: t.due_date, priority: t.priority,
      where: t.project_id ? (projById.get(t.project_id)?.name ?? 'Progetto') : 'Task ad hoc',
      recurring: !!t.is_recurring_instance,
    }))

  // Clienti non-admin: solo quelli assegnati
  let clients: Client[] = (clientsResult.data ?? []) as Client[]
  if (!isAdminLevel && assignmentsResult.data?.length) {
    const ids = assignmentsResult.data.map((a: { client_id: string }) => a.client_id)
    const { data, error } = await supabase.from('clients').select('*').in('id', ids).order('company_name')
    if (error) logErr('clientsAssigned', error.message)
    clients = (data ?? []) as Client[]
  }

  // Ultimi messaggi delle chat di cui l'utente è membro
  const memberships = membershipsResult.data ?? []
  const channelIds = memberships.map((m: { channel_id: string }) => m.channel_id)
  let recentMessages: DashboardData['recentMessages'] = []
  if (channelIds.length > 0) {
    const { data: msgs, error } = await supabase.from('chat_messages')
      .select('*, sender:profiles!chat_messages_sender_id_fkey(id,full_name,avatar_url), channel:chat_channels(id,name,type)')
      .in('channel_id', channelIds).eq('is_deleted', false)
      .order('created_at', { ascending: false }).limit(10)
    if (error) logErr('chatMessages', error.message)
    recentMessages = (msgs ?? []) as unknown as (ChatMessageWithSender & { channel: Pick<ChatChannel, 'id' | 'name' | 'type'> | null })[]
  }

  // I persi escono da ogni conto e da ogni alert: restano solo nel churn del
  // pannello rischio. §176: i fermi neanche — ma il loro MRR sospeso è la cosa
  // che si recupera con una telefonata, quindi si mostra invece di sparire.
  const externalClients = clients.filter(countsInStats)
  const lostClients   = clients.filter(c => !c.is_internal && isLost(c))
  const pausedClients = clients.filter(c => !c.is_internal && isPaused(c))
  const mrr           = externalClients.reduce((s, c) => s + (c.mrr ?? 0), 0)
  const pausedMrr     = pausedClients.reduce((s, c) => s + (c.mrr ?? 0), 0)
  const clientsAtRisk = externalClients.filter(c => c.client_label === 'in_bilico').length

  /* §197: un punteggio per cliente, dalle stesse quattro tabelle che legge la
     lista clienti — così i due posti non possono dire numeri diversi. */
  const risks = risksFor({
    clients: [...externalClients, ...pausedClients] as RiskRows['clients'],
    streams: riskStreams as RiskRows['streams'],
    installments: riskInst as RiskRows['installments'],
    history: riskHistory?.history ?? {},
  })
  const clientsLost   = lostClients.length
  const allProfiles   = (allProfilesResult.data ?? []) as Profile[]

  const ticketsAll      = ticketsResult as { status: string }[]
  const ticketsOpen     = ticketsAll.filter(t => !['risolto', 'chiuso'].includes(t.status)).length
  const ticketsResolved = ticketsAll.filter(t => ['risolto', 'chiuso'].includes(t.status)).length

  // ─── Alert ────────────────────────────────────────────────────
  const alerts: DashAlert[] = []
  if (isAdminLevel) {
    for (const c of externalClients.filter(c => c.client_label === 'in_bilico').slice(0, 2)) {
      alerts.push({ id: `client-${c.id}`, severity: 'attenzione', icon: 'client', title: `Cliente in bilico — ${c.company_name}`, detail: `MRR a rischio: €${c.mrr?.toLocaleString('it-IT') ?? 0}/mese`, href: `/clienti/${c.id}` })
    }
    for (const c of pausedClients.filter(c => (pausedDays(c.paused_at) ?? 0) > 60).slice(0, 2)) {
      const d = pausedDays(c.paused_at)
      alerts.push({
        id: `paused-${c.id}`, severity: 'attenzione', icon: 'client',
        title: `Fermo da ${d} giorni — ${c.company_name}`,
        detail: `€${c.mrr?.toLocaleString('it-IT') ?? 0}/mese sospesi. Un rapporto che nessuno richiama diventa un rapporto perso.`,
        href: `/clienti/${c.id}`,
      })
    }
    for (const t of urgentTicketsResult.data ?? []) {
      const elapsed = (Date.now() - new Date(t.created_at).getTime()) / 3600000
      if (elapsed > (t.sla_hours ?? 24) * 0.7) {
        alerts.push({ id: `ticket-${t.id}`, severity: elapsed > (t.sla_hours ?? 24) ? 'critico' : 'attenzione', icon: 'ticket', title: `SLA ${elapsed > (t.sla_hours ?? 24) ? 'superato' : 'quasi superato'} — ${t.title}`, detail: `${Math.round(elapsed)}h / ${t.sla_hours ?? 24}h SLA`, href: '/customer-care/tickets' })
      }
    }
  }
  const orderSeverity: Record<AlertSeverity, number> = { critico: 0, attenzione: 1, info: 2 }
  alerts.sort((a, b) => orderSeverity[a.severity] - orderSeverity[b.severity])

  // ─── Daily Focus ──────────────────────────────────────────────
  const focusItems: FocusItem[] = []
  if (isAdminLevel && clientsAtRisk > 0)
    focusItems.push({ id: 'focus-clients-risk', text: `${clientsAtRisk} client${clientsAtRisk > 1 ? 'i' : 'e'} a rischio — intervieni`, href: '/clienti', source: 'Salute clienti', priority: 'alta' })
  if (isAdminLevel && ticketsOpen > 3)
    focusItems.push({ id: 'focus-tickets', text: `${ticketsOpen} ticket aperti da smaltire`, href: '/customer-care/tickets', source: 'Customer Care', priority: 'media' })
  if (myOverdue > 0)
    focusItems.push({ id: 'focus-mine', text: `${myOverdue} tue attività in ritardo`, href: '/le-mie-attivita', source: 'Le mie attività', priority: 'alta' })
  if (delivery.milestonesLate > 0)
    focusItems.push({ id: 'focus-ms-late', text: `${delivery.milestonesLate} milestone scadute`, href: '/progetti', source: 'Delivery', priority: 'alta' })
  else if (delivery.milestonesSoon > 0)
    focusItems.push({ id: 'focus-ms-soon', text: `${delivery.milestonesSoon} consegne entro 7 giorni`, href: '/progetti', source: 'Delivery', priority: 'media' })
  if (delivery.tasksUnassigned > 0)
    focusItems.push({ id: 'focus-unassigned', text: `${delivery.tasksUnassigned} task senza assegnatario`, href: '/progetti', source: 'Delivery', priority: 'media' })

  const greetingName = profile.full_name.split(' ')[0]
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Buongiorno' : hour < 18 ? 'Buon pomeriggio' : 'Buonasera'

  const aiContext = {
    mrr,
    clientsCount: externalClients.length,
    clientsAtRisk,
    clientsLost,
    clientsPaused: pausedClients.length,
    pausedMrr,
    alertsCount: alerts.length,
    tasksDueSoon: delivery.tasksOverdue + delivery.milestonesSoon,
    projectsCount: delivery.liveProjects,
    topAlerts: alerts.slice(0, 4).map(a => ({ title: a.title, severity: a.severity })),
    clients: externalClients.slice(0, 20).map(c => ({ name: c.company_name, label: c.client_label ?? 'stabile', mrr: c.mrr, type: c.client_type ?? 'growth', id: c.id })),
  }

  type RawKpi = { client_id: string; month: string; mer?: number | null; revenue_attributed?: number | null; organic_sessions?: number | null; uptime?: number | null; leads_generated?: number | null }
  const kpiSnapshot = ((kpiSnapshotResult.data ?? []) as RawKpi[]).map(k => ({
    ...k,
    company_name: clients.find(c => c.id === k.client_id)?.company_name ?? '—',
    client_type: clients.find(c => c.id === k.client_id)?.client_type ?? 'growth',
  }))

  const dashboardData: DashboardData = {
    aiContext,
    focusItems,
    greetingName,
    alerts,
    clients: externalClients,
    lostClients,
    pausedClients,
    pausedMrr,
    mrr,
    allProfiles,
    clientsAtRisk,
    clientsLost,
    risks,
    ticketsOpen,
    ticketsResolved,
    recentMessages,
    kpiSnapshot,
    delivery,
    nextDeliveries,
    myDay,
    myOverdue,
    isAdmin: isAdminLevel,
    isSuperAdmin: isGod,
    userId: user.id,
  }

  return (
    <div className="p-4 sm:p-5 lg:p-8 min-h-screen">

      {/* ── Header ── */}
      <div className="flex items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-text-primary font-heading tracking-tight">{greeting}, {greetingName}</h1>
          <p className="text-text-secondary text-xs mt-1">
            {new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}
            {isAdminLevel && ` · ${externalClients.length} clienti · ${delivery.liveProjects} progetti in corso · ${allProfiles.length} nel team`}
            {!isAdminLevel && ` · ${externalClients.length} clienti assegnati`}
          </p>
          {isAdminLevel && (
            <p className="text-xs mt-1.5 font-semibold">
              {myOverdue > 0 || delivery.milestonesLate > 0 ? (
                <span className="text-error">
                  {[myOverdue > 0 && `${myOverdue} tue attività in ritardo`,
                    delivery.milestonesLate > 0 && `${delivery.milestonesLate} milestone scadute`]
                    .filter(Boolean).join(' · ')}
                </span>
              ) : delivery.milestonesSoon > 0 ? (
                <span className="text-warning">{delivery.milestonesSoon} consegne entro 7 giorni</span>
              ) : (
                <span className="text-success">Nessuna consegna in ritardo.</span>
              )}
            </p>
          )}
        </div>
        {isGod && (
          <div className="flex items-center gap-1.5 bg-gold/[0.08] border border-gold/[0.15] rounded-xl px-3 py-1.5">
            <Crown className="w-3.5 h-3.5 text-gold-text" />
            <span className="text-xs font-black text-gold-text">GOD MODE</span>
          </div>
        )}
      </div>

      {isAdminLevel
        ? <DashboardGrid data={dashboardData} initialConfig={(gridConfigResult?.data?.dashboard_config ?? null) as import('@/components/dashboard/DashboardGrid').DashboardConfig | null} />
        : (
          <div className="bg-surface border border-border rounded-2xl p-8 text-center">
            <p className="text-sm text-text-secondary">
              La dashboard operativa verrà ricostruita insieme al nuovo flusso di progetto.
            </p>
          </div>
        )}
    </div>
  )
}
