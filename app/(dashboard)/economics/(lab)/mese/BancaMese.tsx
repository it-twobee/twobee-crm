import { createClient } from '@/lib/supabase/server'
import { monthLabel, shiftMonth } from '@/lib/pl'
import {
  counts, vatOf, vatTotals, vatLever,
  type MTx, type MAlloc, type VatSources,
} from '@/lib/mese-banca'
import { quarterOf, quarterMonths, quarterLabel, deadlineFor } from '@/lib/vat'
import { balance, matchCandidates, grossOf, type BankTx, type PlLineRef, type MatchCandidate } from '@/lib/bank'
import Link from '@/components/lab/LabLink'
import { eur2 } from '@/lib/money'
import { Info, ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'

type Row = Record<string, unknown>
type Tx = MTx & { invoice_id?: string | null; account_id?: string }
const num = (v: unknown) => Number(v ?? 0)
const r2 = (n: number) => Math.round(n * 100) / 100
const endOfMonth = (m: string) => `${m.slice(0, 8)}${new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate()}`

function Box({ title, total, note, children, open = true }: { title: string; total?: string; note?: string; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group bg-surface border border-border rounded-2xl overflow-hidden">
      <summary className="flex items-center gap-3 px-4 min-h-[52px] py-2 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-semibold text-text-primary">{title}</span>
          {note && <span className="block text-2xs text-text-tertiary leading-snug">{note}</span>}
        </span>
        {total && <span className="text-sm font-semibold text-text-primary tabular-nums">{total}</span>}
        <ChevronDown className="w-4 h-4 text-text-tertiary transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="border-t border-border">{children}</div>
    </details>
  )
}

function Note({ tone = 'info', children }: { tone?: 'info' | 'warning'; children: ReactNode }) {
  return (
    <div className={`flex gap-2 rounded-xl px-3 py-2.5 text-2xs leading-snug ${tone === 'warning' ? 'bg-warning-dim text-warning' : 'bg-surface-hover text-text-secondary'}`}>
      <Info className="w-4 h-4 shrink-0 mt-px" aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  )
}

export async function BancaMese({ month, today }: { month: string; today: string }) {
  const sb = await createClient()
  const upTo = today < endOfMonth(month) ? today : endOfMonth(month)
  
  const [
    { data: txRows }, { data: allocRows }, { data: invRows },
    { data: accRows }, { data: settl }, { data: clients }, { data: recHeads }, { data: recItems },
  ] = await Promise.all([
    sb.from('bank_transactions')
      .select('id, account_id, booked_on, amount, source, kind, counterparty, description, doc_ref, revenue_line_id, cost_line_id, no_match_needed, hidden_reason, payslip_id, hr_invoice_id, transfer_pair_id, invoice_id'),
    sb.from('bank_tx_lines').select('tx_id, revenue_line_id, cost_line_id, amount'),
    sb.from('invoices').select('id, number, direction, issued_on, counterparty_name, taxable, vat_amount, total, sign, client_id, paid_on, excluded_reason'),
    sb.from('bank_accounts').select('id, label, opening_balance'),
    sb.from('vat_settlements').select('year, quarter, to_pay, paid_on'),
    sb.from('clients').select('id, company_name, display_name'),
    sb.from('bank_invoice_reconciliations').select('id').eq('status', 'active'),
    sb.from('bank_invoice_reconciliation_items').select('reconciliation_id, tx_id, invoice_id'),
  ])

  const txs = (txRows ?? []) as unknown as Tx[]
  const allocs = ((allocRows ?? []) as Row[]).map(a => ({
    tx_id: String(a.tx_id), revenue_line_id: (a.revenue_line_id as string) ?? null,
    cost_line_id: (a.cost_line_id as string) ?? null, amount: num(a.amount),
  })) as MAlloc[]

  const invById = new Map(((invRows ?? []) as Row[]).map(i => [String(i.id), i]))
  const src: VatSources = {
    invoices: new Map(Array.from(invById, ([id, i]) => [id, { vat: num(i.vat_amount), total: num(i.total) }])),
    revenue: new Map(),
    cost: new Map(),
  }
  /* ── Il mese: i movimenti, uno per uno ─────────────────────────────────── */
  const here = txs.filter(t => counts(t) && t.booked_on.slice(0, 7) === month.slice(0, 7))
    .sort((a, b) => b.booked_on.localeCompare(a.booked_on))
  const entrate = here.filter(t => t.amount > 0)
  const uscite = here.filter(t => t.amount < 0)
  const sum = (xs: Tx[]) => r2(xs.reduce((s, t) => s + Math.abs(t.amount), 0))
  const vatMonth = vatTotals(here, allocs, src)

  const activeRec = new Set(((recHeads ?? []) as Row[]).map(h => String(h.id)))
  const recByTx = new Map<string, Row>()
  for (const it of (recItems ?? []) as Row[]) { const inv = invById.get(String(it.invoice_id)); if (activeRec.has(String(it.reconciliation_id)) && inv) recByTx.set(String(it.tx_id), inv) }
  const why = (t: Tx): string => {
    const inv = t.invoice_id ? invById.get(t.invoice_id) : null
    if (inv) return `fattura ${inv.number} · ${inv.counterparty_name}`
    const rec = recByTx.get(t.id)
    if (rec) return `fattura ${rec.number} · ${rec.counterparty_name} (raccordo)`
    if (t.payslip_id || t.hr_invoice_id) return 'personale'
    if (t.no_match_needed) return 'non richiede una riga'
    return 'nessuna fattura o raccordo'
  }
  /* ── Proposte per i movimenti senza fattura né riga (`matchCandidates`) ───
     Sono proposte: non si scrive niente, la conferma è di una persona (§189).
     Le righe già coperte da un movimento vero non sono candidate. */
  const nameOf = new Map(((clients ?? []) as Row[]).map(c => [String(c.id), String(c.display_name || c.company_name)]))
  const settled = new Set(Array.from(recByTx.values()).map(i => String(i.id)))
  for (const t of txs) if (t.invoice_id) settled.add(t.invoice_id)
  // proposte: le fatture ancora senza un movimento che le chiuda, emesse o ricevute
  const pool: PlLineRef[] = ((invRows ?? []) as Row[])
    .filter(i => !i.excluded_reason && !i.paid_on && !settled.has(String(i.id)) && num(i.sign) > 0)
    .map(i => ({
      id: String(i.id), month: `${String(i.issued_on).slice(0, 7)}-01`, label: `Fattura ${i.number} · ${i.counterparty_name}`,
      clientName: i.client_id ? nameOf.get(String(i.client_id)) ?? null : null,
      net: num(i.taxable), vatRate: num(i.taxable) > 0 ? r2(num(i.vat_amount) / num(i.taxable)) : 0,
      paid: false, direction: i.direction === 'emessa' ? 'in' as const : 'out' as const,
    }))
  const senzaRiga = here.filter(t => {
    if (t.no_match_needed || t.payslip_id || t.hr_invoice_id || t.invoice_id || recByTx.has(t.id)) return false
    if (['stipendio', 'imposta', 'finanziamento', 'commissione'].includes(t.kind)) return false
    return vatOf(t, allocs, src).via === null
  })
  const proposte = new Map<string, MatchCandidate[]>()
  for (const t of senzaRiga) {
    const c = matchCandidates(t as unknown as BankTx, pool).slice(0, 2)
    if (c.length) proposte.set(t.id, c)
  }
  const contesa = new Map<string, number>()
  for (const c of Array.from(proposte.values())) contesa.set(c[0].line.id, (contesa.get(c[0].line.id) ?? 0) + 1)

  const MovRow = ({ t }: { t: Tx }) => {
    const v = vatOf(t, allocs, src)
    const parte = v.basis > 0 && v.basis < Math.abs(t.amount) - 0.01
    return (
      <div className="px-4 py-2.5 border-b border-border/60 last:border-b-0">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-text-primary leading-snug break-words">{t.counterparty ?? t.description}</p>
            <p className="text-2xs text-text-tertiary leading-snug break-words">{t.booked_on.slice(0, 10)} · {t.kind} · {why(t)}</p>
            {proposte.get(t.id)?.map((c, i) => {
              const gross = grossOf(c.line)
              const iva = r2(gross - c.line.net)
              return (
                <p key={c.line.id} className={`text-2xs leading-snug break-words mt-1 ${i === 0 ? 'text-text-secondary' : 'text-text-tertiary'}`}>
                  {i === 0 ? 'Proposta' : 'Oppure'}: {c.line.label}{c.line.clientName ? ` · ${c.line.clientName}` : ''} · {monthLabel(c.line.month).toLowerCase()} · {Math.round(c.score * 100)}% ({c.why.join(', ')})
                  {iva > 0 && <> · IVA {eur2(iva)} se è questa</>}
                  {i === 0 && (contesa.get(c.line.id) ?? 0) > 1 && <span className="text-warning"> · contesa da {contesa.get(c.line.id)} movimenti</span>}
                </p>
              )
            })}
          </div>
          <div className="text-right whitespace-nowrap">
            <p className="text-sm font-semibold text-text-primary tabular-nums">{eur2(Math.abs(t.amount))}</p>
            <p className={`text-2xs tabular-nums ${v.via ? 'text-text-tertiary' : 'text-warning'}`}>
              {v.via === null ? 'IVA n/d' : v.via === 'natura' ? 'senza IVA' : `IVA ${eur2(v.vat)}${parte ? ' (parziale)' : ''}`}
            </p>
          </div>
        </div>
      </div>
    )
  }

  /* ── La leva dell'IVA: da quando non versiamo ───────────────────────────── */
  /* Si parte dal trimestre dopo l'ultimo versamento fatto (entro la data che si guarda):
     un trimestre senza una riga in `vat_settlements` non è «versato», è solo non
     ancora registrato — e il 3º, dovuto il 16 novembre, è IVA ancora in conto. */
  const versati = ((settl ?? []) as Row[])
    .filter(s => s.paid_on && String(s.paid_on).slice(0, 10) <= upTo)
    .map(s => ({ year: Number(s.year), q: Number(s.quarter) }))
    .sort((x, y) => x.year - y.year || x.q - y.q)
  const ultimo = versati.at(-1)
  const q = ultimo
    ? (ultimo.q === 4 ? { year: ultimo.year + 1, q: 1 as const } : { year: ultimo.year, q: (ultimo.q + 1) as 1 | 2 | 3 | 4 })
    : quarterOf(month)
  const from = quarterMonths(q)[0]
  const lever = vatLever(txs, allocs, src, from, upTo)
  const due = deadlineFor(quarterOf(from))

  const accounts = (accRows ?? []) as Row[]
  const saldo = r2(accounts.reduce((s, a) => s + balance(
    { opening_balance: num(a.opening_balance) },
    txs.filter(t => t.account_id === String(a.id)) as unknown as BankTx[], upTo).real, 0))

  const compensi = (
    <div className="p-4">
      <Note>
        <p>
          I compensi dei soci si calcolano dalle fatture incassate: il piano completo, con le voci e le percentuali,
          sta in <Link href="/economics/compensi" className="underline text-gold-text">Compensi</Link>.
        </p>
      </Note>
    </div>
  )

  const noteIva = (inUnk: number, outUnk: number) =>
    inUnk + outUnk > 0.01 ? `IVA non nota su ${eur2(inUnk)} entrati e ${eur2(outUnk)} usciti (nessuna fattura o raccordo)` : 'IVA nota su tutto'

  return (
    <>
      <section className="bg-surface border border-border rounded-2xl p-4" aria-label="Entrato e uscito">
        <p className="text-2xs text-text-tertiary">Passato dal conto in {monthLabel(month)} · lordo IVA</p>
        <div className="grid grid-cols-2 divide-x divide-border mt-2">
          <div className="pr-3">
            <p className="text-2xs text-text-tertiary">Entrato</p>
            <p className="text-xl font-semibold text-text-primary tabular-nums">{eur2(sum(entrate))}</p>
            <p className="text-2xs text-text-tertiary leading-snug">{entrate.length} movimenti · di cui IVA {eur2(vatMonth.inVat)}</p>
          </div>
          <div className="pl-3">
            <p className="text-2xs text-text-tertiary">Uscito</p>
            <p className="text-xl font-semibold text-text-primary tabular-nums">{eur2(sum(uscite))}</p>
            <p className="text-2xs text-text-tertiary leading-snug">{uscite.length} movimenti · di cui IVA detraibile {eur2(vatMonth.outVat)}</p>
          </div>
        </div>
        <p className="text-2xs text-text-tertiary leading-snug mt-3 pt-3 border-t border-border">
          Netto del mese {eur2(r2(sum(entrate) - sum(uscite)))} · {noteIva(vatMonth.inUnknown, vatMonth.outUnknown)}.
          Fuori: giroconti fra i nostri conti, movimenti nascosti, quelli nati da una spunta.
        </p>
      </section>

      <section className="bg-surface border border-border rounded-2xl p-4" aria-label="Leva dell'IVA">
        <p className="text-2xs text-text-tertiary">Leva dell&apos;IVA · dal {from} al {upTo}</p>
        <p className="text-xl font-semibold text-text-primary tabular-nums leading-tight">{eur2(lever.held)}</p>
        <p className="text-2xs text-text-secondary leading-snug mt-1">
          IVA incassata dai clienti {eur2(lever.inVat)} meno IVA pagata ai fornitori {eur2(lever.outVat)}: soldi dello Stato
          che stanno sul conto fino al versamento del {due.date} ({quarterLabel(quarterOf(from))}).
        </p>
        <div className="grid grid-cols-2 divide-x divide-border mt-3 pt-3 border-t border-border">
          <div className="pr-3">
            <p className="text-2xs text-text-tertiary">Saldo a oggi (banca)</p>
            <p className="text-base font-semibold text-text-primary tabular-nums">{eur2(saldo)}</p>
          </div>
          <div className="pl-3">
            <p className="text-2xs text-text-tertiary">Saldo senza la leva</p>
            <p className={`text-base font-semibold tabular-nums ${saldo - lever.held < 0 ? 'text-error' : 'text-text-primary'}`}>{eur2(r2(saldo - lever.held))}</p>
          </div>
        </div>
        <p className="text-2xs text-text-tertiary leading-snug mt-3">
          È IVA <em>passata dal conto</em>, non il debito fiscale: quello si calcola sulle fatture. {noteIva(lever.inUnknown, lever.outUnknown)}.
          {lever.outUnknown > 0.01 && <> Se tutta l&apos;uscita non agganciata avesse IVA al 22%, la leva scenderebbe a {eur2(r2(lever.held - lever.outUnknown * 0.22 / 1.22))}.</>}
        </p>
      </section>

      <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
        {senzaRiga.length > 0 && (
          <div className="lg:col-span-2">
            <Note>
              <p>
                <strong>{senzaRiga.length}</strong> movimenti di {monthLabel(month).toLowerCase()} non hanno né fattura né raccordo: per{' '}
                <strong>{proposte.size}</strong> c&apos;è una proposta (<code>matchCandidates</code>: importo lordo, numero documento, nome del cliente).
                Sono proposte e non si scrive niente: l&apos;aggancio lo conferma una persona.
              </p>
            </Note>
          </div>
        )}
        <Box title="Entrate" total={eur2(sum(entrate))} note={`${entrate.length} movimenti`}>
          {entrate.length === 0 ? <p className="px-4 py-5 text-sm text-text-tertiary">Nessun incasso in questo mese.</p> : entrate.map(t => <MovRow key={t.id} t={t} />)}
        </Box>
        <Box title="Uscite" total={eur2(sum(uscite))} note={`${uscite.length} movimenti`}>
          {uscite.length === 0 ? <p className="px-4 py-5 text-sm text-text-tertiary">Nessuna uscita in questo mese.</p> : uscite.map(t => <MovRow key={t.id} t={t} />)}
        </Box>
      </div>

      <Box title="Compensi dei soci dall'incassato" note="Solo ciò che la banca conferma" open>
        {compensi}
      </Box>
    </>
  )
}
