import 'server-only'
/**
 * Lo storico di ogni cliente dalle **fatture emesse** e dai pagamenti reali — la sola fonte dei numeri per
 * rischio, RFM, ultimo pagamento e fatture aperte. Il conto economico per righe non c'entra più: è stato
 * sostituito dalla catena accordo → fattura → banca.
 *
 * Una fattura è pagata se ha un movimento in banca raccordato (o agganciato), altrimenti se porta la data
 * d'incasso; è chiusa fuori banca se il segno «pagata da fonte esterna» lo dice (cessione di crediti,
 * compensazione). Un incasso in banca dello stesso importo lordo e non agganciato a niente la dà per
 * pagata «da raccordare»: non è un credito da recuperare. Le tabelle dei raccordi sono chiuse agli utenti,
 * quindi si legge col service role: chi chiama deve già aver verificato di essere admin.
 */
import { createAdminClient } from '@/lib/supabase/admin'
import type { ClientMonth } from '@/lib/client-economics'

type Row = Record<string, unknown>
const r2 = (n: number) => Math.round(n * 100) / 100

export type OpenInvoices = { oldest: string; count: number; amount: number; numbers: string[] }
export type ClientInvoiceHistory = {
  history: Record<string, ClientMonth[]>
  lastPayment: Record<string, string>
  openInvoices: Record<string, OpenInvoices>
  /** fatturato degli ultimi 12 mesi, IVA esclusa, netto delle note di credito */
  invoiced12: Record<string, number>
  /** clienti con almeno una fattura emessa */
  hasInvoices: Set<string>
  /** fatture emesse chiuse (id → data): incassate in banca o chiuse fuori banca (crediti d'imposta, compensazione…), anche con `paid_on` vuoto */
  closedOn: Record<string, string>
}

export async function loadClientInvoiceHistory(today: string): Promise<ClientInvoiceHistory> {
  const admin = createAdminClient()
  const [{ data: inv }, { data: heads }, { data: items }, { data: direct }, { data: free }, { data: marks }] = await Promise.all([
    admin.from('invoices').select('id, number, client_id, taxable, total, issued_on, paid_on, sign, excluded_reason, rectifies_id').eq('direction', 'emessa'),
    admin.from('bank_invoice_reconciliations').select('id').eq('status', 'active'),
    admin.from('bank_invoice_reconciliation_items').select('reconciliation_id, tx_id, invoice_id'),
    admin.from('bank_transactions').select('id, invoice_id').not('invoice_id', 'is', null),
    admin.from('bank_transactions').select('id, booked_on, amount').is('invoice_id', null).gt('amount', 0),
    admin.from('invoice_bank_marks').select('invoice_id').eq('status', 'pagata_esterna'),
  ])
  const active = new Set(((heads ?? []) as Row[]).map(h => String(h.id)))
  const txOf = new Map<string, string[]>()
  const push = (invoice: string, tx: string) => txOf.set(invoice, [...(txOf.get(invoice) ?? []), tx])
  for (const it of (items ?? []) as Row[]) if (active.has(String(it.reconciliation_id))) push(String(it.invoice_id), String(it.tx_id))
  for (const d of (direct ?? []) as Row[]) push(String(d.invoice_id), String(d.id))
  const linked = new Set(Array.from(txOf.values()).flat())
  const dateOf = new Map<string, string>()
  const ids = Array.from(linked)
  for (let k = 0; k < ids.length; k += 200) {
    const { data: tx } = await admin.from('bank_transactions').select('id, booked_on, amount').in('id', ids.slice(k, k + 200))
    for (const t of (tx ?? []) as Row[]) if (t.booked_on && Number(t.amount) > 0) dateOf.set(String(t.id), String(t.booked_on))
  }
  const freeIncoming = ((free ?? []) as Row[]).filter(t => t.booked_on && !linked.has(String(t.id)))
    .map(t => ({ id: String(t.id), date: String(t.booked_on), cents: Math.round(Number(t.amount) * 100) })).sort((a, b) => a.date.localeCompare(b.date))
  const outsideBank = new Set(((marks ?? []) as Row[]).map(m => String(m.invoice_id)))

  const rows = (inv ?? []) as Row[]
  const credited = new Map<string, number>()
  for (const r of rows) if (r.sign === -1 && !r.excluded_reason && r.rectifies_id) credited.set(String(r.rectifies_id), (credited.get(String(r.rectifies_id)) ?? 0) + Number(r.taxable ?? 0))
  const since = new Date(Date.parse(today) - 365 * 86400000).toISOString().slice(0, 10)

  const history = new Map<string, Map<string, ClientMonth>>()
  const out: ClientInvoiceHistory = { history: {}, lastPayment: {}, openInvoices: {}, invoiced12: {}, hasInvoices: new Set(), closedOn: {} }
  const used = new Set<string>()
  for (const r of rows.slice().sort((a, b) => String(a.issued_on).localeCompare(String(b.issued_on)))) {
    const client = r.client_id as string | null
    if (!client || r.excluded_reason) continue
    const issued = String(r.issued_on), taxable = Number(r.taxable ?? 0), sign = r.sign === -1 ? -1 : 1
    out.hasInvoices.add(client)
    if (issued >= since) out.invoiced12[client] = r2((out.invoiced12[client] ?? 0) + taxable * sign)
    const month = `${issued.slice(0, 7)}-01`
    const mine = history.get(client) ?? new Map<string, ClientMonth>()
    const cur = mine.get(month) ?? { month, amount: 0, paid: 0 }
    cur.amount = r2(cur.amount + taxable * sign)
    history.set(client, mine.set(month, cur))
    if (sign === -1) continue

    const bankDate = (txOf.get(String(r.id)) ?? []).map(t => dateOf.get(t)).filter(Boolean).sort().at(-1) as string | undefined
    let paidOn = bankDate ?? (r.paid_on as string | null) ?? null
    if (!paidOn && outsideBank.has(String(r.id))) { cur.paid = r2(cur.paid + taxable); out.closedOn[String(r.id)] = issued; continue }
    if (!paidOn) {
      const left = taxable - (credited.get(String(r.id)) ?? 0)
      if (left <= 0.5) continue
      const gross = Math.round(Number(r.total ?? 0) * 100)
      const hit = freeIncoming.find(t => !used.has(t.id) && t.cents === gross && t.date >= issued)
      if (hit) { used.add(hit.id); paidOn = hit.date }
      else {
        const o = out.openInvoices[client]
        out.openInvoices[client] = { oldest: o && o.oldest < issued ? o.oldest : issued, count: (o?.count ?? 0) + 1, amount: r2((o?.amount ?? 0) + left), numbers: [...(o?.numbers ?? []), String(r.number)] }
        continue
      }
    }
    cur.paid = r2(cur.paid + taxable)
    out.closedOn[String(r.id)] = paidOn
    if (!out.lastPayment[client] || paidOn > out.lastPayment[client]) out.lastPayment[client] = paidOn
  }
  for (const [client, months] of Array.from(history.entries())) out.history[client] = Array.from(months.values()).sort((a, b) => a.month.localeCompare(b.month))
  return out
}
