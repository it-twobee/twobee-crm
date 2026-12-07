/**
 * §533 — i permessi a tre livelli: **ruolo** (la responsabilità organizzativa),
 * **capacità** (cosa si può fare: leggere, decidere, esportare, invitare) e
 * **ambito** (su quali persone, clienti, progetti).
 *
 * La sola distinzione admin / manager / risorsa era troppo larga: un manager
 * social non riceve per questo Vendite, un responsabile gerarchico non legge i
 * cedolini dei suoi riporti perché li coordina, l'IT Manager riceve i feedback
 * senza vedere i dati HR. Qui sta l'elenco delle capacità **sensibili** e di chi
 * le ha; le pagine e le azioni chiamano `puo()` e `ambitoPersone()` invece di
 * riscrivere un controllo sui ruoli.
 *
 * Le regole valgono sulla barriera vera — pagina, azione, API, esportazione —,
 * non sulla voce di menu. Gate: `npx tsx lib/capacita.check.ts`.
 */
import { SUPER_ADMIN_EMAILS, isAdminRole } from './permissions'
import { antenati } from './org-chart'

export type CapacitaChiave =
  | 'hr.cedolini' | 'hr.richieste.decidere' | 'hr.richieste.vedere' | 'hr.performance'
  | 'vendite.portale' | 'vendite.governare' | 'vendite.invitare'
  | 'economics.leggere' | 'feedback.it' | 'sicurezza.governare' | 'privacy.pubblicare'

export type Ambito = 'tutti' | 'riporti' | 'proprio' | 'nessuno'

export type Soggetto = {
  email?: string | null
  app_role?: string | null
  /** `profile_permissions` concesse (`is_it_manager`, `is_sales_manager`, …) */
  permessi?: string[]
}

export const CAPACITA: { chiave: CapacitaChiave; nome: string; chi: string; nota: string }[] = [
  { chiave: 'hr.cedolini', nome: 'Leggere e gestire le buste paga', chi: 'Super admin, admin', nota: 'Un responsabile gerarchico non le legge per il solo fatto di coordinare. Ognuno vede le proprie.' },
  { chiave: 'hr.richieste.decidere', nome: 'Decidere ferie, permessi e note spese', chi: 'Super admin, admin', nota: 'Il manager vede le richieste dei suoi riporti e ne è avvisato, ma non decide.' },
  { chiave: 'hr.richieste.vedere', nome: 'Vedere le richieste HR', chi: 'Admin: tutte · manager: dei suoi riporti', nota: 'I riporti vengono dall’organigramma: l’area di cui è referente e quelle sotto.' },
  { chiave: 'hr.performance', nome: 'Vedere le valutazioni delle persone', chi: 'Super admin, admin', nota: '' },
  { chiave: 'vendite.portale', nome: 'Entrare in Vendite', chi: 'Super admin, admin, «solo Commerciale»', nota: 'Il team con il permesso sulle trattative lavora dal Commerciale del workspace.' },
  { chiave: 'vendite.governare', nome: 'Governare la pipeline (assegnare, eliminare, passare alla delivery)', chi: 'Super admin, admin, manager vendite', nota: 'Il manager vendite non esce da Vendite.' },
  { chiave: 'vendite.invitare', nome: 'Invitare altri commerciali', chi: 'Super admin, admin, manager vendite', nota: '' },
  { chiave: 'economics.leggere', nome: 'Leggere i numeri economici', chi: 'Super admin, admin', nota: 'Il manager no: le informazioni economiche compaiono solo agli autorizzati.' },
  { chiave: 'feedback.it', nome: 'Ricevere i feedback e trasformarli in task', chi: 'IT Manager (o il super admin se manca)', nota: 'Non dà accesso ai dati HR.' },
  { chiave: 'sicurezza.governare', nome: 'Politica del codice a due passaggi e azzeramento', chi: 'Super admin', nota: '' },
  { chiave: 'privacy.pubblicare', nome: 'Scrivere e pubblicare l’informativa', chi: 'Super admin', nota: 'È un atto del titolare.' },
]

const super_ = (s: Soggetto) => SUPER_ADMIN_EMAILS.includes(s.email ?? '') || s.app_role === 'super_admin'
const admin = (s: Soggetto) => super_(s) || isAdminRole(s.app_role)
const ha = (s: Soggetto, p: string) => !!s.permessi?.includes(p)

/** una capacità, per chi chiede: l'**ambito** si domanda a parte (`ambitoPersone`) */
export function puo(s: Soggetto, cap: CapacitaChiave): boolean {
  switch (cap) {
    case 'hr.cedolini': case 'hr.richieste.decidere': case 'hr.performance': case 'economics.leggere':
      return admin(s)
    case 'hr.richieste.vedere': return admin(s) || s.app_role === 'manager'
    case 'vendite.portale': return admin(s) || s.app_role === 'commerciale'
    case 'vendite.governare': case 'vendite.invitare':
      return admin(s) || (s.app_role === 'commerciale' && ha(s, 'is_sales_manager'))
    case 'feedback.it': return super_(s) || ha(s, 'is_it_manager')
    case 'sicurezza.governare': case 'privacy.pubblicare': return super_(s)
  }
}

export type UnitaScope = { id: string; lead_id: string | null; parent_id?: string | null }
export type MembroScope = { unit_id: string; profile_id: string }

/**
 * Di chi può occuparsi questa persona: `null` = di tutti; altrimenti l'insieme dei
 * suoi **riporti** — membri e referenti delle aree di cui è referente e di quelle
 * che ne dipendono — più lei. Chi non è admin né manager vede solo sé stesso.
 */
export function ambitoPersone(s: Soggetto & { id: string }, unita: UnitaScope[], membri: MembroScope[]): Set<string> | null {
  if (admin(s)) return null
  const mie = new Set([s.id])
  if (s.app_role !== 'manager') return mie
  const guidate = new Set(unita.filter(u => u.lead_id === s.id).map(u => u.id))
  // un'area dipende dalla mia se la mia è fra i suoi antenati
  const sotto = unita.filter(u => guidate.has(u.id) || antenati(unita, u.id).some(a => guidate.has(a))).map(u => u.id)
  const dentro = new Set(sotto)
  membri.filter(m => dentro.has(m.unit_id)).forEach(m => mie.add(m.profile_id))
  unita.filter(u => dentro.has(u.id) && u.lead_id).forEach(u => mie.add(u.lead_id!))
  return mie
}
