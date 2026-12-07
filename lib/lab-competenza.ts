/**
 * La competenza di un mese dalle **fatture**: ricavi = fatture emesse nel mese (netto, note di credito in meno),
 * costi = fatture ricevute nel mese. Nessuna riga di conto economico, nessun preventivo: dove la fonte manca il
 * dato è assente, non zero. Il margine è una lettura dei documenti, non l'utile: compensi, personale e imposte
 * sono altrove e le uscite senza fattura restano nella banca.
 */
export type CompInvoice = { id: string; number: string; issuedOn: string; direction: 'emessa' | 'ricevuta'; taxable: number; sign: number; counterparty: string; clientId: string | null; excluded: boolean }
export type CompLine = { key: string; label: string; amount: number; count: number }
export type Competenza = { month: string; revenue: number; costs: number; margin: number; revenueCount: number; costCount: number; byClient: CompLine[]; bySupplier: CompLine[] }

const r2 = (n: number) => Math.round(n * 100) / 100

export function competenzaDelMese(invoices: CompInvoice[], month: string, clientName: (id: string) => string): Competenza {
  const mine = invoices.filter(i => !i.excluded && i.issuedOn.slice(0, 7) === month.slice(0, 7))
  const group = (rows: CompInvoice[], key: (i: CompInvoice) => string, label: (i: CompInvoice) => string): CompLine[] => {
    const m = new Map<string, CompLine>()
    for (const i of rows) { const k = key(i), cur = m.get(k) ?? { key: k, label: label(i), amount: 0, count: 0 }; cur.amount = r2(cur.amount + i.taxable * i.sign); cur.count += 1; m.set(k, cur) }
    return Array.from(m.values()).sort((a, b) => b.amount - a.amount)
  }
  const em = mine.filter(i => i.direction === 'emessa'), ri = mine.filter(i => i.direction === 'ricevuta')
  const revenue = r2(em.reduce((t, i) => t + i.taxable * i.sign, 0)), costs = r2(ri.reduce((t, i) => t + i.taxable * i.sign, 0))
  return {
    month, revenue, costs, margin: r2(revenue - costs), revenueCount: em.length, costCount: ri.length,
    byClient: group(em, i => i.clientId ?? `n:${i.counterparty}`, i => (i.clientId ? clientName(i.clientId) : i.counterparty) || 'Cliente da attribuire'),
    bySupplier: group(ri, i => i.counterparty, i => i.counterparty || 'Fornitore n/d'),
  }
}
