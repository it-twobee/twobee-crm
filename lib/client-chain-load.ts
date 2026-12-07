import 'server-only'
import { cache } from 'react'
import { requireLabAdmin } from '@/lib/lab-guard'
import { readLabRows } from '@/lib/lab-read'
import { loadLabEconomics } from '@/lib/lab-economics-load'
import { loadLabInvoices } from '@/lib/lab-invoices-load'
import { coveredProjects, linesForMonth, type Coverage, type Installment, type RevenueStream } from '@/lib/revenue'
import { withRectifications } from '@/lib/invoices'
import { countsInStats } from '@/lib/clients'
import { matchInvoicesToLines, suggestLines } from '@/lib/invoice-line-match'
import { scadenzeMaturate, clientNames, invoiceState, accordoConfirmation, clientTxs, certainCandidates, chainSteps, textMatchesClient, type ChainInvoice, type ChainProof, type ChainClient } from '@/lib/client-chain'

/** Una fattura che una nota di credito ha stornato per intero non è più un credito né un ricavo da coprire. */
export const isCancelled = (i: { taxable: number; rectifiedAmount?: number }) => (i.rectifiedAmount ?? 0) >= i.taxable - 0.01 && i.taxable > 0

export type ChainSources = Awaited<ReturnType<typeof loadChainSourcesUncached>>

/** Tutto ciò che serve a leggere la catena: una lettura sola, poi si ritaglia per cliente. */
async function loadChainSourcesUncached(today: string) {
  await requireLabAdmin()
  const [eco, inv, projects, clients] = await Promise.all([
    loadLabEconomics(`${today.slice(0, 7)}-01`, today), loadLabInvoices(today),
    readLabRows('projects', 'id,client_id,name,area,status,deleted_at', today), readLabRows('clients', '*', today),
  ])
  if (!eco.ok) return { ok: false as const, message: eco.message }
  if (!inv.ok) return { ok: false as const, message: inv.message }
  return { ok: true as const, today, input: eco.input, invoices: withRectifications(inv.invoices) as typeof inv.invoices, proofs: inv.bankDocuments?.invoices ?? null,
    projects: projects.filter(p => !p.deleted_at) as { id: string; client_id: string | null; name: string; area: string | null; status: string | null }[],
    clients: clients as unknown as (ChainClient & { client_label?: string | null; is_internal?: boolean | null; internal_kind?: string | null; paused_at?: string | null })[] }
}

/** Una lettura per richiesta: l'intestazione della scheda e il pannello Economics la usano entrambi. */
export const loadChainSources = cache(loadChainSourcesUncached)

export function chainForClient(src: Extract<ChainSources, { ok: true }>, clientId: string) {
  const { today, input } = src
  const client = src.clients.find(c => c.id === clientId)
  if (!client) return null
  const names = clientNames(client)
  const coverage: Coverage = new Map()
  for (const l of input.links) coverage.set(l.stream_id, [...(coverage.get(l.stream_id) ?? []), l.project_id])
  const streams = (input.streams as RevenueStream[]).filter(s => s.client_id === clientId && s.status !== 'bozza')
  const projects = src.projects.filter(p => p.client_id === clientId)
  const monthOf = new Map(input.months.map(m => [String(m.id), String(m.month)]))
  /* una riga di mese prima dell'inizio dell'accordo non è dovuta: il cliente paga da quella data.
     Succede quando l'inizio viene spostato in avanti dopo che il mese era già stato preparato. */
  const startOf = new Map(streams.map(s => [s.id, s.start_date ? String(s.start_date).slice(0, 7) : null]))
  const lines = input.revenue.filter(r => streams.some(s => s.id === r.stream_id))
    .filter(r => { const st = startOf.get(String(r.stream_id)); const m = monthOf.get(String(r.month_id)); return !st || !m || m.slice(0, 7) >= st })
    .map(r => ({ id: String(r.id), stream_id: String(r.stream_id), invoice_id: (r.invoice_id as string) ?? null, month: monthOf.get(String(r.month_id)) ?? '', amount_net: r.amount_net == null ? null : Number(r.amount_net) }))
  const allMine = src.invoices.filter(i => i.direction === 'emessa' && i.sign > 0 && i.clientId === clientId)
  const mine = allMine.filter(i => !isCancelled(i))
  const cancelledList = allMine.filter(isCancelled)
  const toChain = (i: (typeof mine)[number]): ChainInvoice => ({ id: i.id, number: i.number, issuedOn: i.issuedOn, dueDate: i.dueDate, total: i.total, clientId: i.clientId, direction: i.direction, sign: i.sign })
  const proofOf = (id: string): ChainProof | undefined => { const p = src.proofs?.get(id); return p ? { state: p.state, residual: p.residual, expected: p.expected, paidKnown: p.paidKnown, entries: p.entries.map(e => ({ txId: e.txId, date: e.date, amount: e.amount })) } : undefined }
  const states = new Map(mine.map(i => [i.id, invoiceState(toChain(i), proofOf(i.id), today)]))
  const invoiceTx = new Set<string>(), mineTx = new Set<string>()
  for (const i of mine) for (const e of proofOf(i.id)?.entries ?? []) { invoiceTx.add(e.txId); mineTx.add(e.txId) }
  const allReconciled = new Set<string>(); Array.from(src.proofs?.values() ?? []).forEach(p => p.entries.forEach(e => allReconciled.add(e.txId)))
  const txs = clientTxs(names, input.txs, allReconciled, mineTx)
  const lineInvoice = new Set(input.revenue.map(r => r.invoice_id).filter(Boolean) as string[])
  const open = mine.map(i => ({ id: i.id, open: states.get(i.id)?.open ?? null, issuedOn: i.issuedOn })).filter(o => states.get(o.id)?.state !== 'pagata')
  const candidates = certainCandidates(names, input.txs, allReconciled, open)
  const proposed = lineInvoiceProposals(src).usedLines
  /* §519 — una fattura è in regola se un accordo del cliente prevede di fatturare nel mese in cui
     è uscita (canone attivo o rata in scadenza): non serve una riga di conto economico. */
  const rateMie = (input.installments as unknown as Installment[]).filter(r => streams.some(s => s.id === r.stream_id))
  const attesoNelMese = new Map<string, boolean>()
  /* un canone poi sospeso giustifica le fatture emesse mentre era in corso: la sospensione toglie le attese future, non il passato */
  const sospesi = streams.filter(s => s.status === 'sospeso' && s.billing === 'recurring' && s.amount > 0)
  const haAccordo = (issuedOn: string) => {
    const m = `${issuedOn.slice(0, 7)}-01`
    if (!attesoNelMese.has(m)) attesoNelMese.set(m, linesForMonth(streams.filter(s => s.status === 'attivo' || s.status === 'concluso'), rateMie, m, coverage).length > 0
      || sospesi.some(s => (!s.start_date || `${String(s.start_date).slice(0, 7)}-01` <= m) && (!s.end_date || m <= `${String(s.end_date).slice(0, 7)}-01`)))
    return attesoNelMese.get(m)!
  }
  const accordi = streams.map(s => {
    const ids = coveredProjects(s, coverage), own = lines.filter(l => l.stream_id === s.id)
    const confirmation = accordoConfirmation(own, states, today)
    const toLink = own.filter(l => l.month.slice(0, 10) <= today && !l.invoice_id && proposed.has(l.id)).length
    return { stream: s, projects: projects.filter(p => ids.includes(p.id)), confirmation: { ...confirmation, toLink, withoutInvoiceReal: Math.max(0, confirmation.withoutInvoice - toLink) } }
  })
  const covered = new Set(accordi.flatMap(a => a.projects.map(p => p.id)))
  const due = lines.filter(l => l.month.slice(0, 10) <= today)
  // §519 — scadenze e fatture dagli accordi, non dalle righe del conto economico
  const scadenze = scadenzeMaturate(streams, rateMie, mine.map(i => ({ issuedOn: i.issuedOn, taxable: i.taxable })), today, coverage)
  const late = Array.from(states.values()).filter(s => s.state === 'in_ritardo')
  const toIssue = scadenze.senzaFattura.map(s => ({ month: s.month, amount: s.amount }))
  const unmatched = mine.filter(i => states.get(i.id)?.state === 'in_ritardo').map(i => ({ number: i.number, days: states.get(i.id)!.days }))
  const steps = chainSteps({
    names, hasBankName: txs.some(t => t.byName), streams: streams.length, projects: projects.length,
    uncoveredProjects: projects.filter(p => !covered.has(p.id)).length, streamsWithoutProjects: accordi.filter(a => !a.projects.length).length,
    dueLines: scadenze.maturate.length, dueLinesWithoutInvoice: scadenze.senzaFattura.length,
    invoices: mine.length, invoicesWithoutAgreement: mine.filter(i => !haAccordo(i.issuedOn)).length,
    invoicesUnreconciled: mine.filter(i => states.get(i.id)?.state === 'verifica' || (!proofOf(i.id)?.entries.length && states.get(i.id)?.state !== 'pagata')).length,
    late: late.length, maxDays: Math.max(0, ...late.map(s => s.days)),
  })
  return { client, names, accordi, toIssue, unmatched, cancelled: cancelledList.map(i => ({ id: i.id, number: i.number, issuedOn: i.issuedOn, taxable: i.taxable })), invoices: mine.map(i => ({ invoice: i, state: states.get(i.id)!, linkedToLine: lineInvoice.has(i.id) || haAccordo(i.issuedOn) })), txs, candidates, steps, late: late.length, maxDays: Math.max(0, ...late.map(s => s.days)),
    unmatchedProjects: projects.filter(p => !covered.has(p.id)) }
}

export function chainOverview(src: Extract<ChainSources, { ok: true }>) {
  return src.clients.filter(c => countsInStats(c as never)).map(c => chainForClient(src, c.id)!).filter(Boolean)
    .map(c => ({ ...c, gaps: c.steps.filter(s => s.ok === false).length }))
    .sort((a, b) => b.maxDays - a.maxDays || b.gaps - a.gaps)
}
export { textMatchesClient }

/** Fatture emesse senza riga ricavo e righe dovute senza fattura: cosa si può agganciare con certezza, cosa no. */
const proposalCache = new WeakMap<object, ReturnType<typeof computeProposals>>()
export function lineInvoiceProposals(src: Extract<ChainSources, { ok: true }>) {
  let p = proposalCache.get(src)
  if (!p) { p = computeProposals(src); proposalCache.set(src, p) }
  return p
}

function computeProposals(src: Extract<ChainSources, { ok: true }>) {
  const monthOf = new Map(src.input.months.map(m => [String(m.id), String(m.month)]))
  const linkedInvoices = new Set(src.input.revenue.map(r => r.invoice_id).filter(Boolean) as string[])
  const freeLines = src.input.revenue.filter(r => !r.invoice_id && r.amount_net != null && monthOf.has(String(r.month_id)))
    .map(r => ({ id: String(r.id), clientId: (r.client_id as string) ?? null, month: monthOf.get(String(r.month_id)) as string, amount: Number(r.amount_net), label: String(r.label ?? '') }))
  const freeInvoices = src.invoices.filter(i => i.direction === 'emessa' && i.sign > 0 && !i.excludedReason && !isCancelled(i) && i.clientId && !linkedInvoices.has(i.id))
  const result = matchInvoicesToLines(freeInvoices.map(i => ({ id: i.id, clientId: i.clientId, issuedOn: i.issuedOn, taxable: i.taxable, number: i.number })), freeLines)
  const mi = freeInvoices.map(i => ({ id: i.id, clientId: i.clientId, issuedOn: i.issuedOn, taxable: i.taxable, number: i.number }))
  const suggested = suggestLines(mi, freeLines, result.pairs)
  const usedLines = new Set([...result.pairs.flatMap(p => p.lineIds), ...Array.from(suggested.values()).flat()])
  return { ...result, suggested, usedLines, freeInvoices, freeLines, leftLines: freeLines.filter(l => !usedLines.has(l.id) && l.month <= `${src.today.slice(0, 7)}-31`) }
}

/** Lo stato pagamenti dalle fatture vere, non dalla parola scritta sull'anagrafica: scaduto solo se una fattura lo è. */
export function chainPaymentStatus(c: NonNullable<ReturnType<typeof chainForClient>>): 'pagato' | 'in_attesa' | 'scaduto' | null {
  if (c.invoices.length === 0) return null
  if (c.late > 0) return 'scaduto'
  return c.invoices.every(i => i.state.state === 'pagata') ? 'pagato' : 'in_attesa'
}
