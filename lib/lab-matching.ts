import { isCreditNote, isDebitNote, isVoided, partlyVoided } from '@/lib/invoices'
import type { LabBankAccount, LabBankTx } from '@/lib/lab-bank'
import type { LabConnectionData } from '@/lib/lab-connections'
import type { LabInvoice } from '@/lib/lab-invoices'
import type { InvoiceBankResult } from '@/lib/lab-invoice-bank'

export type MatchMovement = { id: string; label: string; description?: string; reference?: string | null; date: string; account: string; accountId?: string; currency: string; signedAmount: number; available: number | null; why: string | null; href: string }
export type MatchDocument = { id: string; label: string; date: string; currency: string; direction: number; side?: 'emessa' | 'ricevuta'; counterpartyName?: string; number?: string; paymentReference?: string; autoBlock?: string | null; total: number | null; paid: number | null; remaining: number | null; why: string | null; href: string; /** §552 — fattura ricevuta con ritenuta: il dovuto in `total` è già il netto */ withholding?: number; gross?: number; /** imponibile: un pagamento pari all'imponibile è una fattura pagata senza IVA */ taxable?: number; mark?: { status: 'pagata_esterna' | 'in_attesa'; source: string; note: string } | null }
export type MatchPair = { movementId: string; documentId: string; amount: number }
export type MatchPlan = { pairs: MatchPair[]; issues: string[]; total: number; movementRemainders: { id: string; amount: number }[]; documentRemainders: { id: string; amount: number }[] }
const cents = (v: number) => Math.round(v * 100)
/** Un addebito il cui unico riferimento economico sono righe costo (campo diretto e/o quote, ognuna su una riga senza fattura propria) non è «impegnato» per il raccordo documentale: il raccordo non tocca righe, quote, spunte né paid_on. Con fattura diretta, ricavi, compensi, F24, risorse, finanziamenti o quote conflittuali resta bloccato. */
export function costLineOnlyMovement(t: Pick<LabBankTx, 'id' | 'kind' | 'invoice_id' | 'revenue_line_id' | 'cost_line_id' | 'payslip_id' | 'hr_invoice_id'>, refs: LabConnectionData) {
  if (t.invoice_id || t.revenue_line_id || t.payslip_id || t.hr_invoice_id || t.kind === 'finanziamento') return false
  if (refs.salaryLinks.some(l => l.tx_id === t.id)) return false
  const modern = refs.allocations.filter(a => a.tx_id === t.id && !a.superseded), legacy = refs.legacy.filter(a => a.tx_id === t.id)
  const parts = [...modern, ...legacy]
  if (!t.cost_line_id && !parts.length) return false
  const cleanLine = (id: unknown) => { const line = refs.costs.find(c => c.id === id); return !!line && line.invoice_id == null }
  if (t.cost_line_id && !cleanLine(t.cost_line_id)) return false
  return parts.every(a => a.cost_line_id && !a.revenue_line_id && !a.payout_id && !a.f24_id && cleanLine(a.cost_line_id))
}
export function matchingSources(accounts: LabBankAccount[], txs: LabBankTx[], documents: LabInvoice[], refs: LabConnectionData, proof: InvoiceBankResult, today: string) {
  const movements: MatchMovement[] = txs.filter(t => t.source === 'banca' && t.booked_on <= today).map(t => {
    const account = accounts.find(a => a.id === t.account_id), checked = proof.transactions.get(t.id)
    const costOnly = costLineOnlyMovement(t, refs)
    const modern = costOnly ? [] : refs.allocations.filter(a => a.tx_id === t.id && !a.superseded), legacy = costOnly ? [] : refs.legacy.filter(a => a.tx_id === t.id)
    const parts = modern.length ? modern : legacy
    const signature = (rows: typeof parts) => rows.map(a => JSON.stringify([a.revenue_line_id ?? null, a.cost_line_id ?? null, a.payout_id ?? null, a.f24_id ?? null, cents(Number(a.amount))])).sort().join('|')
    const conflicting = modern.length > 0 && legacy.length > 0 && signature(modern) !== signature(legacy)
    const reserved = parts.reduce((n, a) => n + cents(Number(a.amount)), 0) + (refs.invoiceShares ?? []).filter(s => s.tx_id === t.id).reduce((n, s) => n + cents(s.amount), 0)
    const explicit = !!(t.invoice_id || t.revenue_line_id || (t.cost_line_id && !costOnly) || t.payslip_id || t.hr_invoice_id || refs.salaryLinks.some(l => l.tx_id === t.id))
    const issues = [...(checked?.issues ?? []), ...(checked?.links.flatMap(l => l.issues) ?? [])]
    const why = !account || !checked ? 'Conto o raccordi non disponibili' : t.hidden_reason ? 'Movimento nascosto operativo: verifica il motivo prima di raccordare fatture' : t.kind === 'commissione' ? 'Commissione bancaria: causale separata dalle fatture' : t.kind === 'imposta' ? 'Imposta: apri i versamenti' : t.kind === 'finanziamento' ? 'Finanziamento: causale separata dalle fatture' : t.kind === 'giroconto' || t.transfer_pair_id ? 'Giroconto: verifica la coppia di conti' : t.payslip_id || t.hr_invoice_id || refs.salaryLinks.some(l => l.tx_id === t.id) ? 'Movimento riferito a documenti risorse: verifica le quote nella sezione Risorse' : t.no_match_needed ? 'Movimento classificato senza abbinamento richiesto' : conflicting || issues.length ? 'Riferimenti o quote esistenti da verificare' : explicit && !parts.length ? 'Movimento già impegnato da un riferimento diretto' : !Number.isFinite(reserved) || reserved > cents(Math.abs(t.amount)) ? 'Quote esistenti da verificare' : null
    const available = why ? null : Math.max(0, cents(Math.abs(t.amount)) - reserved) / 100
    return { id: t.id, label: t.counterparty || t.description || 'Movimento', description: t.description, reference: t.doc_ref, date: t.booked_on, accountId: t.account_id, account: account?.label ?? 'Conto n/d', currency: account?.currency ?? '', signedAmount: t.amount, available, why: why ?? (available === 0 ? 'Movimento già interamente attribuito' : null), href: `/economics/banca?${new URLSearchParams({ m: `${t.booked_on.slice(0, 7)}-01`, conto: t.account_id, movimento: t.id })}#movimento-${t.id}` }
  })
  const byId = new Map(documents.map(d => [d.id, d]))
  const invoices: MatchDocument[] = documents.filter(d => d.issuedOn <= today).map(d => {
    const p = proof.invoices.get(d.id)
    const parent = d.rectifiesId ? byId.get(d.rectifiesId) : undefined
    const target = parent ? proof.invoices.get(parent.id) : undefined
    const documentaryCredit = isCreditNote(d.docType) && parent && parent.sign > 0
      && parent.direction === d.direction && parent.currency === d.currency
      && (isVoided(parent) || partlyVoided(parent))
      && !p?.referencedTxIds.length && !target?.referencedTxIds.length && !parent.paidOn && !parent.declaredPaidAmount
    const documentaryDebit = isDebitNote(d.docType) && parent && parent.sign < 0
      && parent.direction === d.direction && parent.currency === d.currency
      && !p?.referencedTxIds.length && !target?.referencedTxIds.length
      && !parent.paidOn && !d.paidOn && Math.abs(parent.taxable) >= Math.abs(d.taxable)
      && Math.abs(parent.total) >= Math.abs(d.total)
    const documentOnly = documentaryCredit || documentaryDebit
    const remaining = documentOnly ? null : p && !p.issues.length && p.expected != null && p.state !== 'eccedente' ? Math.max(0, cents(p.expected) - cents(p.paidKnown ?? 0)) / 100 : null
    return { id: d.id, label: `${d.direction === 'emessa' ? 'Emessa' : 'Ricevuta'} ${d.number} · ${d.counterpartyName}`, date: d.issuedOn, currency: d.currency, side: d.direction, counterpartyName: d.counterpartyName, number: d.number, paymentReference: d.paymentReference, autoBlock: (p?.references.length ?? 0) > 0 || d.excludedReason || (d.warnings ?? []).some(w => /rettific|sostitut|inserita a mano|totale derivato|ritenut|non quadra/i.test(w)) ? 'Documento da verificare manualmente' : !d.pdfPath && !d.fromSdi && !(d.sourceFile && /\.(xml|p7m)$/i.test(d.sourceFile)) ? 'Originale fattura non associato' : null, direction: (d.direction === 'emessa' ? 1 : -1) * d.sign, total: p?.expected ?? null, paid: p?.paidKnown ?? null, taxable: Number.isFinite(d.taxable) && d.taxable > 0 ? d.taxable : undefined, withholding: d.direction === 'ricevuta' && d.sign > 0 && d.withholding > 0 && d.withholding < d.total ? d.withholding : undefined, gross: d.withholding > 0 ? d.total : undefined, mark: p?.mark ? { status: p.mark.status, source: p.mark.source, note: p.mark.note } : null, remaining, why: documentOnly ? 'Rettifica documentale collegata: apri la catena prima di attribuire un rimborso' : p?.mark && !p.entries.length ? (p.mark.status === 'pagata_esterna' ? 'Segnata come pagata da fonte esterna' : 'Segnata in attesa di pagamento') + (p.mark.source ? ` · ${p.mark.source}` : '') : remaining == null ? 'Ritenute, rettifiche o riferimenti da verificare' : remaining === 0 ? (p?.expected === 0 ? 'Fattura da 0,00 €: nessun pagamento atteso' : 'Importo già coperto dalle quote bancarie') : null, href: `/economics/fatturazione?documento=${encodeURIComponent(d.id)}` }
  })
  return { movements, invoices }
}
/** Derive only unique shares: no greedy split of an insufficient cumulative transfer. */
export function matchingPlan(movements: MatchMovement[], documents: MatchDocument[], movementIds: string[], documentIds: string[]): MatchPlan {
  const empty: MatchPlan = { pairs: [], issues: [], total: 0, movementRemainders: [], documentRemainders: [] }
  const ms = Array.from(new Set(movementIds)).map(id => movements.find(t => t.id === id)), ds = Array.from(new Set(documentIds)).map(id => documents.find(d => d.id === id))
  if (!ms.length || !ds.length) return { ...empty, issues: ['Scegli almeno un movimento e una fattura.'] }
  if (ms.some(m => !m || m.available == null || !Number.isFinite(m.available) || m.available <= 0 || m.why) || ds.some(d => !d || d.remaining == null || !Number.isFinite(d.remaining) || d.remaining <= 0 || d.why)) return { ...empty, issues: ['Una fonte selezionata non ha un residuo utilizzabile: apri le prove prima di abbinarla.'] }
  const txs = ms as MatchMovement[], docs = ds as MatchDocument[]
  if (txs.length > 1 && docs.length > 1) return { ...empty, issues: ['Lavora su un movimento alla volta oppure su una fattura alla volta, così ogni quota rimane riconoscibile.'] }
  if (new Set([...txs.map(t => t.currency), ...docs.map(d => d.currency)]).size !== 1 || !txs[0].currency) return { ...empty, issues: ['Seleziona documenti e movimenti nella stessa valuta. Nessuna conversione automatica.'] }
  if (txs.some(t => docs.some(d => Math.sign(t.signedAmount) !== d.direction))) return { ...empty, issues: ['Il verso non coincide: entrate con emesse, uscite con ricevute; verso inverso per i rimborsi.'] }
  const available = txs.reduce((n, t) => n + cents(t.available!), 0), needed = docs.reduce((n, d) => n + cents(d.remaining!), 0)
  if (docs.length > 1 && needed > available) return { ...empty, issues: ['Il movimento non copre tutti i residui selezionati. Servono le componenti della distinta per decidere la ripartizione: non distribuiamo il denaro in ordine di selezione.'] }
  if (txs.length > 1 && available > needed) return { ...empty, issues: ['I movimenti selezionati superano il residuo della fattura. Rimuovi quelli non pertinenti o verifica la distinta prima di ripartirli.'] }
  const pairs = txs.length === 1 ? docs.map(d => ({ movementId: txs[0].id, documentId: d.id, amount: Math.min(cents(txs[0].available!), cents(d.remaining!)) / 100 })) : txs.map(t => ({ movementId: t.id, documentId: docs[0].id, amount: t.available! }))
  const used = (id: string, kind: 'movementId' | 'documentId') => pairs.filter(p => p[kind] === id).reduce((n, p) => n + cents(p.amount), 0)
  return { pairs, issues: [], total: pairs.reduce((n, p) => n + cents(p.amount), 0) / 100,
    movementRemainders: txs.map(t => ({ id: t.id, amount: (cents(t.available!) - used(t.id, 'movementId')) / 100 })),
    documentRemainders: docs.map(d => ({ id: d.id, amount: (cents(d.remaining!) - used(d.id, 'documentId')) / 100 })) }
}

/**
 * §554 — Più movimenti per più fatture. Il database salva un movimento per più fatture, o una fattura per più
 * movimenti: non una matrice. Quando i due lati sommano lo stesso importo, si scompone in raccordi validi, uno per
 * movimento, in ordine di data: ognuno consuma i residui lasciati dal precedente. Esempio: 2.100 € → FPR 9/26
 * (2.562 €); poi 3.451 € → i 462 € rimasti di FPR 9/26 + FPR 13/26 (2.989 €). Si salvano in sequenza, e ogni passo
 * passa dagli stessi controlli di quote e residui del salvataggio singolo.
 */
export type ChainItem = { movements: string[]; invoices: string[]; pairs: MatchPair[] }
export function chainedPlan(movements: MatchMovement[], documents: MatchDocument[], movementIds: string[], documentIds: string[]): { items: ChainItem[]; issues: string[] } {
  const fail = (issue: string) => ({ items: [] as ChainItem[], issues: [issue] })
  const ms = Array.from(new Set(movementIds)).map(id => movements.find(m => m.id === id)), ds = Array.from(new Set(documentIds)).map(id => documents.find(d => d.id === id))
  if (!ms.length || !ds.length || ms.some(m => !m) || ds.some(d => !d)) return fail('Scegli almeno un movimento e una fattura.')
  const mv = (ms as MatchMovement[]).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)), dv = (ds as MatchDocument[]).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
  if (mv.some(m => m.why || m.available == null || m.available <= 0) || dv.some(d => d.why || d.remaining == null || d.remaining <= 0)) return fail('Una fonte selezionata non ha un residuo utilizzabile: apri le prove prima di abbinarla.')
  if (new Set([...mv.map(m => m.currency), ...dv.map(d => d.currency)]).size !== 1) return fail('Seleziona documenti e movimenti nella stessa valuta.')
  if (mv.some(m => dv.some(d => Math.sign(m.signedAmount) !== d.direction))) return fail('Il verso non coincide: entrate con emesse, uscite con ricevute.')
  const totalM = mv.reduce((n, m) => n + cents(m.available!), 0), totalD = dv.reduce((n, d) => n + cents(d.remaining!), 0)
  if (totalM !== totalD) return fail(`I movimenti sommano ${(totalM / 100).toFixed(2).replace('.', ',')} € e i residui delle fatture ${(totalD / 100).toFixed(2).replace('.', ',')} €: per raccordarli insieme le somme devono coincidere. Togli una voce, o lavora un gruppo alla volta.`)
  // scorrimento in ordine di data: ogni movimento riempie le fatture, una dopo l'altra
  const items: ChainItem[] = []
  let wm = movements.map(m => ({ ...m })), wd = documents.map(d => ({ ...d }))
  let di = 0, left = cents(dv[0].remaining!)
  for (const m of mv) {
    let room = cents(m.available!); const touched: string[] = []
    while (room > 0 && di < dv.length) {
      const take = Math.min(room, left); touched.push(dv[di].id); room -= take; left -= take
      if (left === 0) { di++; left = di < dv.length ? cents(dv[di].remaining!) : 0 }
    }
    const plan = matchingPlan(wm, wd, [m.id], touched)
    if (plan.issues.length) return fail(`Non si scompone in raccordi validi (${m.label}): ${plan.issues[0]} Lavora un gruppo alla volta.`)
    items.push({ movements: [m.id], invoices: touched, pairs: plan.pairs })
    wm = wm.map(x => x.id === m.id ? { ...x, available: 0, why: 'attribuito' } : x)
    wd = wd.map(d => { const used = plan.pairs.filter(p => p.documentId === d.id).reduce((n, p) => n + cents(p.amount), 0); return used ? { ...d, remaining: Math.max(0, cents(d.remaining ?? 0) - used) / 100 } : d })
  }
  return { items, issues: [] }
}
