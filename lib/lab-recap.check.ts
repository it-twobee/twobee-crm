import { recapInterni, recapEsterni, recapTasse } from './lab-recap'
import type { PayRow, TaxMonth, ExternalRow } from './lab-resources-analytics'
let fail = 0
const is = (n: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) { fail++; console.error('✗', n, got, want) } }
const row = (x: Partial<PayRow>): PayRow => ({ personId: 'p', person: 'P', month: '2026-11', gross: null, net: null, irpef: null, employee: null, surcharges: null, thirteenth: null, fourteenth: null, employer: null, inail: null, tfr: null, netPaidOn: null, f24PaidOn: null, status: null, ...x })
const i = recapInterni([row({ gross: 1000, employer: 300 }), row({ gross: 1200, employer: null })])
is('lordo somma', i.find(v => v.chiave === 'lordo')?.importo, 2200)
is('oneri azienda: solo il noto + un mese mancante dichiarato', [i.find(v => v.chiave === 'contributiAzienda')?.importo, i.find(v => v.chiave === 'contributiAzienda')?.mancanti], [300, 1])
is('nessun dato = n/d, non zero', i.find(v => v.chiave === 'netto')?.importo, null)
const e = recapEsterni([{ taxable: 100, vat: 22, withholding: 20, total: 122, paid: 50, open: 52 } as ExternalRow, { taxable: 200, vat: 0, withholding: 0, total: 200, paid: 200, open: 0 } as ExternalRow])
is('esterni', e.map(v => v.importo), [300, 22, 20, 322, 250, 52])
const m = (x: Partial<TaxMonth>): TaxMonth => ({ month: '2026-10', payslips: 1, irpefPayslips: null, employeePayslips: null, irpefF24: null, creditsF24: null, inpsF24: null, inailF24: null, otherF24: null, ivaF24: null, employerDerived: null, docId: null, due: '', f24Total: null, paidOn: null, state: 'da_pagare', ...x })
const t = recapTasse([m({ month: '2026-10', irpefF24: 400, state: 'pagato', f24Total: 900 }), m({ month: '2026-11', irpefF24: 380, state: 'da_pagare', f24Total: 850 })])
const irpef = t.find(v => v.chiave === 'irpef')!
is('irpef: dovuto, versato, da versare', [irpef.dovuto, irpef.versato, irpef.daVersare, irpef.mesiNonPagati], [780, 400, 380, 1])
if (fail) { console.error(`${fail} falliti`); process.exit(1) }
console.log('Tutti i controlli passano.')
