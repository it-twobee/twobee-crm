import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import type { Lavori, MilestoneLavoro, TaskLavoro } from './social-ped-types'
import { isSocialProject } from './social'

/* §513, §514 — i lavori di Social, letti dal server (agli account «solo Social»
   il database resta chiuso). Entrano i progetti social dei clienti assegnati
   (passati già filtrati da `caricaSocial`) e le task in carico, ovunque siano.
   Si chiedono solo le colonne che si mostrano: niente economics. */

const CAMPI_TASK = 'id, title, status, due_date, project_id, milestone_id, assignee_id, client_id'

async function aBlocchi<T>(valori: string[], leggi: (blocco: string[], da: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = []
  for (let i = 0; i < valori.length; i += 100) {
    for (let da = 0; ; da += 1000) {
      const r = await leggi(valori.slice(i, i + 100), da)
      if (r.error) throw new Error(r.error.message)
      const righe = (r.data ?? []) as T[]
      out.push(...righe)
      if (righe.length < 1000) break
    }
  }
  return out
}

export async function caricaLavori(io: string, progetti: { id: string; client_id: string; name: string }[], nomeCliente: Map<string, string>): Promise<Lavori> {
  const db = createAdminClient()
  const idProgetti = progetti.map(p => p.id)
  const mie = await aBlocchi<{ task_id: string }>([io], (b, da) => db.from('task_assignees').select('task_id').in('profile_id', b).order('task_id').range(da, da + 999))
  const [diProgetto, assegnate, primarie, corsie] = await Promise.all([
    aBlocchi<TaskLavoro>(idProgetti, (b, da) => db.from('tasks').select(CAMPI_TASK).in('project_id', b).is('deleted_at', null).order('id').range(da, da + 999)),
    aBlocchi<TaskLavoro>(mie.map(m => m.task_id), (b, da) => db.from('tasks').select(CAMPI_TASK).in('id', b).is('deleted_at', null).order('id').range(da, da + 999)),
    aBlocchi<TaskLavoro>([io], (b, da) => db.from('tasks').select(CAMPI_TASK).in('assignee_id', b).is('deleted_at', null).order('id').range(da, da + 999)),
    aBlocchi<{ id: string; project_id: string }>(idProgetti, (b, da) => db.from('project_workstreams').select('id, project_id').in('project_id', b).order('id').range(da, da + 999)),
  ])
  const task = Array.from(new Map([...diProgetto, ...assegnate, ...primarie].map(t => [t.id, t])).values())
  // le proprie task fuori dal perimetro dicono se il loro progetto è social
  const visti = new Set(idProgetti)
  const altriProgetti = Array.from(new Set(task.map(t => t.project_id).filter((x): x is string => !!x && !visti.has(x))))
  const nomiP = await aBlocchi<{ id: string; name: string; service_type: string }>(altriProgetti, (b, da) => db.from('projects').select('id, name, service_type').in('id', b).order('id').range(da, da + 999))
  const social = new Set([...idProgetti, ...nomiP.filter(isSocialProject).map(p => p.id)])
  const legami = await aBlocchi<{ task_id: string; profile_id: string }>(task.map(t => t.id), (b, da) =>
    db.from('task_assignees').select('task_id, profile_id').in('task_id', b).order('task_id').range(da, da + 999))
  const persone = new Map<string, string[]>()
  for (const l of legami) persone.set(l.task_id, [...(persone.get(l.task_id) ?? []), l.profile_id])

  const progettoDi = new Map(corsie.map(w => [w.id, w.project_id]))
  const milestone = (await aBlocchi<Omit<MilestoneLavoro, 'project_id'> & { workstream_id: string }>(corsie.map(w => w.id), (b, da) =>
    db.from('milestones').select('id, workstream_id, title, status, due_date, owner_id, approval_required, milestone_type').in('workstream_id', b).order('id').range(da, da + 999)))
    .map(({ workstream_id, ...m }) => ({ ...m, project_id: progettoDi.get(workstream_id)! }))
    .sort((a, b) => (a.due_date ?? '9').localeCompare(b.due_date ?? '9'))

  // le proprie task fuori dai progetti assegnati dicono di chi sono, e nient'altro
  const altriClienti = Array.from(new Set(task.map(t => t.client_id).filter((x): x is string => !!x && !nomeCliente.has(x))))
  const nomiC = await aBlocchi<{ id: string; company_name: string; display_name: string | null }>(altriClienti, (b, da) => db.from('clients').select('id, company_name, display_name').in('id', b).order('id').range(da, da + 999))
  const contesti = Object.fromEntries([
    ...nomiP.map(p => [p.id, p.name] as const),
    ...nomiC.map(c => [c.id, c.display_name || c.company_name] as const),
    ...Array.from(nomeCliente.entries()),
  ])
  return {
    progetti: progetti.map(p => ({ id: p.id, client_id: p.client_id, nome: p.name, cliente: nomeCliente.get(p.client_id) ?? '' })),
    milestone, task: task.map(t => ({ ...t, assegnatari: persone.get(t.id) ?? [], social: !!t.project_id && social.has(t.project_id) })), contesti,
  }
}
