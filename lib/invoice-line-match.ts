/* Fattura emessa ↔ righe ricavo del conto economico (stesso cliente).
   Una fattura può coprire più righe (canone bimestrale, rate): vale quando
   l'imponibile è la somma esatta delle righe. Si propone solo ciò che ha UNA
   soluzione; il resto resta a una persona (§211: l'aggancio lo conferma chi lo vede). */

export type MatchInvoice = { id: string; clientId: string | null; issuedOn: string; taxable: number; number: string }
export type MatchLine = { id: string; clientId: string | null; month: string; amount: number }
export type MatchPair = { invoiceId: string; lineIds: string[] }
export type MatchResult = {
  pairs: MatchPair[]
  /** fatture con più soluzioni (o nessuna riga libera che torna) */
  ambiguous: { invoiceId: string; solutions: number }[]
  unmatchedInvoices: string[]
}

const ADVANCE_MONTHS = 1
const monthIndex = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7))
const cent = (n: number) => Math.round(n * 100)

export function subsetsSumming(lines: MatchLine[], target: number, cap = 50): MatchLine[][] {
  const out: MatchLine[][] = []
  const t = cent(target)
  const rec = (k: number, sum: number, pick: MatchLine[]) => {
    if (out.length >= cap) return
    if (sum === t && pick.length) { out.push(pick); return }
    if (sum > t || k >= lines.length) return
    rec(k + 1, sum + cent(lines[k].amount), [...pick, lines[k]])
    rec(k + 1, sum, pick)
  }
  rec(0, 0, [])
  return out
}

export function matchInvoicesToLines(invoices: MatchInvoice[], lines: MatchLine[]): MatchResult {
  const taken = new Set<string>()
  const done = new Set<string>()
  const pairs: MatchPair[] = []
  const solutionsOf = (i: MatchInvoice) => {
    const limit = monthIndex(i.issuedOn) + ADVANCE_MONTHS
    const pool = lines.filter(l => l.clientId === i.clientId && !taken.has(l.id) && monthIndex(l.month) <= limit).sort((a, b) => a.month.localeCompare(b.month))
    return subsetsSumming(pool, i.taxable)
  }
  // fino a punto fisso: una scelta certa libera le righe e può rendere certa un'altra fattura
  for (let again = true; again;) {
    again = false
    for (const i of invoices.filter(x => !done.has(x.id)).sort((a, b) => a.issuedOn.localeCompare(b.issuedOn))) {
      if (!i.clientId || !(i.taxable > 0)) continue
      const sols = solutionsOf(i)
      if (sols.length === 1) {
        sols[0].forEach(l => taken.add(l.id)); done.add(i.id); pairs.push({ invoiceId: i.id, lineIds: sols[0].map(l => l.id) }); again = true
      }
    }
  }
  const rest = invoices.filter(i => !done.has(i.id) && i.clientId && i.taxable > 0)
  const ambiguous = rest.map(i => ({ invoiceId: i.id, solutions: solutionsOf(i).length })).filter(x => x.solutions > 1)
  return { pairs, ambiguous, unmatchedInvoices: rest.filter(i => !ambiguous.some(a => a.invoiceId === i.id)).map(i => i.id) }
}

/**
 * Per le fatture con più combinazioni possibili, quella da proporre: righe equivalenti (stesso importo)
 * non si distinguono, quindi si consumano **dalla più vecchia** — un canone di aprile si fattura prima di
 * quello di maggio. È un suggerimento da confermare, non un aggancio.
 */
export function suggestLines(invoices: MatchInvoice[], lines: MatchLine[], certain: MatchPair[]): Map<string, string[]> {
  const taken = new Set(certain.flatMap(p => p.lineIds))
  const doneInv = new Set(certain.map(p => p.invoiceId))
  const out = new Map<string, string[]>()
  for (const i of [...invoices].sort((a, b) => a.issuedOn.localeCompare(b.issuedOn))) {
    if (doneInv.has(i.id) || !i.clientId || !(i.taxable > 0)) continue
    const limit = monthIndex(i.issuedOn) + ADVANCE_MONTHS
    const pool = lines.filter(l => l.clientId === i.clientId && !taken.has(l.id) && monthIndex(l.month) <= limit).sort((a, b) => a.month.localeCompare(b.month) || a.id.localeCompare(b.id))
    const sols = subsetsSumming(pool, i.taxable, 200)
    if (!sols.length) continue
    const key = (sol: MatchLine[]) => sol.map(l => l.month).sort().join('|')
    sols.sort((a, b) => key(a).localeCompare(key(b)) || a.length - b.length)
    out.set(i.id, sols[0].map(l => l.id)); sols[0].forEach(l => taken.add(l.id))
  }
  return out
}
