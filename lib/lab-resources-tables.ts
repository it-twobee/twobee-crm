import type { ExportSheet } from '@/lib/lab-export-commercialista'
import { resourceChecks, type AuditInput } from '@/lib/lab-resources-audit'
import { extras, externalRows, internalRows, personTaxes, taxMonths, vatQuarters } from '@/lib/lab-resources-analytics'
import type { ArchiveFilter } from '@/lib/lab-resources-archive'
import type { ResourceRow } from '@/lib/lab-resources'

/* §563 — le tabelle di Analytics come fogli Excel: le stesse righe che la pagina mostra, con gli stessi filtri.
   Un valore mancante è una cella vuota (n/d), mai uno zero. */
export type TableInput = Omit<AuditInput, 'hrInvoices' | 'txs'> & { hrInvoices: ResourceRow[]; txs: { id: string; date: string; amount: number }[]; params: ResourceRow[]; year: string }
const M = { kind: 'money' as const }
const low = (s: unknown) => String(s ?? '').toLocaleLowerCase('it')

export function labTable(name: string, d: TableInput, f: ArchiveFilter): ExportSheet | null {
  const rows = internalRows(d.people, d.slips).filter(r => (!f.q || low(r.person).includes(low(f.q))) && (!f.month || r.month === f.month.slice(0, 7)) && (!f.year || r.month.startsWith(f.year)))
  const months = taxMonths(internalRows(d.people, d.slips), d.f24, d.f24Lines, d.today).filter(m => (!f.month || m.month === f.month.slice(0, 7)) && (!f.year || m.month.startsWith(f.year)))
  const dir = f.desc ? -1 : 1
  if (name === 'interni') {
    const by = { periodo: (a: typeof rows[0], b: typeof rows[0]) => a.month.localeCompare(b.month), persona: (a: typeof rows[0], b: typeof rows[0]) => a.person.localeCompare(b.person, 'it'), importo: (a: typeof rows[0], b: typeof rows[0]) => (a.net ?? 0) - (b.net ?? 0) }[f.sort]
    return { name: 'Interni · cedolini', columns: [{ title: 'Persona' }, { title: 'Competenza' }, { title: 'Lordo', ...M }, { title: 'Netto', ...M }, { title: 'IRPEF', ...M }, { title: 'Contributi dipendente', ...M }, { title: 'Addizionali', ...M }, { title: 'Quattordicesima', ...M }, { title: 'Tredicesima', ...M }, { title: 'INPS azienda', ...M }, { title: 'INAIL', ...M }, { title: 'TFR maturato', ...M }, { title: 'Netto pagato il', kind: 'date' }, { title: 'F24 pagato il', kind: 'date' }],
      rows: [...rows].sort((a, b) => dir * by(a, b) || a.person.localeCompare(b.person, 'it')).map(r => [r.person, r.month, r.gross, r.net, r.irpef, r.employee, r.surcharges, r.fourteenth, r.thirteenth, r.employer, r.inail, r.tfr, r.netPaidOn, r.f24PaidOn]) }
  }
  if (name === 'tasse') return { name: 'Tasse · F24 per mese', columns: [{ title: 'Competenza' }, { title: 'Cedolini' }, { title: 'IRPEF dai cedolini', ...M }, { title: 'Ritenute nell’F24', ...M }, { title: 'Crediti compensati', ...M }, { title: 'INPS nell’F24', ...M }, { title: 'Contributi dipendenti', ...M }, { title: 'Quota azienda (ricavata)', ...M }, { title: 'INAIL', ...M }, { title: 'Altro', ...M }, { title: 'Totale F24', ...M }, { title: 'Scadenza', kind: 'date' }, { title: 'Pagato il', kind: 'date' }, { title: 'Stato' }],
    rows: (f.desc ? [...months].reverse() : months).map(m => [m.month, m.payslips, m.irpefPayslips, m.irpefF24, m.creditsF24, m.inpsF24, m.employeePayslips, m.employerDerived, m.inailF24, m.otherF24, m.f24Total, m.due, m.paidOn, m.state === 'pagato' ? 'Pagato' : m.state === 'da_pagare' ? 'Da pagare' : 'F24 non ancora fatto']) }
  if (name === 'persone-tasse') return { name: 'Tasse per dipendente', columns: [{ title: 'Persona' }, { title: 'IRPEF trattenuta', ...M }, { title: 'Contributi dipendente', ...M }, { title: 'IRPEF già versata', ...M }, { title: 'Contributi già versati', ...M }, { title: 'IRPEF da versare', ...M }, { title: 'Contributi da versare', ...M }, { title: 'Mesi versati' }, { title: 'Mesi da versare' }],
    rows: personTaxes(rows, months).map(p => [p.person, p.irpef, p.employee, p.paidIrpef, p.paidEmployee, p.dueIrpef, p.dueEmployee, p.monthsPaid, p.monthsDue]) }
  if (name === 'tredicesime') return { name: `13ª e 14ª ${d.year}`, columns: [{ title: 'Persona' }, { title: 'Mensilità' }, { title: 'RAL', ...M }, { title: 'Cedolini' }, { title: '14ª erogata', ...M }, { title: '14ª maturata (stima)', ...M }, { title: '14ª residua (stima)', ...M }, { title: '13ª erogata', ...M }, { title: '13ª maturata (stima)', ...M }, { title: '13ª residua (stima)', ...M }],
    rows: extras(d.people, internalRows(d.people, d.slips), d.year).filter(e => !f.q || low(e.person).includes(low(f.q))).map(e => [e.person, e.months, e.gross, e.slips, e.paid14, e.accrued14, e.open14, e.paid13, e.accrued13, e.open13]) }
  if (name === 'esterni') {
    const ex = externalRows(d.people, d.invoices, d.hrInvoices, d.paidByInvoice).filter(e => (!f.q || low(`${e.person} ${e.number}`).includes(low(f.q))) && (!f.month || e.month === f.month.slice(0, 7)) && (!f.year || e.month.startsWith(f.year)))
    return { name: 'Esterni · fatture', columns: [{ title: 'Professionista' }, { title: 'Fattura' }, { title: 'Emessa il', kind: 'date' }, { title: 'Imponibile', ...M }, { title: 'IVA', ...M }, { title: 'Ritenuta', ...M }, { title: 'Totale', ...M }, { title: 'Da pagare', ...M }, { title: 'Pagato (banca)', ...M }, { title: 'Residuo', ...M }, { title: 'Stato' }],
      rows: ex.map(e => [e.person, e.number, e.issuedOn, e.taxable, e.vat, e.withholding, e.total, e.toPay, e.paid, e.open, e.status === 'pagata' ? 'Pagata' : e.status === 'parziale' ? 'Pagata in parte' : 'Da pagare']) }
  }
  if (name === 'riscontri') return { name: 'Riscontri', columns: [{ title: 'Area' }, { title: 'Controllo' }, { title: 'Esito' }, { title: 'Dettaglio' }, { title: 'Voci' }],
    rows: resourceChecks({ ...d, hrInvoices: d.hrInvoices }).map(c => [c.area, c.title, c.status === 'ok' ? 'Torna' : c.status === 'warn' ? 'Da vedere' : 'Non torna', c.detail, c.items.join(' | ')]) }
  if (name === 'iva') return { name: 'IVA per trimestre', columns: [{ title: 'Trimestre' }, { title: 'IVA sulle vendite', ...M }, { title: 'IVA sugli acquisti', ...M }, { title: 'Saldo calcolato', ...M }, { title: 'Versata con F24', ...M }, { title: 'Scarto versato − saldo', ...M }, { title: 'Scadenza', kind: 'date' }, { title: 'Stato' }],
    rows: vatQuarters(d.invoices, d.f24, d.f24Lines, d.today).filter(v => !f.year || v.key.startsWith(f.year)).map(v => [v.label, v.sales, v.purchases, v.balance, v.paid, v.gap, v.deadline, v.state === 'versata' ? 'Versata' : v.state === 'credito' ? 'A credito' : v.state === 'a_zero' ? 'Saldo a zero' : 'Da versare']) }
  return null
}
