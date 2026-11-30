/**
 * §512 — il lavoro social ha il suo spazio dentro Social. La stessa regola
 * decide che cosa entra là e che cosa esce dagli elenchi **Progetti** e
 * **Task**: scritta due volte, un lavoro finirebbe in tutti e due i posti o in
 * nessuno. Dashboard, calendario, «Le mie attività» e scheda cliente non
 * cambiano: le scadenze non si perdono.
 *
 * - progetto social = `service_type` social;
 * - task social = di un progetto social, **oppure** in carico a una SMM «solo
 *   Social» (primaria o fra gli assegnatari), anche senza progetto.
 *
 * Gate: `npx tsx lib/social-lavori.check.ts`.
 */
import { isSocialProject } from './social'
import { isSocialOnly } from './permissions'

/** `lavoro` = gli elenchi generali, senza il social; `social` = solo il social */
export type Ambito = 'lavoro' | 'social'

export const progettiDi = <T extends { service_type?: string | null }>(progetti: T[], ambito: Ambito): T[] =>
  progetti.filter(p => isSocialProject(p) === (ambito === 'social'))

export type Perimetro = { progetti: Set<string>; persone: Set<string>; taskDiSmm: Set<string> }

export function perimetroSocial(
  progetti: { id: string; service_type?: string | null }[],
  profili: { id: string; app_role?: string | null }[],
  assegnazioni: { task_id: string; profile_id: string }[],
): Perimetro {
  const persone = new Set(profili.filter(p => isSocialOnly(p.app_role)).map(p => p.id))
  return {
    progetti: new Set(progetti.filter(isSocialProject).map(p => p.id)),
    persone,
    taskDiSmm: new Set(assegnazioni.filter(a => persone.has(a.profile_id)).map(a => a.task_id)),
  }
}

export const taskSocial = (t: { id: string; project_id?: string | null; assignee_id?: string | null }, p: Perimetro) =>
  (!!t.project_id && p.progetti.has(t.project_id)) || (!!t.assignee_id && p.persone.has(t.assignee_id)) || p.taskDiSmm.has(t.id)
