/**
 * §525 — il codice a due passaggi (app di autenticazione, TOTP).
 *
 * La decisione è una funzione pura, usata dal middleware: chi ha un fattore
 * attivo deve aver superato il codice (`aal2`) per entrare; chi non ce l'ha
 * deve attivarlo solo se la politica lo richiede per il suo ruolo. Il resto
 * entra come prima. `spento` è la porta di servizio: se l'app dovesse
 * chiudere fuori tutti, `MFA_DISABLED=1` nell'ambiente la riapre.
 *
 * Gate: `npx tsx lib/sicurezza.check.ts`.
 */
export type PoliticaMfa = 'nessuno' | 'admin' | 'tutti'
export type EsitoMfa = 'ok' | 'sfida' | 'attiva'

export const POLITICHE: { chiave: PoliticaMfa; nome: string; spiega: string }[] = [
  { chiave: 'nessuno', nome: 'Facoltativo', spiega: 'Lo attiva chi vuole. Chi lo ha attivato lo usa a ogni accesso.' },
  { chiave: 'admin', nome: 'Obbligatorio per admin e super admin', spiega: 'Gli amministratori devono attivarlo al prossimo accesso.' },
  { chiave: 'tutti', nome: 'Obbligatorio per tutto lo staff', spiega: 'Tutti, tranne i clienti del portale, devono attivarlo al prossimo accesso.' },
]

export const politicaValida = (v: unknown): v is PoliticaMfa => v === 'nessuno' || v === 'admin' || v === 'tutti'
export const richiesto = (p: PoliticaMfa, admin: boolean) => p === 'tutti' || (p === 'admin' && admin)

/** le uniche pagine raggiungibili durante la sfida o l'attivazione */
const LIBERI_SFIDA = ['/login', '/api/auth/']
const LIBERI_ATTIVA = ['/sicurezza', '/login', '/api/auth/']
const dentro = (p: string, elenco: string[]) => elenco.some(x => p === x || p.startsWith(x.endsWith('/') ? x : `${x}/`))

export function decidiMfa(i: {
  politica: PoliticaMfa; haFattore: boolean; aal: string | null | undefined
  admin: boolean; portale: boolean; percorso: string; spento?: boolean
}): EsitoMfa {
  if (i.spento) return 'ok'
  if (i.haFattore && i.aal !== 'aal2') return dentro(i.percorso, LIBERI_SFIDA) ? 'ok' : 'sfida'
  if (!i.haFattore && !i.portale && richiesto(i.politica, i.admin)) return dentro(i.percorso, LIBERI_ATTIVA) ? 'ok' : 'attiva'
  return 'ok'
}
