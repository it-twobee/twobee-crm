import { matchInvoicesToLines, suggestLines, type MatchInvoice, type MatchLine } from './invoice-line-match'
let fails = 0, n = 0
const ok = (c: boolean, m: string) => { n++; if (!c) { fails++; console.error('FAIL', m) } }
const inv = (id: string, d: string, t: number, c = 'c1'): MatchInvoice => ({ id, clientId: c, issuedOn: d, taxable: t, number: id })
const ln = (id: string, m: string, a: number, c = 'c1'): MatchLine => ({ id, clientId: c, month: m, amount: a })

let r = matchInvoicesToLines([inv('f1', '2026-05-05', 3000)], [ln('a', '2026-04-01', 1500), ln('b', '2026-05-01', 1500)])
ok(r.pairs.length === 1 && r.pairs[0].lineIds.join() === 'a,b', 'una fattura copre due mesi')

r = matchInvoicesToLines([inv('f1', '2026-05-05', 1200)], [ln('a', '2026-05-01', 1200, 'c2')])
ok(r.pairs.length === 0, 'un altro cliente non si aggancia')

r = matchInvoicesToLines([inv('f1', '2026-06-05', 3600), inv('f2', '2026-06-06', 3600)], [ln('a', '2026-04-01', 1800), ln('b', '2026-05-01', 1800), ln('c', '2026-06-01', 1800), ln('d', '2026-06-01', 1800)])
ok(r.pairs.length === 0 && r.ambiguous.length === 2, 'più soluzioni: non si sceglie da soli')

r = matchInvoicesToLines([inv('f1', '2026-05-05', 1200)], [ln('a', '2026-08-01', 1200)])
ok(r.pairs.length === 0, 'una riga di mesi dopo non è di questa fattura')
r = matchInvoicesToLines([inv('f1', '2026-05-05', 1200)], [ln('a', '2026-06-01', 1200)])
ok(r.pairs.length === 1, 'fattura emessa un mese prima: ok')

r = matchInvoicesToLines([inv('f2', '2026-04-05', 1200), inv('f1', '2026-03-05', 1200)], [ln('a', '2026-04-01', 1200), ln('b', '2026-05-01', 1200)])
ok(r.pairs.length === 2 && r.pairs.find(p => p.invoiceId === 'f2')?.lineIds[0] === 'b', 'punto fisso: una scelta certa ne libera un\'altra')

r = matchInvoicesToLines([inv('f1', '2026-05-05', 999)], [ln('a', '2026-05-01', 1200)])
ok(r.pairs.length === 0 && r.unmatchedInvoices.join() === 'f1', 'importo diverso: resta da fare a mano')
{
  const invs = [inv('f1', '2026-06-05', 1200)], lns = [ln('a', '2026-04-01', 1200), ln('b', '2026-05-01', 1200), ln('c', '2026-06-01', 1200)]
  const sg = suggestLines(invs, lns, [])
  ok(sg.get('f1')?.join() === 'a', 'righe equivalenti: si consuma la più vecchia')
  const two = suggestLines([inv('f1', '2026-05-05', 1200), inv('f2', '2026-06-05', 1200)], lns, [])
  ok(two.get('f1')?.[0] === 'a' && two.get('f2')?.[0] === 'b', 'in ordine di emissione, senza riusare le righe')
}
console.log(fails ? `${fails} falliti` : `Tutti i controlli passano (${n})`)
process.exit(fails ? 1 : 0)
