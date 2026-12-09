import { f24Vista } from './lab-f24-vista'
import type { ResourceTx } from './lab-resources'
let fail = 0
const is = (n: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) { fail++; console.error('✗', n, got, want) } }
const head = (x: Record<string, unknown> = {}) => ({ id: 'f1', due_date: '2026-12-16', total: 877.91, paid_on: null, paid_via: 'banca', ...x })
const lines = [
  { id: 'l1', doc_id: 'f1', codice: '1001', label: 'Ritenute', kind: 'ritenute', amount: 400, period: '2026-11-01' },
  { id: 'l2', doc_id: 'f1', codice: 'DM10', label: 'INPS', kind: 'inps', amount: 477.91, period: '2026-11-01' },
]
const tx: ResourceTx = { id: 't1', accountId: 'a', currency: 'EUR', date: '2026-12-16', amount: -877.91, source: 'banca', kind: 'uscita', payslipId: null, hrInvoiceId: null, invoiceId: null }
const alloc = [{ id: 'a1', tx_id: 't1', f24_id: 'f1', amount: 877.91, evidence: 'certificata', superseded: false }]

const da = f24Vista(head(), lines, [], [], '2026-12-09')
is('da pagare, entro il 16', [da.stato, da.giorni], ['da_pagare', 7])
is('cosa copre, per mensilità', [da.copre.map(c => c.titolo), da.mensilita], [['Ritenute IRPEF', 'Contributi INPS'], ['2026-11']])
is('si può confermare con i crediti', da.puoiConfermareCrediti, true)
is('scaduto', f24Vista(head({ due_date: '2026-11-16' }), lines, [], [], '2026-12-09').stato, 'scaduto')
const b = f24Vista(head({ paid_on: '2026-12-16' }), lines, alloc, [tx], '2026-12-20')
is('pagato dalla banca', [b.stato, b.pagatoVia, b.puoiConfermareCrediti], ['pagato_banca', 'banca', false])
is('data senza prova', f24Vista(head({ paid_on: '2026-12-16' }), lines, [], [], '2026-12-20').stato, 'data_senza_prova')
const c = f24Vista(head({ paid_on: '2026-12-10', paid_via: 'crediti' }), lines, [], [], '2026-12-20')
is('pagato con crediti', [c.stato, c.pagatoVia, c.puoiConfermareCrediti], ['pagato_crediti', 'crediti', false])
is('totale che non torna: da controllare', f24Vista(head({ total: 999 }), lines, [], [], '2026-12-09').stato, 'da_controllare')
const cr = [...lines, { id: 'l3', doc_id: 'f1', codice: 'CR', label: 'Credito', kind: 'credito', amount: 100, period: null }]
const withCredit = f24Vista(head({ total: 777.91 }), cr, [], [], '2026-12-09')
is('un credito si sottrae e non è una mensilità', [withCredit.stato, withCredit.copre.at(-1)?.segno, withCredit.mensilita], ['da_pagare', -1, ['2026-11']])
if (fail) { console.error(`${fail} falliti`); process.exit(1) }
console.log('Tutti i controlli passano.')
