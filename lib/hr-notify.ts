/**
 * §520 — chi viene avvisato quando qualcuno invia una richiesta (ferie,
 * permesso, nota spese, documento).
 *
 * Gli admin e il super admin sempre. Un **manager** solo se ha un riporto
 * gerarchico con chi scrive: è il responsabile (`lead_id`) di un'unità
 * dell'organigramma di cui il richiedente è membro, o di una unità sopra di essa (§521). Un manager che non c'entra
 * non riceve niente: una campanella che suona per cose altrui insegna a
 * ignorarla. Mai a chi ha scritto la richiesta.
 *
 * Gate: `npx tsx lib/hr-notify.check.ts`.
 */
import { SUPER_ADMIN_EMAILS, isAdminRole } from './permissions'
import { antenati } from './org-chart'

export type PersonaHr = { id: string; email: string | null; app_role: string | null; is_active: boolean | null }
export type UnitaHr = { id: string; lead_id: string | null; parent_id?: string | null }
export type MembroHr = { unit_id: string; profile_id: string }

export function destinatariRichiesta(richiedente: string, profili: PersonaHr[], unita: UnitaHr[], membri: MembroHr[]): string[] {
  const unitaDelRichiedente = new Set(membri.filter(m => m.profile_id === richiedente).map(m => m.unit_id))
  // il responsabile della sua unità e di tutte quelle sopra: chi sta più in alto risponde anche del resto
  const sue = new Set<string>()
  unitaDelRichiedente.forEach(id => { sue.add(id); antenati(unita, id).forEach(a => sue.add(a)) })
  const responsabili = new Set(unita.filter(u => sue.has(u.id) && u.lead_id).map(u => u.lead_id!))
  return profili
    .filter(p => p.id !== richiedente && p.is_active !== false)
    .filter(p => SUPER_ADMIN_EMAILS.includes(p.email ?? '') || isAdminRole(p.app_role)
      || (p.app_role === 'manager' && responsabili.has(p.id)))
    .map(p => p.id)
}
