import { economicCash, type EconomicsInput } from '@/lib/lab-economics'
import { shiftMonth } from '@/lib/pl'
import type { LabBankTx } from '@/lib/lab-bank'

/* P/L effettivo e ipotetico dalla sola banca. Entrate e uscite sono i movimenti reali dei conti
   principali in euro, senza giroconti. I finanziamenti restano fuori dal netto operativo (non sono
   ricavi né costi) e i bonifici ai soci fuori dalle uscite: sono il compenso, non una spesa. */

const c = (n: number) => Math.round(n * 100)
const r2 = (n: number) => Math.round(n * 100) / 100

export type Area = 'growth' | 'digital' | 'misto' | 'da_attribuire'
export const AREA_LABEL: Record<Area, string> = { growth: 'Growth', digital: 'Digital', misto: 'Growth e Digital insieme', da_attribuire: 'Da attribuire' }
export const OUT_LABEL: Record<string, string> = { pagamento: 'Fornitori e spese', stipendio: 'Personale', imposta: 'Imposte e F24', commissione: 'Commissioni', altro: 'Altre uscite' }
export const IN_LABEL: Record<string, string> = { incasso: 'Incassi da clienti', altro: 'Altre entrate' }

export type Pnl = {
  incoming: number; outgoing: number; net: number; count: number
  inByKind: { key: string; label: string; amount: number; count: number }[]
  outByKind: { key: string; label: string; amount: number; count: number }[]
  inByArea: { area: Area; label: string; amount: number; txs: LabBankTx[] }[]
  partnerPaid: number; financing: number
}

/** Area dell'incasso: dalle quote certe verso le righe ricavo, poi dalla fattura raccordata al movimento. Mai indovinata. */
export function inflowArea(tx: LabBankTx, input: Pick<EconomicsInput, 'revenue' | 'allocations' | 'legacy'> & { reconciled?: EconomicsInput['reconciled'] }): Area {
  const kinds = new Set<string>()
  const kindOf = (lineId: unknown) => { const row = input.revenue.find(r => r.id === lineId); return row && ['growth', 'digital'].includes(String(row.kind)) ? String(row.kind) : null }
  const modern = input.allocations.filter(a => !a.superseded && a.tx_id === tx.id && a.revenue_line_id)
  const old = input.legacy.filter(a => a.tx_id === tx.id && a.revenue_line_id)
  for (const a of (modern.length ? modern : old)) { const k = kindOf(a.revenue_line_id); if (k) kinds.add(k); else return 'da_attribuire' }
  if (!kinds.size && tx.revenue_line_id) { const k = kindOf(tx.revenue_line_id); if (k) kinds.add(k) }
  const invoiceIds = new Set([tx.invoice_id, ...(input.reconciled ?? []).filter(r => r.tx_id === tx.id).map(r => r.invoice_id)].filter(Boolean))
  if (!kinds.size) for (const row of input.revenue.filter(r => invoiceIds.has(String(r.invoice_id)))) { const k = kindOf(row.id); if (k) kinds.add(k) }
  return kinds.size === 0 ? 'da_attribuire' : kinds.size > 1 ? 'misto' : (Array.from(kinds)[0] as Area)
}

export function effectivePnl(input: EconomicsInput, month: string): Pnl & { upTo: string; unresolved: number } {
  const cash = economicCash(input.accounts, input.txs, month, input.today)
  const payoutTx = new Set(input.allocations.filter(a => !a.superseded && a.payout_id).map(a => String(a.tx_id)))
  const transfer = (t: LabBankTx) => t.kind === 'giroconto' || !!t.transfer_pair_id
  const real = cash.period.filter(t => !transfer(t))
  const operating = real.filter(t => t.kind !== 'finanziamento')
  const ins = operating.filter(t => t.amount > 0), outs = operating.filter(t => t.amount < 0 && !payoutTx.has(t.id))
  const group = (rows: LabBankTx[], labels: Record<string, string>) => {
    const map = new Map<string, { key: string; label: string; amount: number; count: number }>()
    for (const t of rows) {
      const key = labels[t.kind] ? t.kind : 'altro', row = map.get(key) ?? { key, label: labels[key], amount: 0, count: 0 }
      row.amount = (c(row.amount) + c(Math.abs(t.amount))) / 100; row.count++; map.set(key, row)
    }
    return Array.from(map.values()).sort((a, b) => b.amount - a.amount)
  }
  const areas = new Map<Area, { area: Area; label: string; amount: number; txs: LabBankTx[] }>()
  for (const t of ins) {
    const area = inflowArea(t, input), row = areas.get(area) ?? { area, label: AREA_LABEL[area], amount: 0, txs: [] }
    row.amount = (c(row.amount) + c(t.amount)) / 100; row.txs.push(t); areas.set(area, row)
  }
  const incoming = ins.reduce((n, t) => n + c(t.amount), 0) / 100, outgoing = outs.reduce((n, t) => n + c(Math.abs(t.amount)), 0) / 100
  return { incoming, outgoing, net: r2(incoming - outgoing), count: ins.length + outs.length, upTo: cash.upTo, unresolved: cash.unresolved.length,
    inByKind: group(ins, IN_LABEL), outByKind: group(outs, OUT_LABEL), inByArea: Array.from(areas.values()).sort((a, b) => b.amount - a.amount),
    partnerPaid: operating.filter(t => t.amount < 0 && payoutTx.has(t.id)).reduce((n, t) => n + c(Math.abs(t.amount)), 0) / 100,
    financing: real.filter(t => t.kind === 'finanziamento').reduce((n, t) => n + c(t.amount), 0) / 100 }
}

export type Hypothetical = { months: string[]; used: number; wanted: number; avgIn: number | null; avgOut: number | null; avgNet: number | null; minNet: number | null; maxNet: number | null
  outByKind: { key: string; label: string; avg: number }[]; inByKind: { key: string; label: string; avg: number }[]; series: { month: string; net: number | null; incoming: number | null; outgoing: number | null }[] }

/** La media dei mesi chiusi che precedono il mese: un mese senza movimenti non conta, non vale zero. */
export function hypotheticalPnl(input: EconomicsInput, month: string, n = 6): Hypothetical {
  const months = Array.from({ length: n }, (_, k) => shiftMonth(month, -(k + 1))).reverse()
  const done = months.map(m => ({ month: m, p: effectivePnl(input, m) }))
  const real = done.filter(x => x.p.count > 0)
  const avg = (xs: number[]) => xs.length ? r2(xs.reduce((a, b) => a + b, 0) / xs.length) : null
  const avgKind = (pick: (p: Pnl) => Pnl['inByKind'], labels: Record<string, string>) => Object.keys(labels).map(key => ({ key, label: labels[key], avg: real.length ? r2(real.reduce((s, x) => s + (pick(x.p).find(g => g.key === key)?.amount ?? 0), 0) / real.length) : 0 })).filter(g => g.avg > 0)
  return { months, used: real.length, wanted: n, avgIn: avg(real.map(x => x.p.incoming)), avgOut: avg(real.map(x => x.p.outgoing)), avgNet: avg(real.map(x => x.p.net)),
    minNet: real.length ? Math.min(...real.map(x => x.p.net)) : null, maxNet: real.length ? Math.max(...real.map(x => x.p.net)) : null,
    inByKind: avgKind(p => p.inByKind, IN_LABEL), outByKind: avgKind(p => p.outByKind, OUT_LABEL),
    series: done.map(x => ({ month: x.month, net: x.p.count ? x.p.net : null, incoming: x.p.count ? x.p.incoming : null, outgoing: x.p.count ? x.p.outgoing : null })) }
}

export type CapRow = { name: string; theoretical: number; proposed: number; withheld: number }
export type Cap = { theoretical: number; net: number; reserve: number; alreadyPaid: number; spendable: number; proposed: number; withheld: number
  status: 'pieno' | 'ridotto' | 'zero'; rows: CapRow[]; netAfter: number; reasons: string[] }

/** La regola che tiene le casse in positivo: si paga al massimo quello che il netto del mese consente,
    dopo aver messo da parte la riserva che copre un mese medio in perdita. La riduzione è uguale per
    tutti, pro quota, e ciò che si trattiene resta dovuto ai soci. Mai un compenso negativo. */
export function partnerCap(input: { people: { name: string; theoretical: number }[]; net: number; expectedNet: number | null; alreadyPaid: number }): Cap {
  const people = input.people.map(p => ({ name: p.name, theoretical: Math.max(0, p.theoretical) }))
  const theoretical = people.reduce((n, p) => n + c(p.theoretical), 0) / 100
  const reserve = input.expectedNet != null && input.expectedNet < 0 ? r2(-input.expectedNet) : 0
  const remaining = Math.max(0, r2(theoretical - input.alreadyPaid))
  const spendable = Math.max(0, r2(input.net - input.alreadyPaid - reserve))
  const proposed = Math.min(remaining, spendable)
  // quote in centesimi col metodo del resto più grande: la somma torna esattamente al totale proposto
  const weights = people.map(p => p.theoretical), wsum = weights.reduce((a, b) => a + b, 0)
  const target = c(proposed), raw = weights.map(w => wsum ? w / wsum * target : 0), floor = raw.map(Math.floor)
  let left = target - floor.reduce((a, b) => a + b, 0)
  const order = raw.map((x, i) => ({ i, f: x - Math.floor(x) })).sort((a, b) => b.f - a.f)
  for (const o of order) { if (left <= 0) break; floor[o.i]++; left-- }
  const share = wsum ? remaining / theoretical : 0
  const rows = people.map((p, i) => ({ name: p.name, theoretical: p.theoretical, proposed: floor[i] / 100, withheld: r2(p.theoretical * share - floor[i] / 100) }))
  const reasons: string[] = []
  if (input.expectedNet == null) reasons.push('Media dei mesi precedenti non disponibile: la riserva di previsione non è calcolabile e vale zero.')
  if (reserve > 0) reasons.push(`Un mese medio chiude a ${r2(input.expectedNet!)} €: ${reserve} € restano in cassa a copertura della previsione.`)
  if (input.net - input.alreadyPaid <= 0) reasons.push('Il netto del mese, dopo i bonifici già fatti ai soci, non è positivo: nessuna erogazione.')
  const status = proposed <= 0 ? 'zero' : proposed < remaining ? 'ridotto' : 'pieno'
  return { theoretical, net: input.net, reserve, alreadyPaid: input.alreadyPaid, spendable, proposed, withheld: r2(remaining - proposed), status, rows, netAfter: r2(input.net - input.alreadyPaid - proposed), reasons }
}
