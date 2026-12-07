import { assessLink, linkAliases } from '@/lib/lab-match-suggestions'
import type { MatchDocument, MatchMovement } from '@/lib/lab-matching'

/**
 * §541 — Quanto pesa un punteggio, **nel tuo storico**. Il punteggio ordina gli indizi; questo lo confronta con
 * le decisioni già prese: per ogni livello, quanti collegamenti verificati a mano e quanti rimossi. Non è una
 * probabilità teorica: è la frequenza con cui, in questo archivio, un collegamento così è stato confermato.
 * Senza abbastanza decisioni (meno di cinque) dice «campione piccolo» invece di un numero.
 */
export type Livello = 'alta' | 'media' | 'bassa'
export type Calibrazione = Record<Livello, { confermati: number; rimossi: number; tasso: number | null; piccolo: boolean }>
type Testata = { status: string; verified_at: string | null; items: { tx_id: string; invoice_id: string; amount: number }[] }
const MIN_CAMPIONE = 5

export function calibrazione(records: Testata[], movements: MatchMovement[], invoices: MatchDocument[]): Calibrazione {
  const tx = new Map(movements.map(m => [m.id, m])), inv = new Map(invoices.map(d => [d.id, d]))
  const aliases = linkAliases(movements, invoices, [])   // senza storico: il giudizio non deve dipendere dalla decisione che sta misurando
  const out: Calibrazione = { alta: { confermati: 0, rimossi: 0, tasso: null, piccolo: true }, media: { confermati: 0, rimossi: 0, tasso: null, piccolo: true }, bassa: { confermati: 0, rimossi: 0, tasso: null, piccolo: true } }
  for (const r of records) {
    const verificato = r.status === 'active' && !!r.verified_at, rimosso = r.status === 'cancelled'
    if (!verificato && !rimosso) continue
    const livelli = r.items.map(i => { const m = tx.get(i.tx_id), d = inv.get(i.invoice_id); return m && d ? assessLink(m, d, Number(i.amount), aliases).level : null }).filter((l): l is Livello => !!l)
    if (!livelli.length) continue
    const peggiore: Livello = livelli.includes('bassa') ? 'bassa' : livelli.includes('media') ? 'media' : 'alta'
    out[peggiore][verificato ? 'confermati' : 'rimossi']++
  }
  for (const k of ['alta', 'media', 'bassa'] as const) {
    const n = out[k].confermati + out[k].rimossi
    out[k].piccolo = n < MIN_CAMPIONE
    out[k].tasso = n ? Math.round(out[k].confermati / n * 100) : null
  }
  return out
}

export function descriviCalibrazione(c: Calibrazione['alta']): string {
  const n = c.confermati + c.rimossi
  if (!n) return 'Nel tuo storico non ci sono ancora decisioni a questo livello.'
  if (c.piccolo) return `Campione piccolo: ${c.confermati} confermati e ${c.rimossi} rimossi finora a questo livello.`
  return `Nel tuo storico, a questo livello ${c.confermati} collegamenti su ${n} sono stati confermati (${c.tasso}%).`
}
