/**
 * §505 — il primo contatto di un lead: chiamata, email di presentazione,
 * messaggio WhatsApp Business, in quest'ordine.
 *
 * Non c'è una tabella del flusso: lo stato **discende dal diario** (§438). Un
 * passo è fatto quando c'è l'interazione che lo racconta, quindi chi registra
 * la chiamata dalla timeline e chi la registra dal flusso hanno fatto la stessa
 * cosa, e non esistono due versioni di «l'abbiamo sentito».
 *
 * La chiamata conta anche se a vuoto: dopo il tentativo partono email e
 * messaggio comunque. Email e messaggio contano solo se **inviati da noi**.
 * Il flusso non muove la fase (§472).
 *
 * Gate: `npx tsx lib/sales-flusso.check.ts`.
 */
import type { Ruolo } from './sales-stages'

export const PASSI = ['chiamata', 'email', 'whatsapp'] as const
export type Passo = typeof PASSI[number]
export const ETICHETTA_PASSO: Record<Passo, string> = {
  chiamata: 'Chiamata',
  email: 'Email di presentazione',
  whatsapp: 'WhatsApp Business',
}

/**
 * Il giorno da cui il flusso vale per tutti. Prima, le trattative già avanzate
 * erano state lavorate senza diario: chiedere oggi «chiama e presentati» a chi
 * ha un preventivo in mano sarebbe un consiglio sbagliato. I lead ancora nella
 * fase d'ingresso ci entrano qualunque data abbiano.
 */
export const FLUSSO_DAL = '2026-11-30'

export function inFlusso(ruolo: Ruolo | null | undefined, creato: string | null | undefined): boolean {
  if (ruolo === 'nuovo') return true
  return ruolo === 'in_corso' && !!creato && creato.slice(0, 10) >= FLUSSO_DAL
}

export type VoceFlusso = { type: string; stato: string; direction?: string | null; occurred_at: string }

export type StatoFlusso = {
  /** per ogni passo, quando è stato fatto la prima volta */
  fatti: Partial<Record<Passo, string>>
  /** il primo che manca, in ordine; `null` quando il flusso è completo */
  prossimo: Passo | null
}

function passoDi(v: VoceFlusso): Passo | null {
  if (v.stato !== 'fatta') return null
  // `contatto` sono le voci storiche senza tipo (§438): qualcuno l'ha sentito
  if (v.type === 'chiamata' || v.type === 'contatto') return 'chiamata'
  if ((v.type === 'email' || v.type === 'whatsapp') && v.direction === 'uscita') return v.type
  return null
}

export function statoFlusso(voci: VoceFlusso[]): StatoFlusso {
  const fatti: Partial<Record<Passo, string>> = {}
  for (const v of voci) {
    const p = passoDi(v)
    if (p && (!fatti[p] || v.occurred_at < fatti[p]!)) fatti[p] = v.occurred_at
  }
  return { fatti, prossimo: PASSI.find(p => !fatti[p]) ?? null }
}
