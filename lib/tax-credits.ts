/**
 * Il conto crediti d'imposta: entrate (cessioni ricevute), uscite (compensazioni negli F24).
 * Saldo = cessioni − utilizzi. Dove un credito ha una scadenza di utilizzo, la quota non usata
 * entro quella data non è più saldo: è «scaduto», e si dice.
 *
 * Gli utilizzi si imputano ai crediti: prima a quello indicato, il resto ai più vicini a scadere
 * (poi ai più vecchi). Un utilizzo oltre il disponibile resta «scoperto» — non si nasconde.
 * Gate: `npx tsx lib/tax-credits.check.ts`.
 */
const r2 = (n: number) => Math.round(n * 100) / 100

export type TaxCredit = { id: string; assignedOn: string; grantor: string; kind: string; amount: number; expiresOn: string | null }
export type TaxCreditUse = { id: string; creditId: string | null; usedOn: string; amount: number }

export type CreditRow = TaxCredit & { used: number; residual: number; expired: boolean; expiringSoon: boolean }
export type CreditAccount = {
  entrate: number; utilizzi: number; saldo: number
  /** quota ancora usabile oggi (crediti non scaduti) */
  utilizzabile: number
  /** quota non usata di crediti già scaduti: non è più compensabile */
  scaduto: number
  /** quota utilizzabile che scade entro `finestra` giorni */
  inScadenza: number
  /** utilizzi che non trovano credito capiente */
  scoperto: number
  rows: CreditRow[]
}

const days = (a: string, b: string) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86400000)

export function contoCrediti(credits: TaxCredit[], uses: TaxCreditUse[], today: string, finestra = 90): CreditAccount {
  const rows = credits.slice().sort((a, b) => (a.expiresOn ?? '9999').localeCompare(b.expiresOn ?? '9999') || a.assignedOn.localeCompare(b.assignedOn))
    .map(c => ({ ...c, used: 0, residual: c.amount, expired: !!c.expiresOn && c.expiresOn < today, expiringSoon: false }))
  const byId = new Map(rows.map(r => [r.id, r]))
  let scoperto = 0
  const take = (r: CreditRow, want: number) => { const q = Math.min(want, r.residual); r.used = r2(r.used + q); r.residual = r2(r.residual - q); return r2(want - q) }
  const ordered = uses.slice().sort((a, b) => a.usedOn.localeCompare(b.usedOn))
  for (const u of ordered) {
    let left = u.amount
    const own = u.creditId ? byId.get(u.creditId) : undefined
    if (own) left = take(own, left)
    // quello che resta si imputa ai crediti ancora capienti alla data dell'utilizzo
    for (const r of rows) { if (left <= 0.005) break; if (r === own || r.assignedOn > u.usedOn || (r.expiresOn && r.expiresOn < u.usedOn)) continue; left = take(r, left) }
    if (left > 0.005) scoperto = r2(scoperto + left)
  }
  for (const r of rows) r.expiringSoon = !r.expired && !!r.expiresOn && r.residual > 0 && days(today, r.expiresOn) <= finestra
  const entrate = r2(credits.reduce((t, c) => t + c.amount, 0))
  const utilizzi = r2(uses.reduce((t, u) => t + u.amount, 0))
  const scaduto = r2(rows.filter(r => r.expired).reduce((t, r) => t + r.residual, 0))
  const utilizzabile = r2(rows.filter(r => !r.expired).reduce((t, r) => t + r.residual, 0))
  return {
    entrate, utilizzi, saldo: r2(entrate - utilizzi), utilizzabile, scaduto, scoperto,
    inScadenza: r2(rows.filter(r => r.expiringSoon).reduce((t, r) => t + r.residual, 0)), rows,
  }
}
