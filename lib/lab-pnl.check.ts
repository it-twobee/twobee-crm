import { partnerCap, inflowArea } from '@/lib/lab-pnl'
let n = 0
const ok = (cond: boolean, msg: string) => { if (!cond) { console.error('FAIL', msg); process.exit(1) } n++ }
const ppl = [{ name: 'A', theoretical: 1000 }, { name: 'B', theoretical: 1000 }, { name: 'C', theoretical: 1000 }]
let k = partnerCap({ people: ppl, net: 10000, expectedNet: 2000, alreadyPaid: 0 })
ok(k.status === 'pieno' && k.proposed === 3000 && k.withheld === 0, 'netto capiente: compenso pieno')
k = partnerCap({ people: ppl, net: 2000, expectedNet: 500, alreadyPaid: 0 })
ok(k.status === 'ridotto' && k.proposed === 2000 && k.withheld === 1000 && k.rows.every(r => r.proposed === 666.67 || r.proposed === 666.66), 'netto insufficiente: riduzione pro quota')
ok(Math.round(k.rows.reduce((s, r) => s + r.proposed * 100, 0)) === 200000, 'le quote sommano al totale proposto')
k = partnerCap({ people: ppl, net: 2000, expectedNet: -800, alreadyPaid: 0 })
ok(k.reserve === 800 && k.proposed === 1200 && k.netAfter === 800, 'previsione negativa: la riserva resta in cassa')
k = partnerCap({ people: ppl, net: -300, expectedNet: 100, alreadyPaid: 0 })
ok(k.status === 'zero' && k.proposed === 0 && k.rows.every(r => r.proposed === 0), 'netto negativo: nessun compenso, mai negativo')
k = partnerCap({ people: ppl, net: 2000, expectedNet: 0, alreadyPaid: 1500 })
ok(k.proposed === 500 && k.netAfter === 0, 'i bonifici già fatti riducono il disponibile')
k = partnerCap({ people: ppl, net: 5000, expectedNet: null, alreadyPaid: 0 })
ok(k.reasons.length === 1 && k.proposed === 3000, 'media assente dichiarata, riserva zero')
for (const s of [-500, 0, 700, 3100, 9000]) for (const e of [-2000, 0, 3000]) { const x = partnerCap({ people: ppl, net: s, expectedNet: e, alreadyPaid: 0 }); ok(x.proposed >= 0 && x.netAfter >= Math.min(0, s) && (s <= 0 || x.netAfter >= 0), `invariante netto ${s} previsione ${e}`) }
const input = { revenue: [{ id: 'r1', kind: 'growth', invoice_id: 'f1' }, { id: 'r2', kind: 'digital', invoice_id: null }], allocations: [{ tx_id: 't1', revenue_line_id: 'r2', superseded: false }], legacy: [] } as never
const tx = (o: object) => ({ id: 't0', amount: 100, revenue_line_id: null, invoice_id: null, ...o }) as never
ok(inflowArea(tx({ id: 't1' }), input) === 'digital', 'area dalla quota certa')
ok(inflowArea(tx({ invoice_id: 'f1' }), input) === 'growth', 'area dalla fattura')
const viaRecon = { ...(input as object), reconciled: [{ tx_id: 'tr', invoice_id: 'f1', amount: 100 }] } as never
ok(inflowArea(tx({ id: 'tr' }), viaRecon) === 'growth', 'area dalla fattura raccordata al movimento')
ok(inflowArea(tx({}), input) === 'da_attribuire', 'senza collegamento: da attribuire, mai indovinata')
console.log(`Tutti i controlli passano (${n})`)
