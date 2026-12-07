import assert from 'node:assert/strict'
import { suggestReconciliations, certainReconciliationPairs, assessLink, linkAliases } from '@/lib/lab-match-suggestions'
import { matchingPlan, type MatchMovement, type MatchDocument } from '@/lib/lab-matching'
const movement = (id = 'm', amount = 300, more = {}): MatchMovement => ({ id, label: 'Tailors Style', description: 'Bonifico Tailors Style', date: '2026-11-10', account: 'Banca', currency: 'EUR', signedAmount: amount, available: Math.abs(amount), why: null, href: '/economics/banca', ...more })
const invoice = (id = 'i', amount = 300, more = {}): MatchDocument => ({ id, label: 'Emessa FPR 68/26 · Tailors Style SRL', counterpartyName: 'Tailors Style SRL', number: 'FPR 68/26', date: '2026-11-01', currency: 'EUR', direction: 1, side: 'emessa', total: amount, paid: null, remaining: amount, why: null, href: '/economics/fatturazione', ...more })
const run = (ms = [movement()], ds = [invoice()], am: string[] = [], ad: string[] = []) => suggestReconciliations(ms, ds, am, ad)
let result = run().suggestions[0]
assert.ok(result.score >= 80 && result.level === 'alta')
assert.ok(result.reasons.some(r => r.includes('Nome')))
assert.ok(result.reasons.some(r => r.includes('Importo')))
assert.equal(result.exact, true)
assert.equal(run([movement('m', 300, { label: 'Sconosciuto', description: 'Bonifico' })]).suggestions[0].level, 'bassa', 'Amount alone is not high confidence')
assert.equal(run([movement('m', -300)]).suggestions.length, 0)
assert.equal(run([movement('m', 300, { currency: 'USD' })]).suggestions.length, 0)
assert.equal(run([movement('m', 300, { available: null })]).suggestions.length, 0)
assert.equal(run([movement('m', 300, { why: 'F24 impegnato' })]).suggestions.length, 0)
assert.equal(run([movement()], [invoice('i', 300, { remaining: 0 })]).suggestions.length, 0)
const typo = run([movement('m', 300, { label: 'Afinity', description: 'Bonifico Afinity' })], [invoice('i', 300, { counterpartyName: 'Affinity SRL' })]).suggestions[0]
assert.ok(typo.reasons.some(r => r.includes('simile')))
assert.notEqual(typo.level, 'alta')
const compact = run([movement('m', 300, { label: 'DILEOFATIMA', description: '' })], [invoice('i', 300, { counterpartyName: 'LEO FATIMA' })]).suggestions[0]
assert.ok(compact.reasons.some(r => r.includes('senza spazi')))
const brand = run([movement('m', 300, { label: 'Meta Ads', description: 'FACEBK *F7CUHCSK64' })], [invoice('i', 300, { counterpartyName: 'Meta Platforms Ireland Limited' })]).suggestions[0]
assert.ok(brand.reasons.some(r => r.includes('Marchio')))
const metaReference = run([movement('m', 300, { label: 'Meta Ads', description: 'ADDEBITO FACEBK *F7CUHCSK64' })], [invoice('i', 300, { counterpartyName: 'Meta Platforms Ireland Limited', number: 'FACEBK F7CUHCSK64' })]).suggestions[0]
assert.ok(metaReference.reasons.some(r => r.includes('Numero fattura')))
const metaBatch = run([movement('m', -13, { label: 'Meta Ads', description: 'FACEBK', date: '2026-11-03' })],
  Array.from({ length: 13 }, (_, n) => invoice(String(n), 1, { counterpartyName: 'Meta Platforms Ireland Limited', direction: -1, side: 'ricevuta' }))).suggestions
assert.ok(metaBatch.some(p => p.exact && p.invoices.length === 13), 'Meta batches can cover more than twelve invoice rows')
const reference = run([movement('m', 300, { label: 'Altro', description: 'Saldo fatture FPR68/26' })]).suggestions[0]
assert.ok(reference.reasons.some(r => r.includes('Numero fattura')))
const numeric = run([movement('m', 300, { label: 'Altro', description: 'Saldo fattura n. 100' })], [invoice('i', 300, { number: '100' })]).suggestions[0]
assert.ok(numeric.reasons.some(r => r.includes('Numero fattura')))
const dateCollision = run([movement('m', 300, { label: 'Altro', description: 'Bonifico data 17/11/2026' })], [invoice('i', 300, { number: '11/2026' })]).suggestions[0]
assert.ok(!dateCollision.reasons.some(r => r.includes('Numero fattura')))
const year = run([movement('m', 300, { label: 'Altro', description: 'Bonifico anno 2026' })], [invoice('i', 300, { number: '2026' })]).suggestions[0]
assert.ok(!year.reasons.some(r => r.includes('Numero fattura')))
const partial = run([movement('m', 100)]).suggestions[0]
assert.equal(partial.total, 100)
assert.ok(!partial.exact && partial.warnings.some(w => w.includes('residuo')))
const rankedPartial = run([movement('m', 100)], [invoice('known', 1000), invoice('unknown', 100, { counterpartyName: 'Altra Impresa' })]).suggestions
assert.equal(rankedPartial[0].invoices[0], 'known', 'Identity supports partial payments ahead of unrelated equal amounts')
const group = run([movement()], [invoice('a', 100), invoice('b', 200)]).suggestions.find(p => p.invoices.length === 2)!
assert.ok(group && group.exact && group.total === 300)
const installments = run([movement('a', 100), movement('b', 200)], [invoice()]).suggestions.find(p => p.movements.length === 2)!
assert.ok(installments && installments.total === 300)
const triple = run([movement()], [invoice('a', 50), invoice('b', 100), invoice('c', 150)]).suggestions.find(p => p.invoices.length === 3)!
assert.ok(triple && triple.total === 300)
const ambiguous = run([movement()], [invoice('a'), invoice('b')]).suggestions
assert.ok(ambiguous.every(p => p.level !== 'alta' && p.warnings.some(w => w.includes('plausibili'))))
const outside = run([movement('a'), movement('b')], [invoice()], ['a']).suggestions[0]
assert.ok(outside.level !== 'alta' && outside.warnings.some(w => w.includes('fuori')))
const futureInvoice = run([movement('m', 300, { date: '2026-01-01' })]).suggestions[0]
assert.ok(futureInvoice.score <= 40 && futureInvoice.warnings.some(w => w.includes('prima')))
assert.equal(run([movement()], [invoice()], ['missing']).suggestions.length, 0)
const ms = [movement('a', 100), movement('b', 200)], ds = [invoice()]
for (const p of run(ms, ds).suggestions) assert.equal(matchingPlan(ms, ds, p.movements, p.invoices).issues.length, 0)
const saved = JSON.stringify({ ms, ds }); run(ms, ds); assert.equal(JSON.stringify({ ms, ds }), saved)
assert.deepEqual(run(ms, ds), run([...ms].reverse(), [...ds].reverse()), 'Ordering is reproducible')
const many = Array.from({ length: 420 }, (_, n) => movement(String(n), 300))
const bounded = run(many, [invoice()], ['419'])
assert.ok(bounded.limited && bounded.suggestions.some(p => p.movements.includes('419')), 'Selected sources stay in the bounded search')
const crowded = run([...Array.from({ length: 199 }, (_, n) => movement(String(n), 100)), movement('zz-strong', 1000)], Array.from({ length: 5 }, (_, n) => invoice(String(n), 1000)))
assert.ok(crowded.limited && crowded.suggestions[0].movements.includes('zz-strong'), 'Strong evidence is kept ahead of weaker candidates under search limits')
const historicalMovements = [movement('new', 300, { label: 'ACME Ced', description: '' }), movement('old1', 300, { label: 'ACME Ced', available: 0, why: 'Collegato' }), movement('old2', 300, { label: 'ACME Ced', available: 0, why: 'Collegato' })]
const historicalInvoices = [invoice('new', 300, { counterpartyName: 'Officina Mizar' }), invoice('old1', 300, { counterpartyName: 'Officina Mizar', remaining: 0, why: 'Coperta' }), invoice('old2', 300, { counterpartyName: 'Officina Mizar', remaining: 0, why: 'Coperta' })]
const history = [{ status: 'active', verified_at: '2026-11-15', items: [{ tx_id: 'old1', invoice_id: 'old1' }] }, { status: 'active', verified_at: '2026-11-15', items: [{ tx_id: 'old2', invoice_id: 'old2' }] }]
const learned = suggestReconciliations(historicalMovements, historicalInvoices, [], [], history).suggestions[0]
assert.ok(learned.reasons.some(r => r.includes('2 fatture verificate')))
assert.ok(learned.score > suggestReconciliations(historicalMovements, historicalInvoices).suggestions[0].score)
for (const h of [[history[0]], [history[0], { ...history[1], status: 'cancelled' }], [history[0], { ...history[1], verified_at: null }], [history[0], { ...history[1], items: [{ tx_id: 'old2', invoice_id: 'old1' }] }]]) assert.ok(!suggestReconciliations(historicalMovements, historicalInvoices, [], [], h).suggestions[0].reasons.some(r => r.includes('fatture verificate')))
const certain = (ms = [movement()], ds = [invoice('i', 300, { paid: 0 })]) => certainReconciliationPairs(ms, ds)
assert.equal(certain().length, 1)
assert.equal(certain([movement()], [invoice('i', 300, { paid: null })]).length, 1, 'No recorded bank share can have null paid; full comparable residual still required')
assert.equal(certain([movement()], [invoice('i', 300, { paid: 0, autoBlock: 'Originale assente' })]).length, 0)
assert.equal(certain([movement('a'), movement('b')]).length, 0, 'Competing bank facts are never automatic')
assert.equal(certain([movement()], [invoice('a', 300, { paid: 0 }), invoice('b', 300, { paid: 0 })]).length, 0, 'Competing documents are never automatic')
assert.equal(certain([movement('a', 300, { label: 'Sconosciuto', description: '' })]).length, 0)
assert.equal(certain([movement('a', 300, { label: 'Annalisa Smiraglia', description: 'Bonifico Annalisa Smiraglia' })], [invoice('i', 300, { counterpartyName: 'Gabriele Saraiello', paid: 0 })]).length, 0)
assert.equal(certain([movement('a', 300, { date: '2026-10-30' })]).length, 0, 'Anticipi need manual verification')
assert.equal(certain([movement('a', 300, { date: '2026-12-01' })]).length, 0)
assert.equal(certain([movement('a', 300, { available: 200 })], [invoice('i', 200, { paid: 0 })]).length, 0, 'Already split movements remain manual')
assert.equal(certain([movement()], [invoice('i', 400, { paid: 100, remaining: 300 })]).length, 0)
assert.equal(certain([movement('m', 300, { label: 'ChatGPT', description: 'OPENAI CHATGPT' })], [invoice('i', 300, { counterpartyName: 'OpenAI Ireland Limited', paid: 0 })]).length, 1)
assert.ok(run([movement('wide', 180)], [invoice('w1', 30), invoice('w2', 40), invoice('w3', 50), invoice('w4', 60)]).suggestions.some(p => p.invoices.length === 4 && p.exact), 'An exact cumulative payment can suggest more than three invoices')
// §539 — riesame di un collegamento già fatto: gli indizi valgono anche quando la fonte è già «impegnata»
const none = linkAliases([], [], [])
const solid = assessLink(movement('m', 300, { available: 0 }), invoice('i', 300, { remaining: 0 }), 300, none)
assert.ok(solid.score >= 80 && solid.level === 'alta', 'nome, importo e data coerenti: alta anche con residui a zero')
const stranger = assessLink(movement('m', 300, { label: 'Sconosciuto', description: 'Bonifico', available: 0 }), invoice('i', 300, { remaining: 0 }), 300, none)
assert.equal(stranger.level, 'bassa', 'solo l’importo non basta')
assert.ok(assessLink(movement('m', -300, { available: 0 }), invoice('i', 300, { remaining: 0 }), 300, none).score <= 20, 'verso opposto: collegamento da togliere')
assert.ok(assessLink(movement('m', 300, { currency: 'USD', available: 0 }), invoice('i', 300, { remaining: 0 }), 300, none).warnings.some(w => w.includes('Valuta')))
assert.ok(assessLink(movement('m', 300, { available: 0 }), invoice('i', 600, { remaining: 0 }), 300, none).reasons.some(r => r.includes('parziale')) || assessLink(movement('m', 300, { available: 0 }), invoice('i', 600, { remaining: 0 }), 300, none).score < solid.score, 'una quota parziale pesa meno di un importo esatto')
// §548 — una distinta di bonifici paga più persone insieme: la somma esatta la tradisce
const distinta = movement('dist', -2854, { label: 'Beneficiari Vari Distinta', description: 'vostra disposizione favore beneficiari vari distinta', date: '2026-08-20' })
const ric = (id: string, who: string, amount: number, date: string) => invoice(id, amount, { label: `Ricevuta ${id} · ${who}`, counterpartyName: who, number: id, date, direction: -1, side: 'ricevuta' })
const persone = [ric('5/2026', 'Gabriele Saraiello', 1300, '2026-08-05'), ric('FPR 9/26', 'Annalisa Smiraglia', 1554, '2026-08-15'), ric('x1', 'Altro Fornitore', 700, '2026-08-10'), ric('old', 'Vecchio', 1300, '2026-03-01')]
const dist = suggestReconciliations([distinta], persone).suggestions.find(p => p.movements[0] === 'dist')
assert.ok(dist, 'la somma 1.300 + 1.554 = 2.854 viene proposta')
assert.deepEqual([...dist.invoices].sort(), ['5/2026', 'FPR 9/26'])
assert.equal(dist.exact, true)
assert.ok(dist.level !== 'alta', 'una distinta resta «da confrontare»: i beneficiari non sono nel movimento')
assert.equal(suggestReconciliations([movement('n', -2854, { label: 'Tailors Style', date: '2026-08-20' })], persone).suggestions.find(p => p.invoices.length === 2), undefined, 'senza «distinta» nel nome non si cercano somme di persone')
// Asana: addebito diretto SDD e fattura «Asana, Inc.» di pochi giorni prima, stesso importo
const asanaPay = suggestReconciliations([movement('as', -304.9, { label: 'Asana', description: 'addebito diretto sdd - sdd core: iylmahpdza6a5qas asana', date: '2026-05-19' })],
  [invoice('INVEU10824805', 304.9, { label: 'Ricevuta INVEU10824805 · Asana, Inc.', counterpartyName: 'Asana, Inc.', number: 'INVEU10824805', date: '2026-05-15', direction: -1, side: 'ricevuta' })]).suggestions[0]
assert.ok(asanaPay && asanaPay.level === 'alta', 'marchio, importo e data coincidono: alta compatibilità')
// §551 — tre addebiti uguali per tre fatture uguali: in ordine di data ogni pagamento segue la sua fattura
const canone = (id: string, date: string) => movement(id, -177.88, { label: 'Google Workspace', description: 'Google Workspace twobee', date })
const fattCanone = (id: string, date: string) => invoice(id, 177.88, { label: `Ricevuta ${id} · Google Cloud Italy S.r.l.`, counterpartyName: 'Google Cloud Italy S.r.l.', number: id, date, direction: -1, side: 'ricevuta' })
const trio = suggestReconciliations([canone('m1', '2026-09-02'), canone('m2', '2026-10-02'), canone('m3', '2026-11-01')], [fattCanone('f1', '2026-08-31'), fattCanone('f2', '2026-09-30'), fattCanone('f3', '2026-10-31')], [], [], [], 100).suggestions
const ordered = ['m1|f1', 'm2|f2', 'm3|f3'].map(k => trio.find(p => `${p.movements[0]}|${p.invoices[0]}` === k))
assert.ok(ordered.every(p => p && p.score >= 84 && !p.warnings.some(w => w.startsWith('Esistono altri'))), 'l\'abbinamento in ordine di data è uno solo')
assert.ok((trio.find(p => p.movements[0] === 'm1' && p.invoices[0] === 'f3')?.score ?? 0) <= 45, 'gli incroci restano deboli')
// il tetto delle proposte è un parametro: oltre il tetto non si perde niente se si alza
assert.ok(suggestReconciliations([canone('m1', '2026-09-02'), canone('m2', '2026-10-02'), canone('m3', '2026-11-01')], [fattCanone('f1', '2026-08-31'), fattCanone('f2', '2026-09-30'), fattCanone('f3', '2026-10-31')], [], [], [], 2).suggestions.length <= 2)
// §553 — Affinity: 2.100 € pagati su una fattura da 2.562 € (imponibile 2.100 + IVA 462): pagata senza IVA
const senzaIva = suggestReconciliations([movement('af', -2100, { label: 'Affinity', description: 'vostra disposizione favore affinity', date: '2026-07-23' })],
  [invoice('FPR 9/26', 2562, { label: 'Ricevuta FPR 9/26 · Affinity Srl', counterpartyName: 'Affinity Srl', number: 'FPR 9/26', date: '2026-07-21', direction: -1, side: 'ricevuta', taxable: 2100 })]).suggestions[0]
assert.ok(senzaIva && senzaIva.score >= 70, 'pari all\'imponibile: proposta credibile')
assert.ok(senzaIva.reasons.some(r => r.includes('senza IVA')))
assert.ok(senzaIva.warnings.some(w => w.includes('462,00')), 'dice quanta IVA resta da saldare')
// poi il bonifico successivo da 3.451 € salda l\'altra fattura (2.989) e l\'IVA rimasta (462): la somma dei residui coincide
const dopo = suggestReconciliations([movement('af2', -3451, { label: 'Affinity', date: '2026-11-07' })],
  [invoice('FPR 13/26', 2989, { label: 'Ricevuta FPR 13/26 · Affinity Srl', counterpartyName: 'Affinity Srl', number: 'FPR 13/26', date: '2026-09-01', direction: -1, side: 'ricevuta' }),
   invoice('FPR 9/26', 462, { label: 'Ricevuta FPR 9/26 · Affinity Srl', counterpartyName: 'Affinity Srl', number: 'FPR 9/26', date: '2026-07-21', direction: -1, side: 'ricevuta', remaining: 462 })]).suggestions
assert.ok(dopo.some(p => p.invoices.length === 2 && p.exact), '2.989 + 462 = 3.451')
// §553 — la distinta del 19 giugno: ricevuta Nastro (netto 1.600) + busta paga di Michele (1.500) + ricevuta Gabriele (1.300) = 4.400
const dJune = movement('dj', -4400, { label: 'Beneficiari Vari Distinta', description: 'favore beneficiari vari distinta', date: '2026-06-19' })
const dDocs = [ric('01', 'Nastro Sabrina', 1600, '2026-05-30'), ric('3/2026', 'Gabriele Saraiello', 1300, '2026-06-04'), ric('x9', 'Altro Studio', 700, '2026-06-01')]
const mix = suggestReconciliations([dJune], dDocs, [], [], [], 100, [{ id: 'p1', label: 'Michele · busta 2026-06', date: '2026-06-01', net: 1500 }, { id: 'p2', label: 'Sabrina · busta 2026-06', date: '2026-06-01', net: 1568 }]).suggestions.find(p => p.movements[0] === 'dj')
assert.ok(mix, 'ricevute e busta paga sommano 4.400')
assert.deepEqual([...mix.invoices].sort(), ['01', '3/2026'])
assert.equal(mix.exact, false, 'il resto (1.500 €) è una busta paga e resta sul movimento')
assert.ok(mix.reasons.some(r => r.includes('Michele')))
console.log('Tutti i controlli passano')
