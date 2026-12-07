/* §531 — la ripartizione degli accordi sui progetti. Esegui: npx tsx lib/ripartizione.check.ts */
import { accordiDelProgetto, accordiIncoerenti, ripartoAccordo, type Coverage, type RevenueStream, type Shares } from './revenue'

let fail = 0
const is = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(`${ok ? 'OK ' : 'NO '} ${label.padEnd(60)} ${JSON.stringify(got)}${ok ? '' : `  atteso ${JSON.stringify(want)}`}`)
}
const acc = (id: string, amount: number, project_id: string | null = null, status = 'attivo'): RevenueStream =>
  ({ id, amount, project_id, status, billing: 'one_off', label: id } as unknown as RevenueStream)
const cop: Coverage = new Map([['s1', ['p1', 'p2', 'p3']], ['s2', ['p1', 'p2']], ['s3', ['p1', 'p2']], ['solo', ['p1']]])
const quote: Shares = new Map([
  ['s2', new Map([['p1', 0.6], ['p2', 0.4]])],
  ['s3', new Map([['p1', 0.6], ['p2', 0.6]])],
])
is('senza quote scritte: parti uguali', ripartoAccordo(acc('s1', 3600), cop, quote).quote, { p1: 1 / 3, p2: 1 / 3, p3: 1 / 3 })
is('con quote che fanno 100%: quelle', ripartoAccordo(acc('s2', 1000), cop, quote), { stato: 'definite', quote: { p1: 0.6, p2: 0.4 } })
is('quote che non fanno 100%: incoerenti, e non si riscalano', ripartoAccordo(acc('s3', 1000), cop, quote), { stato: 'incoerenti', quote: {} })
is('un progetto solo: tutto lì', ripartoAccordo(acc('solo', 500, 'p1'), cop, quote).quote, { p1: 1 })
is('un accordo senza copertura sta sul suo progetto', ripartoAccordo(acc('x', 500, 'p9')).quote, { p9: 1 })
const tutti = [acc('s1', 3600), acc('s2', 1000), acc('s3', 800), acc('solo', 500, 'p1')]
is('il progetto vede la sua quota, non l\'intero valore', accordiDelProgetto(tutti, 'p1', cop, quote).map(s => [s.id, s.amount]), [['s1', 1200], ['s2', 600], ['solo', 500]])
is('la somma sui progetti non supera il valore: 3600 su tre = 3600', [1, 2, 3].map(n => accordiDelProgetto([acc('s1', 3600)], `p${n}`, cop, quote)[0]?.amount).reduce((a, b) => (a ?? 0) + (b ?? 0), 0), 3600)
is('un accordo incoerente non pesa su nessuno', accordiDelProgetto([acc('s3', 800)], 'p1', cop, quote), [])
is('e si segnala', accordiIncoerenti(tutti, cop, quote).map(s => s.id), ['s3'])
is('una bozza incoerente non si segnala', accordiIncoerenti([acc('s3', 800, null, 'bozza')], cop, quote), [])
console.log(fail ? `\n${fail} controlli falliti` : '\nTutti i controlli passano')
if (fail) process.exit(1)
