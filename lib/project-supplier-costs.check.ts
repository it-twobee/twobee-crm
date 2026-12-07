import { supplierCosts, type ReceivedInvoice } from './project-supplier-costs'
let n = 0
const ok = (c: boolean, m: string) => { if (!c) { console.error('FAIL', m); process.exit(1) } n++ }
const items = [
  { id: 'i1', project_id: 'p1', supplier: 'Affinity S.r.l.', is_active: true },
  { id: 'i2', project_id: 'p2', supplier: 'Gianni Barbone', is_active: true },
  { id: 'i3', project_id: 'p1', supplier: 'Condiviso Srl', is_active: true },
  { id: 'i4', project_id: 'p2', supplier: 'Condiviso Srl', is_active: true },
]
const inv = (id: string, counterparty: string, taxable: number, issuedOn = '2026-12-02', sign = 1): ReceivedInvoice => ({ id, number: id, issuedOn, counterparty, taxable, sign, paidOn: null, excluded: false })
const r = supplierCosts('p1', '2026-12-01', [inv('a', 'AFFINITY SRL', 2673.33), inv('b', 'Gianni Barbone', 750), inv('c', 'Affinity S.r.l.', 100, '2026-11-02'), inv('d', 'Condiviso Srl', 500), inv('e', 'Affinity S.r.l.', 73.33, '2026-12-05', -1)], items)
ok(r.actuals.length === 2 && Math.round(r.actuals.reduce((t, a) => t + a.actual, 0) * 100) === 260000, 'fatture del fornitore del progetto, nota di credito in meno, altri mesi e altri fornitori fuori')
ok(r.unassigned.length === 1 && r.unassigned[0].id === 'd', 'fornitore su due progetti: da attribuire')
console.log(`Tutti i controlli passano (${n})`)
