import { isAdminRole } from '@/lib/permissions'

/**
 * §583 — gli inviti a indirizzi **esterni** (il cliente, il videomaker) negli eventi di calendario.
 *
 * Uno shooting è un evento e non una task proprio per questo: nell'evento si invita una persona che
 * non ha un account, in una task no. Un invito esterno manda una mail a nome dell'azienda, quindi lo
 * fanno social, manager e admin; il resto dello staff invita i colleghi. Il controllo vive nella route
 * (`/api/google/events`), perché il modulo nasconde il campo ma un endpoint si chiama a mano (§329).
 */
export const puoInvitareEsterni = (appRole: string | null | undefined): boolean =>
  isAdminRole(appRole) || appRole === 'manager' || appRole === 'smm'

const norm = (e: string) => e.trim().toLowerCase()
export const emailValida = (e: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim()) && e.trim().length <= 254

/** gli indirizzi che non sono di un profilo aziendale e non erano già nell'evento */
export function esterni(richiesti: string[], aziendali: Iterable<string>, giaInvitati: Iterable<string> = []): string[] {
  const noti = new Set([...Array.from(aziendali), ...Array.from(giaInvitati)].map(norm))
  return Array.from(new Set(richiesti.map(norm))).filter(e => e && !noti.has(e))
}
