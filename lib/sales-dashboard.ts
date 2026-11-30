/**
 * §506 — i numeri dell'operatività per la dashboard di Vendite. Quelli sulla
 * conversione restano in `sales-analytics`: qui si guarda **il lavoro** —
 * quanti arrivano, quanti vengono contattati e in quanto tempo, chi lo fa.
 *
 * Tutto viene dal diario (§438), che esiste dal 25 settembre 2026: prima le
 * chiamate non si registravano, quindi il tempo di primo contatto si calcola
 * solo sui lead arrivati da lì in poi.
 *
 * Gate: `npx tsx lib/sales-flusso.check.ts`.
 */
import { statoFlusso, PASSI, type Passo, type VoceFlusso } from './sales-flusso'
import { plusDays, salesToday } from './sales'

export const DIARIO_DAL = '2026-09-25'

export type LeadDash = { id: string; created_at: string | null }
export type VoceDash = VoceFlusso & { deal_id: string; created_by: string | null; has_time?: boolean }

const lunedi = (giorno: string) => plusDays(giorno, -((new Date(`${giorno}T12:00:00Z`).getUTCDay() + 6) % 7))

/** lead arrivati per settimana (lunedì, ora di Roma), dalla più vecchia */
export function arriviPerSettimana(lead: LeadDash[], adesso: Date, settimane = 12) {
  const questa = lunedi(salesToday(adesso))
  const out = Array.from({ length: settimane }, (_, i) => ({ dal: plusDays(questa, (i - settimane + 1) * 7), quanti: 0 }))
  for (const l of lead) {
    if (!l.created_at) continue
    const s = lunedi(salesToday(new Date(l.created_at)))
    const casella = out.find(x => x.dal === s)
    if (casella) casella.quanti++
  }
  return out
}

/** dei lead dati, quanti hanno fatto ogni passo, e le ore mediane alla prima chiamata */
export function primoContatto(lead: LeadDash[], voci: VoceDash[]) {
  const di = new Map<string, VoceDash[]>()
  for (const v of voci) di.set(v.deal_id, [...(di.get(v.deal_id) ?? []), v])
  const passi = Object.fromEntries(PASSI.map(p => [p, 0])) as Record<Passo, number>
  const ore: number[] = []
  for (const l of lead) {
    const mie = di.get(l.id) ?? []
    const { fatti } = statoFlusso(mie)
    for (const p of PASSI) if (fatti[p]) passi[p]++
    if (!l.created_at || l.created_at.slice(0, 10) < DIARIO_DAL) continue
    // le voci storiche senza tipo né ora non dicono quando si è chiamato
    const prima = mie.filter(v => v.type === 'chiamata' && v.stato === 'fatta' && v.has_time !== false)
      .map(v => v.occurred_at).sort()[0]
    const h = prima ? (Date.parse(prima) - Date.parse(l.created_at)) / 3_600_000 : NaN
    if (Number.isFinite(h) && h >= 0) ore.push(h)
  }
  ore.sort((a, b) => a - b)
  const m = Math.floor(ore.length / 2)
  const mediana = !ore.length ? null : ore.length % 2 ? ore[m] : (ore[m - 1] + ore[m]) / 2
  return { totale: lead.length, passi, oreMediane: mediana, campione: ore.length }
}

export const TIPI_ATTIVITA = ['chiamata', 'email', 'whatsapp', 'meeting'] as const
export type TipoAttivita = typeof TIPI_ATTIVITA[number]
export type Conteggi = Record<TipoAttivita, number> & { totale: number }

const vuoto = (): Conteggi => ({ chiamata: 0, email: 0, whatsapp: 0, meeting: 0, totale: 0 })

/** le attività fatte da noi da `dal` in poi (`null` = sempre), in tutto e per persona */
export function attivita(voci: VoceDash[], dal: string | null) {
  const tutte = vuoto()
  const persone = new Map<string, Conteggi>()
  for (const v of voci) {
    if (v.stato !== 'fatta' || v.direction === 'entrata') continue
    if (!(TIPI_ATTIVITA as readonly string[]).includes(v.type)) continue
    if (dal && salesToday(new Date(v.occurred_at)) < dal) continue
    const t = v.type as TipoAttivita
    tutte[t]++; tutte.totale++
    if (!v.created_by) continue
    const c = persone.get(v.created_by) ?? vuoto()
    c[t]++; c.totale++
    persone.set(v.created_by, c)
  }
  return { tutte, persone: Array.from(persone.entries()).map(([id, c]) => ({ id, ...c })).sort((a, b) => b.totale - a.totale) }
}

export const durata = (ore: number | null) =>
  ore === null ? 'n/d' : ore < 1 ? `${Math.max(1, Math.round(ore * 60))} min` : ore < 48 ? `${Math.round(ore)} h` : `${Math.round(ore / 24)} gg`
