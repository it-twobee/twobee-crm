import { competenzaDelMese, type CompInvoice } from './lab-competenza'
let n = 0
const ok = (c: boolean, m: string) => { if (!c) { console.error('FAIL', m); process.exit(1) } n++ }
const f = (id: string, direction: 'emessa' | 'ricevuta', taxable: number, issuedOn = '2026-11-05', sign = 1, extra: Partial<CompInvoice> = {}): CompInvoice => ({ id, number: id, issuedOn, direction, taxable, sign, counterparty: direction === 'emessa' ? 'Cliente' : 'Forn', clientId: direction === 'emessa' ? 'c1' : null, excluded: false, ...extra })
const c = competenzaDelMese([f('a', 'emessa', 1000), f('b', 'emessa', 200, '2026-11-20', -1), f('c', 'ricevuta', 300), f('d', 'emessa', 999, '2026-10-30'), f('e', 'ricevuta', 50, '2026-11-02', 1, { excluded: true })], '2026-11-01', () => 'Alfa')
ok(c.revenue === 800 && c.costs === 300 && c.margin === 500, 'ricavi netti di nota, costi, margine; altri mesi ed esclusi fuori')
ok(c.byClient.length === 1 && c.byClient[0].label === 'Alfa' && c.bySupplier[0].amount === 300, 'raggruppa per cliente e fornitore')
ok(competenzaDelMese([], '2026-11-01', () => '').margin === 0 && competenzaDelMese([], '2026-11-01', () => '').revenueCount === 0, 'mese senza fatture: conteggio 0')
console.log(`Tutti i controlli passano (${n})`)
