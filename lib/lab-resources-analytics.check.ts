import { extras, externalRows, internalRows, personTaxes, taxMonths } from './lab-resources-analytics'
import { resourceChecks, vatChecks } from './lab-resources-audit'
import { f24Docs, parseArchiveFilter, payslipDocs, sortDocs } from './lab-resources-archive'
import type { LabInvoice } from './lab-invoices'
let fail = 0
const is = (l: string, g: unknown, w: unknown) => { const ok = JSON.stringify(g) === JSON.stringify(w); if (!ok) fail++; console.log(`${ok ? 'OK ' : 'NO '} ${l.padEnd(58)} ${JSON.stringify(g)}${ok ? '' : ` atteso ${JSON.stringify(w)}`}`) }
const today = '2026-12-04'
const people = [{ id: 'p1', full_name: 'Michele Cristallo', contract_kind: 'indeterminato', gross_year: 14000, months: 14, hired_on: '2026-05-06', profile_id: 'u1' },
  { id: 'p2', full_name: 'Gabriele Saraiello', contract_kind: 'piva_forfettario', gross_year: 15600, months: 12 }]
const slip = (month: string, o: Record<string, unknown> = {}) => ({ person_id: 'p1', month, total_earnings: 1800, employee_contrib: 150, irpef: 200, surcharges: 0, other_deductions: 0, rounding: 0, net_paid: 1450, fourteenth: 100, thirteenth: 0, employer_contrib: null, net_paid_on: '2026-07-17', f24_paid_on: '2026-07-17', payment_status: 'pagato', ...o })
const slips = [slip('2026-06-01'), slip('2026-07-01', { net_paid: 1400 })]
const f24 = [{ id: 'f1', due_date: '2026-07-16', total: 1000, paid_on: '2026-07-17' }, { id: 'f2', due_date: '2026-08-16', total: 500, paid_on: null }]
const lines = [{ id: 'l1', doc_id: 'f1', kind: 'ritenute', amount: 200, period: '2026-06-01' }, { id: 'l2', doc_id: 'f1', kind: 'inps', amount: 800, period: '2026-06-01' },
  { id: 'l3', doc_id: 'f2', kind: 'ritenute', amount: 180, period: '2026-07-01' }, { id: 'l4', doc_id: 'f2', kind: 'inps', amount: 320, period: '2026-07-01' }]
const rows = internalRows(people, slips)
is('solo i dipendenti, in ordine di mese', rows.map(r => r.month), ['2026-06', '2026-07'])
const tm = taxMonths(rows, f24, lines, today)
is('giugno: pagato, quota azienda ricavata 800−150', [tm[0].state, tm[0].employerDerived], ['pagato', 650])
is('luglio: F24 non pagato → da pagare, scadenza dal modello', [tm[1].state, tm[1].due], ['da_pagare', '2026-08-16'])
is('un mese senza F24: scadenza il 16 del mese dopo', taxMonths(internalRows(people, [slip('2026-10-01')]), f24, lines, today).map(m => [m.state, m.due]), [['non_in_f24', '2026-11-16']])
const pt = personTaxes(rows, tm)
is('per persona: versato giugno, da versare luglio', [pt[0].paidIrpef, pt[0].dueIrpef, pt[0].dueEmployee], [200, 200, 150])
const ex = extras(people, rows, '2026')
is('13ª/14ª: maturato = RAL/14 × mesi/12 (stima)', [ex[0].accrued14, ex[0].paid14], [Math.round(14000 / 14 * 8 / 12 * 100) / 100, 200])
is('13ª non erogata → residuo = maturato', ex[0].open13, ex[0].accrued13)
const inv = (id: string, o: Record<string, unknown> = {}) => ({ id, direction: 'ricevuta', sign: 1, number: id, issuedOn: '2026-06-04', counterpartyName: 'Saraiello Gabriele', taxable: 1300, vatAmount: 0, total: 1300, withholding: 0, excludedReason: null, currency: 'EUR', pdfPath: null, sourceFile: 'x.xml', ...o }) as unknown as LabInvoice
const exR = externalRows(people, [inv('a'), inv('b', { counterpartyName: 'Altro Nome' }), inv('c', { excludedReason: 'x' })], [{ invoice_id: 'a' }], new Map([['a', 1300]]))
is('esterni: nome in qualunque ordine, esclusi fuori', exR.map(e => [e.invoiceId, e.status, e.hrRow]), [['a', 'pagata', true]])
const audit = resourceChecks({ people, slips, hrInvoices: [], pdfs: [], originals: [], f24, f24Lines: lines, hrF24: [], allocations: [], txs: [], invoices: [inv('a')], paidByInvoice: new Map(), today })
const st = Object.fromEntries(audit.map(c => [c.id, c.status]))
is('riscontri: cedolino che non quadra', st['cedolini-quadrano'], 'ko')
is('riscontri: originali mancanti', st['cedolini-originali'], 'ko')
is('riscontri: INPS datore n/d è «da vedere», non errore', st['cedolini-datore'], 'warn')
is('riscontri: F24 luglio scaduto e non pagato', audit.find(c => c.id === 'f24-scaduti')?.items.length, 1)
is('riscontri: F24 pagato senza movimento in banca', st['f24-banca'], 'ko')
is('riscontri: fattura del professionista fuori dal riepilogo', st['esterni-hr'], 'ko')
const vat = vatChecks([{ label: '2026-T2', deadline: '2026-08-20', settlement: { to_pay: 9669.33 }, due: 9669.33, estimated: null, documents: { debit: 10428, credit: 714.67, balance: 9713.33 }, paid: 9669.33, residual: 0 },
  { label: '2026-T3', deadline: '2026-11-16', settlement: null, due: 12659.38, estimated: 12659.38, documents: { debit: 18738.5, credit: 6079.12, balance: 12659.38 }, paid: null, residual: null }], today)
is('IVA: scarto modello − fatture = −44', vat[0].items[0].includes('scarto -44'), true)
is('IVA: T3 scaduto senza versamento', vat[1].items.length, 1)
const f = parseArchiveFilter(new URLSearchParams('tipo=dipendenti&m=2026-06-01&ordina=importo&ordine=desc'))
is('filtro: mese, tipo e ordine letti dall’indirizzo', [f.month, f.group, f.sort, f.desc], ['2026-06-01', 'dipendenti', 'importo', true])
const input = { people, slips, hrInvoices: [], pdfs: [], originals: [{ id: 'o1', kind: 'cedolino', person_id: 'p1', period: '2026-06-01', filename: 'g.pdf', has_file: true }, { id: 'o2', kind: 'f24', f24_id: 'f1', filename: 'f.pdf', has_file: true }], f24, f24Lines: lines, invoices: [], paidByInvoice: new Map() }
const docs = sortDocs([...payslipDocs(input, parseArchiveFilter(new URLSearchParams('mesi=tutti'))), ...f24Docs(input, parseArchiveFilter(new URLSearchParams('')))], f)
is('documenti: cedolino con file, luglio senza; F24 con e senza', docs.map(d => [d.group, d.period.slice(0, 7), d.has]).sort(), [['cedolino', '2026-06', true], ['cedolino', '2026-07', false], ['f24', '2026-06', true], ['f24', '2026-07', false]])
is('filtro stato: solo gli F24 pagati', f24Docs(input, parseArchiveFilter(new URLSearchParams('stato=pagato'))).map(d => d.period), ['2026-06'])
console.log(fail ? `${fail} controlli falliti` : 'Tutti i controlli passano'); process.exit(fail ? 1 : 0)
