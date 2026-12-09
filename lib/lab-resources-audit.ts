import { resourceGroup, type ResourceRow } from '@/lib/lab-resources'
import { externalRows, internalRows, num, r2, taxMonths, type ExternalRow } from '@/lib/lab-resources-analytics'
import type { LabInvoice } from '@/lib/lab-invoices'
import { oneriDatore } from '@/lib/lab-oneri-datore'

/* §563 — i riscontri di Risorse & tasse: ogni numero della sezione si confronta con il documento o la fonte che lo
   deve spiegare. Un riscontro è «ok» (torna), «da vedere» (manca una fonte: n/d, non un errore) o «non torna»
   (due fonti dicono cose diverse, con lo scarto). Pura: gli stessi dati della pagina, nessuna scrittura. */
export type CheckStatus = 'ok' | 'warn' | 'ko'
export type Check = { id: string; area: 'cedolini' | 'f24' | 'esterni' | 'iva'; title: string; status: CheckStatus; detail: string; items: string[] }
export type AuditInput = {
  people: ResourceRow[]; slips: ResourceRow[]; hrInvoices: ResourceRow[]; pdfs: ResourceRow[]; originals: ResourceRow[]
  f24: ResourceRow[]; f24Lines: ResourceRow[]; hrF24: ResourceRow[]; params?: ResourceRow[]; allocations: ResourceRow[]; txs: { id: string; date: string; amount: number }[]
  invoices: LabInvoice[]; paidByInvoice: Map<string, number>; today: string
}
const mk = (id: string, area: Check['area'], title: string, items: string[], okText: string, status: CheckStatus = 'ko', warnText = ''): Check =>
  items.length ? { id, area, title, status, detail: warnText || `${items.length} da correggere`, items } : { id, area, title, status: 'ok', detail: okText, items: [] }
const ym = (v: unknown) => String(v ?? '').slice(0, 7)
const label = (month: string) => month.slice(0, 7)

export function resourceChecks(d: AuditInput): Check[] {
  const checks: Check[] = []
  const staff = d.people.filter(p => resourceGroup(p.contract_kind) === 'dipendenti'), name = new Map(d.people.map(p => [String(p.id), String(p.full_name ?? 'Risorsa n/d')]))
  const slips = d.slips.filter(s => staff.some(p => p.id === s.person_id))

  checks.push(mk('cedolini-quadrano', 'cedolini', 'Netto del cedolino = competenze − trattenute (± arrotondamento)',
    slips.flatMap(s => {
      const calc = r2((num(s.total_earnings) ?? 0) - (num(s.employee_contrib) ?? 0) - (num(s.irpef) ?? 0) - (num(s.surcharges) ?? 0) - (num(s.other_deductions) ?? 0) + (num(s.rounding) ?? 0))
      const net = num(s.net_paid)
      return net == null || Math.abs(calc - net) > 0.02 ? [`${name.get(String(s.person_id))} ${label(String(s.month))}: registro ${net ?? 'n/d'}, calcolo ${calc}`] : []
    }), `${slips.length} cedolini quadrano`))

  const has = (s: ResourceRow) => d.originals.some(o => o.kind === 'cedolino' && o.person_id === s.person_id && ym(o.period) === ym(s.month) && o.has_file)
    || d.pdfs.some(p => p.profile_id && p.profile_id === staff.find(x => x.id === s.person_id)?.profile_id && Number(p.month) === Number(String(s.month).slice(5, 7)) && Number(p.year) === Number(String(s.month).slice(0, 4)) && p.has_file)
  checks.push(mk('cedolini-originali', 'cedolini', 'Ogni cedolino ha il suo documento originale', slips.filter(s => !has(s)).map(s => `${name.get(String(s.person_id))} ${label(String(s.month))}: documento da caricare`), `${slips.length} cedolini con l’originale collegato`))

  /* NULL sul cedolino = il consulente non ha mandato il prospetto individuale. Non è n/d dove l'F24 del mese lo spiega:
     il DM10 contiene la quota di tutti e `splitEmployer` la ripartisce, ma solo se l'aliquota che ne esce sta nella banda (§579). */
  const noEmployer = slips.filter(s => num(s.employee_contrib) != null && (num(s.employee_contrib) ?? 0) > 3 && num(s.employer_contrib) == null)
  const derived = new Map<string, number>(), why = new Map<string, string>()
  for (const m of Array.from(new Set(noEmployer.map(s => ym(s.month))))) for (const o of oneriDatore(d.people, d.slips, d.params ?? [], d.hrF24, d.f24Lines, d.f24, `${m}-01`)) { if (o.employer != null) derived.set(o.slipId, o.employer); else why.set(o.slipId, o.perche) }
  const open = noEmployer.filter(s => !derived.has(String(s.id)))
  checks.push(mk('cedolini-datore', 'cedolini', 'Contributi a carico azienda per persona', open.map(s => `${name.get(String(s.person_id))} ${label(String(s.month))}: ${why.get(String(s.id)) ?? 'F24 del mese non disponibile'}`),
    noEmployer.length ? `Ricavati dall’F24 del mese per ${noEmployer.length} cedolini senza prospetto individuale (ripartizione sull’imponibile, aliquota nella banda plausibile)` : 'Presenti su tutti i cedolini', 'warn',
    `n/d su ${open.length} cedolini: l’F24 del mese non li spiega in modo plausibile. L’INPS totale resta in F24.`))

  const rows = internalRows(d.people, d.slips), months = taxMonths(rows, d.f24, d.f24Lines, d.today)
  checks.push(mk('f24-righe', 'f24', 'Totale di ogni F24 = somma delle sue righe',
    d.f24.flatMap(doc => { const ls = d.f24Lines.filter(l => l.doc_id === doc.id); const sum = r2(ls.reduce((t, l) => t + (String(l.kind) === 'credito' ? -1 : 1) * (num(l.amount) ?? 0), 0)); const tot = num(doc.total)
      return tot == null || Math.abs(sum - tot) > 0.01 ? [`F24 ${String(doc.due_date)}: totale ${tot ?? 'n/d'}, righe ${sum}`] : [] }), `${d.f24.length} modelli quadrano`))

  const moved = (id: unknown) => r2(d.allocations.filter(a => a.f24_id === id).reduce((t, a) => t + (num(a.amount) ?? 0), 0))
  checks.push(mk('f24-banca', 'f24', 'Ogni F24 pagato ha un movimento in banca dello stesso importo',
    d.f24.filter(doc => doc.paid_on).flatMap(doc => { const m = moved(doc.id), tot = num(doc.total); return tot != null && Math.abs(m - tot) > 0.01 ? [`F24 ${String(doc.due_date)}: ${tot} dovuto, ${m} in banca`] : [] }), `${d.f24.filter(x => x.paid_on).length} versamenti riscontrati in banca`))

  checks.push(mk('f24-date', 'f24', 'La data di pagamento del modello coincide con quella del movimento',
    d.f24.filter(doc => doc.paid_on).flatMap(doc => { const ids = d.allocations.filter(a => a.f24_id === doc.id).map(a => a.tx_id); const dates = d.txs.filter(t => ids.includes(t.id)).map(t => t.date)
      return dates.length && !dates.includes(String(doc.paid_on)) ? [`F24 ${String(doc.due_date)}: modello ${String(doc.paid_on)}, banca ${dates.join(', ')}`] : [] }), 'Le date coincidono'))

  checks.push(mk('f24-originali', 'f24', 'Ogni F24 ha il suo documento originale',
    d.f24.filter(doc => !d.originals.some(o => o.kind === 'f24' && o.f24_id === doc.id && o.has_file)).map(doc => `F24 ${String(doc.due_date)}: documento da caricare`), `${d.f24.length} modelli con l’originale`))

  checks.push(mk('f24-ritenute', 'f24', 'Ritenute IRPEF dell’F24 = IRPEF dei cedolini del mese',
    months.flatMap(m => m.irpefF24 == null ? [`${label(m.month)}: nessun F24 con le ritenute del mese`] : m.irpefPayslips != null && Math.abs(m.irpefF24 - m.irpefPayslips) > 0.05 ? [`${label(m.month)}: F24 ${m.irpefF24}, cedolini ${m.irpefPayslips}`] : []), `${months.length} mesi tornano al centesimo`))

  checks.push(mk('f24-inps', 'f24', 'INPS dell’F24 ≥ contributi trattenuti ai dipendenti',
    months.flatMap(m => m.inpsF24 != null && m.employeePayslips != null && m.inpsF24 < m.employeePayslips - 0.05 ? [`${label(m.month)}: F24 ${m.inpsF24}, trattenuti ${m.employeePayslips}`] : []), 'La quota azienda ricavata non è mai negativa'))

  checks.push(mk('f24-hr', 'f24', 'Riepilogo F24 del personale = modello (IVA esclusa)',
    d.hrF24.flatMap(h => { const doc = d.f24.find(x => d.f24Lines.some(l => l.doc_id === x.id && l.hr_f24_id === h.id)); if (!doc) return [`${label(String(h.month))}: nessun modello collegato`]
      const iva = d.f24Lines.filter(l => l.doc_id === doc.id && String(l.kind) === 'iva').reduce((t, l) => t + (num(l.amount) ?? 0), 0), exp = r2((num(doc.total) ?? 0) - iva), got = num(h.total)
      return got == null || Math.abs(exp - got) > 0.01 ? [`${label(String(h.month))}: riepilogo ${got ?? 'n/d'}, modello ${exp}`] : [] }), `${d.hrF24.length} riepiloghi uguali al modello`))

  checks.push(mk('f24-scaduti', 'f24', 'Versamenti dovuti e non fatti',
    months.filter(m => m.state !== 'pagato' && m.due < d.today).map(m => `${label(m.month)}: scadenza ${m.due}, ${m.state === 'non_in_f24' ? 'nessun F24' : 'F24 non pagato'}`), 'Nessun versamento scaduto', 'ko', 'Scadenza passata e nessun pagamento in banca'))

  const ext: ExternalRow[] = externalRows(d.people, d.invoices, d.hrInvoices, d.paidByInvoice)
  checks.push(mk('esterni-hr', 'esterni', 'Ogni fattura di un professionista è nel riepilogo risorse',
    ext.filter(e => !e.hrRow).map(e => `${e.person} · ${e.number} (${e.issuedOn}): non è nel riepilogo risorse`), `${ext.length} fatture collegate`))
  checks.push(mk('esterni-importi', 'esterni', 'Importo a pagare del riepilogo = fattura (lordo − ritenuta)',
    d.hrInvoices.flatMap(h => { const f = ext.find(e => e.invoiceId === h.invoice_id); if (!f) return h.invoice_id ? [] : [`${name.get(String(h.person_id))} ${label(String(h.month))}: riga senza fattura collegata`]
      const got = num(h.amount_to_pay); return got == null || Math.abs(got - f.toPay) > 0.01 ? [`${f.person} · ${f.number}: riepilogo ${got ?? 'n/d'}, fattura ${f.toPay}`] : [] }), 'Gli importi coincidono'))
  return checks
}

export type VatPeriodLite = { label: string; deadline: string; settlement: Record<string, unknown> | null; due: number | null; estimated: number | null; documents: { debit: number; credit: number; balance: number } | null; paid: number | null; residual: number | null }
export function vatChecks(periods: VatPeriodLite[], today: string): Check[] {
  const out: Check[] = []
  out.push(mk('iva-scarto', 'iva', 'IVA dal modello = IVA calcolata sulle fatture',
    periods.flatMap(p => p.settlement && p.documents && Math.abs((num((p.settlement as Record<string, unknown>).to_pay) ?? 0) - p.documents.balance) > 0.5
      ? [`${p.label}: modello ${num((p.settlement as Record<string, unknown>).to_pay)}, fatture ${r2(p.documents.balance)} (scarto ${r2((num((p.settlement as Record<string, unknown>).to_pay) ?? 0) - p.documents.balance)})`] : []), 'Modello e fatture coincidono', 'warn', 'Scarto da chiarire col commercialista: il modello prevale, le fatture lo spiegano'))
  out.push(mk('iva-versamento', 'iva', 'Ogni trimestre scaduto ha il suo versamento',
    periods.filter(p => p.deadline < today && (p.due ?? 0) > 0.5 && (p.residual == null || p.residual > 0.5)).map(p => `${p.label}: scadenza ${p.deadline}, dovuto ${p.due}, versato ${p.paid ?? 'n/d'}`), 'Tutto versato', 'ko', 'Scaduto senza pagamento provato in banca'))
  return out
}
