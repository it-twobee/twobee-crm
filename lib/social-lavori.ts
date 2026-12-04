/**
 * §512, §514 — il lavoro dei **progetti social** sta in Social → Lavori, ed esce
 * dagli elenchi Progetti e Task. La regola è una: il progetto è social. Tutto il
 * resto — anche le task di una SMM fuori dal social — resta dov'era. Dashboard,
 * calendario, «Le mie attività» e scheda cliente non cambiano.
 *
 * Gate: `npx tsx lib/social-lavori.check.ts`.
 */
import { isSocialProject } from './social'

export const progettiSocial = (progetti: { id: string; service_type?: string | null }[]) =>
  new Set(progetti.filter(isSocialProject).map(p => p.id))
export const senzaSocial = <T extends { service_type?: string | null }>(progetti: T[]) => progetti.filter(p => !isSocialProject(p))
export const diSocial = (riga: { project_id?: string | null }, social: Set<string>) => !!riga.project_id && social.has(riga.project_id)

/* ── che cosa si può fare in Social → Lavori ─────────────────────────────────
   Admin e manager governano; gli altri, SMM «solo Social» comprese, vedono i
   progetti dei clienti assegnati e lavorano ciò che hanno in carico. Struttura
   ed eliminazioni si fanno dalle pagine del progetto. */
export const STATI_TASK = ['da_fare', 'in_corso', 'in_review', 'richiesta_supporto', 'completato'] as const
export const STATI_MILESTONE = ['da_fare', 'in_corso', 'completata'] as const

export type ChiTask = { io: string; progettiVisibili: Set<string>; gestione: boolean; solaLettura: boolean }
export type TaskPermesso = { project_id?: string | null; assignee_id?: string | null; assegnatari: string[] }

/** è in carico a me: primario o fra gli assegnatari */
export const inCarico = (t: TaskPermesso, io: string) => t.assignee_id === io || t.assegnatari.includes(io)
export const puoVedereTask = (t: TaskPermesso, c: ChiTask) => inCarico(t, c.io) || (!!t.project_id && c.progettiVisibili.has(t.project_id))
/** nessuno la ha in carico: chi vede il progetto la lavora, altrimenti resta ferma a tutti */
export const senzaResponsabile = (t: TaskPermesso) => !t.assignee_id && !t.assegnatari.length
export const puoLavorareTask = (t: TaskPermesso, c: ChiTask) =>
  !c.solaLettura && (inCarico(t, c.io) || (c.gestione && puoVedereTask(t, c)) || (senzaResponsabile(t) && puoVedereTask(t, c)))
export const puoCreareIn = (projectId: string | null | undefined, c: ChiTask) => !c.solaLettura && !!projectId && c.progettiVisibili.has(projectId)
export const puoAssegnareTask = (t: TaskPermesso, c: ChiTask) => !c.solaLettura && c.gestione && !!t.project_id && c.progettiVisibili.has(t.project_id)

/* ── filtri ──────────────────────────────────────────────────────────────── */
export const FILTRI_LAVORO = ['aperte', 'ritardo', 'settimana', 'senza', 'fatte'] as const
export type FiltroLavoro = typeof FILTRI_LAVORO[number]
export function passa(t: { status: string; due_date: string | null; assignee_id: string | null; assegnatari: string[] }, f: FiltroLavoro, oggi: string): boolean {
  const aperta = t.status !== 'completato'
  if (f === 'fatte') return !aperta
  if (!aperta) return false
  if (f === 'ritardo') return !!t.due_date && t.due_date < oggi
  if (f === 'settimana') return !!t.due_date && t.due_date >= oggi && t.due_date <= new Date(Date.parse(`${oggi}T12:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10)
  if (f === 'senza') return !t.assignee_id && !t.assegnatari.length
  return true
}

/** le SMM «solo Social» si assegnano sui progetti social, e solo lì */
export async function conSmm<T>(
  db: { from: (t: string) => any }, profili: T[] | null, progetto: { service_type?: string | null } | null,
): Promise<T[]> {
  const base = profili ?? []
  if (!progetto || !isSocialProject(progetto)) return base
  const { data } = await db.from('profiles').select('id, full_name, avatar_url, avatar_color').eq('is_active', true).eq('app_role', 'smm')
  return [...base, ...((data ?? []) as T[])]
}
