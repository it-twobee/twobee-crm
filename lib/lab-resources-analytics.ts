import { resourceGroup, type ResourceRow } from '@/lib/lab-resources'
import type { LabInvoice } from '@/lib/lab-invoices'

/* §563 — Analytics di Risorse & tasse: interni, esterni, tasse pagate e da pagare, tredicesima e quattordicesima.
   Pura: legge le righe già caricate dal Lab e non scrive niente. Quello che manca resta `null` (n/d), mai zero. */
export const num = (v: unknown): number | null => v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v)
export const r2 = (x: number) => Math.round(x * 100) / 100
export const sumKnown = (xs: (number | null)[]): number | null => { const k = xs.filter((x): x is number => x != null); return k.length ? r2(k.reduce((a, b) => a + b, 0)) : null }
const ym = (v: unknown) => String(v ?? '').slice(0, 7)
const nameKey = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ')

/* ── interni: dipendenti e assimilati, un cedolino per riga ── */
export type PayRow = {
  personId: string; person: string; month: string
  gross: number | null; net: number | null; irpef: number | null; employee: number | null; surcharges: number | null
  thirteenth: number | null; fourteenth: number | null; employer: number | null; inail: number | null; tfr: number | null
  netPaidOn: string | null; f24PaidOn: string | null; status: string | null
}
export function internalRows(people: ResourceRow[], slips: ResourceRow[]): PayRow[] {
  const byId = new Map(people.filter(p => resourceGroup(p.contract_kind) === 'dipendenti').map(p => [String(p.id), String(p.full_name ?? 'Risorsa n/d')]))
  return slips.filter(s => byId.has(String(s.person_id))).map(s => ({
    personId: String(s.person_id), person: byId.get(String(s.person_id))!, month: ym(s.month),
    gross: num(s.total_earnings), net: num(s.net_paid), irpef: num(s.irpef), employee: num(s.employee_contrib), surcharges: num(s.surcharges),
    thirteenth: num(s.thirteenth), fourteenth: num(s.fourteenth), employer: num(s.employer_contrib), inail: num(s.inail), tfr: num(s.tfr_accrued),
    netPaidOn: s.net_paid_on ? String(s.net_paid_on) : null, f24PaidOn: s.f24_paid_on ? String(s.f24_paid_on) : null, status: s.payment_status ? String(s.payment_status) : null,
  })).sort((a, b) => a.month.localeCompare(b.month) || a.person.localeCompare(b.person, 'it'))
}

/* ── tasse: un mese di competenza = un cedolino aggregato + il suo F24 ── */
export type TaxMonth = {
  month: string; payslips: number
  irpefPayslips: number | null; employeePayslips: number | null
  irpefF24: number | null; creditsF24: number | null; inpsF24: number | null; inailF24: number | null; otherF24: number | null; ivaF24: number | null
  /** quota INPS a carico azienda **ricavata**: INPS dell'F24 meno la quota dei dipendenti. Aggregata: per persona resta n/d. */
  employerDerived: number | null
  docId: string | null; due: string; f24Total: number | null; paidOn: string | null
  state: 'pagato' | 'da_pagare' | 'non_in_f24'
}
const nextDue = (month: string) => { const [y, m] = month.split('-').map(Number); const d = new Date(Date.UTC(y, m, 16)); return d.toISOString().slice(0, 10) }
export function taxMonths(rows: PayRow[], f24: ResourceRow[], lines: ResourceRow[], today: string): TaxMonth[] {
  const months = Array.from(new Set(rows.map(r => r.month))).sort()
  return months.map(month => {
    const slips = rows.filter(r => r.month === month)
    const own = lines.filter(l => ym(l.period) === month && String(l.kind) !== 'iva')
    const doc = f24.find(d => own.some(l => l.doc_id === d.id)) ?? null
    const sumKind = (k: string[]) => own.some(l => k.includes(String(l.kind))) ? r2(own.filter(l => k.includes(String(l.kind))).reduce((t, l) => t + (num(l.amount) ?? 0), 0)) : null
    const inps = sumKind(['inps']), emp = sumKnown(slips.map(s => s.employee))
    const paidOn = doc?.paid_on ? String(doc.paid_on) : null
    const due = doc?.due_date ? String(doc.due_date) : nextDue(month)
    return {
      month, payslips: slips.length, irpefPayslips: sumKnown(slips.map(s => s.irpef)), employeePayslips: emp,
      irpefF24: sumKind(['ritenute']), creditsF24: sumKind(['credito']), inpsF24: inps, inailF24: sumKind(['inail']), otherF24: sumKind(['altro']), ivaF24: null,
      employerDerived: inps != null && emp != null ? r2(inps - emp) : null,
      docId: doc ? String(doc.id) : null, due, f24Total: doc ? num(doc.total) : null, paidOn,
      state: !doc ? 'non_in_f24' : paidOn ? 'pagato' : 'da_pagare',
    }
  })
}

/* ── per persona: tasse trattenute, pagate e da pagare ── */
export type PersonTaxes = { personId: string; person: string; irpef: number | null; employee: number | null; paidIrpef: number | null; paidEmployee: number | null; dueIrpef: number | null; dueEmployee: number | null; monthsPaid: number; monthsDue: number }
export function personTaxes(rows: PayRow[], months: TaxMonth[]): PersonTaxes[] {
  const state = new Map(months.map(m => [m.month, m.state]))
  return Array.from(new Set(rows.map(r => r.personId))).map(id => {
    const mine = rows.filter(r => r.personId === id), paid = mine.filter(r => state.get(r.month) === 'pagato'), due = mine.filter(r => state.get(r.month) !== 'pagato')
    return { personId: id, person: mine[0].person, irpef: sumKnown(mine.map(r => r.irpef)), employee: sumKnown(mine.map(r => r.employee)),
      paidIrpef: sumKnown(paid.map(r => r.irpef)), paidEmployee: sumKnown(paid.map(r => r.employee)),
      dueIrpef: due.length ? sumKnown(due.map(r => r.irpef)) ?? 0 : 0, dueEmployee: due.length ? sumKnown(due.map(r => r.employee)) ?? 0 : 0, monthsPaid: paid.length, monthsDue: due.length }
  }).sort((a, b) => a.person.localeCompare(b.person, 'it'))
}

/* ── tredicesima e quattordicesima ── */
export type Extra = { personId: string; person: string; months: number | null; gross: number | null; slips: number
  paid13: number; paid14: number
  /** maturato teorico: una mensilità (RAL / mensilità) per i mesi di rapporto nell'anno. È una stima, non il cedolino. */
  accrued13: number | null; accrued14: number | null; open13: number | null; open14: number | null }
export function extras(people: ResourceRow[], rows: PayRow[], year: string): Extra[] {
  return people.filter(p => resourceGroup(p.contract_kind) === 'dipendenti').map(p => {
    const mine = rows.filter(r => r.personId === String(p.id) && r.month.startsWith(year))
    const ral = num(p.gross_year), mens = num(p.months)
    const start = String(p.hired_on ?? p.start_date ?? ''), first = start.startsWith(year) ? Number(start.slice(5, 7)) : 1
    const worked = Math.max(0, 12 - first + 1)
    const one = ral != null && mens ? ral / mens : null
    const per = one == null ? null : r2(one * worked / 12)
    const paid13 = r2(mine.reduce((t, r) => t + (r.thirteenth ?? 0), 0)), paid14 = r2(mine.reduce((t, r) => t + (r.fourteenth ?? 0), 0))
    const has13 = mens != null && mens >= 13, has14 = mens != null && mens >= 14
    return { personId: String(p.id), person: String(p.full_name ?? 'Risorsa n/d'), months: mens, gross: ral, slips: mine.length, paid13, paid14,
      accrued13: has13 ? per : mens == null ? null : 0, accrued14: has14 ? per : mens == null ? null : 0,
      open13: has13 && per != null ? r2(per - paid13) : null, open14: has14 && per != null ? r2(per - paid14) : null }
  }).sort((a, b) => a.person.localeCompare(b.person, 'it'))
}

/* ── esterni: professionisti, fatture ricevute dalla fonte canonica ── */
export type ExternalRow = { personId: string; person: string; invoiceId: string; number: string; issuedOn: string; month: string
  taxable: number; vat: number; withholding: number; total: number; toPay: number; paid: number; open: number; status: 'pagata' | 'parziale' | 'da_pagare'
  hrRow: boolean; pdf: boolean }
export function externalRows(people: ResourceRow[], invoices: LabInvoice[], hrInvoices: ResourceRow[], paidByInvoice: Map<string, number>): ExternalRow[] {
  const out: ExternalRow[] = []
  for (const p of people.filter(x => resourceGroup(x.contract_kind) === 'professionisti')) {
    const key = nameKey(p.full_name)
    for (const i of invoices) {
      if (i.direction !== 'ricevuta' || i.sign <= 0 || i.excludedReason || nameKey(i.counterpartyName) !== key) continue
      const toPay = r2(i.total - (i.withholding > 0 && i.withholding < i.total ? i.withholding : 0))
      const paid = r2(paidByInvoice.get(i.id) ?? 0)
      out.push({ personId: String(p.id), person: String(p.full_name), invoiceId: i.id, number: i.number, issuedOn: i.issuedOn, month: i.issuedOn.slice(0, 7),
        taxable: i.taxable, vat: i.vatAmount, withholding: i.withholding, total: i.total, toPay, paid, open: r2(Math.max(0, toPay - paid)),
        status: paid >= toPay - 0.005 ? 'pagata' : paid > 0 ? 'parziale' : 'da_pagare',
        hrRow: hrInvoices.some(h => h.invoice_id === i.id), pdf: !!i.pdfPath })
    }
  }
  return out.sort((a, b) => a.issuedOn.localeCompare(b.issuedOn) || a.person.localeCompare(b.person, 'it'))
}

/* ── IVA: il saldo di ogni trimestre calcolato dalle fatture, contro quello che l'F24 ha versato ── */
export type VatQuarter = { key: string; label: string; sales: number; purchases: number; balance: number; paid: number | null; gap: number | null; deadline: string; state: 'versata' | 'da_versare' | 'credito' | 'a_zero'; docIds: string[] }
export function vatQuarters(invoices: LabInvoice[], f24: ResourceRow[], lines: ResourceRow[], today: string): VatQuarter[] {
  const q = (d: string) => `${d.slice(0, 4)}-T${Math.ceil(Number(d.slice(5, 7)) / 3)}`
  const acc = new Map<string, { sales: number; purchases: number }>()
  for (const i of invoices) {
    if (i.excludedReason) continue
    const k = q(i.issuedOn), row = acc.get(k) ?? { sales: 0, purchases: 0 }, v = i.vatAmount * i.sign
    if (i.direction === 'emessa') row.sales += v; else row.purchases += v
    acc.set(k, row)
  }
  const paidBy = new Map<string, { sum: number; docs: Set<string>; paid: boolean }>()
  for (const l of lines.filter(x => String(x.kind) === 'iva')) {
    const doc = f24.find(d => d.id === l.doc_id), k = q(`${ym(l.period)}-01`), row = paidBy.get(k) ?? { sum: 0, docs: new Set<string>(), paid: true }
    row.sum += num(l.amount) ?? 0; row.docs.add(String(l.doc_id)); if (!doc?.paid_on) row.paid = false
    paidBy.set(k, row)
  }
  const due = (k: string) => { const y = Number(k.slice(0, 4)), n = Number(k.slice(-1)); return n === 1 ? `${y}-05-16` : n === 2 ? `${y}-08-20` : n === 3 ? `${y}-11-16` : `${y + 1}-03-16` }
  return Array.from(new Set([...Array.from(acc.keys()), ...Array.from(paidBy.keys())])).sort().map(key => {
    const a = acc.get(key) ?? { sales: 0, purchases: 0 }, p = paidBy.get(key), balance = r2(a.sales - a.purchases), paid = p && p.paid ? r2(p.sum) : null
    return { key, label: key, sales: r2(a.sales), purchases: r2(a.purchases), balance, paid, gap: paid == null ? null : r2(paid - balance), deadline: due(key), docIds: p ? Array.from(p.docs) : [],
      state: paid != null ? 'versata' : Math.abs(balance) < 0.5 ? 'a_zero' : balance < 0 ? 'credito' : 'da_versare' }
  })
}
