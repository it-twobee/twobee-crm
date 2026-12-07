import type { Installment, RevenueStream } from './revenue'
import { clientNames, textMatchesClient, invoiceState, accordoConfirmation, certainCandidates, daysLate, dueDateOf, clientTxs, chainSteps, scadenzeMaturate } from '@/lib/client-chain'
let n = 0
const ok = (c: boolean, m: string) => { if (!c) { console.error('FAIL', m); process.exit(1) } n++ }
const names = clientNames({ id: 'c', display_name: 'Seven', company_name: 'Seven', legal_name: 'Seven Holding S.r.l.', bank_aliases: ['SVN HOLDING'] })
ok(names.length === 3, 'diciture uniche')
ok(textMatchesClient('BONIFICO DA SEVEN HOLDING SRL FATT 12', names), 'ragione sociale in banca')
ok(textMatchesClient('SVN HOLDING', names), 'nome in banca')
ok(!textMatchesClient('BONIFICO DA SEVENTY SRL', names), 'nome simile ma diverso: nessuna corrispondenza')
ok(!textMatchesClient('ROSSI MARIO', ['Studio Rossi']), 'nome in due parole: servono entrambe')
const inv = (o: object) => ({ id: 'i', number: '1/26', issuedOn: '2026-11-01', dueDate: null, total: 100, clientId: 'c', direction: 'emessa' as const, sign: 1, ...o })
ok(dueDateOf(inv({})) === '2026-11-15', 'senza scadenza: emissione + 15 giorni')
ok(dueDateOf(inv({ dueDate: '2026-11-30' })) === '2026-11-30', 'la scadenza della fattura vince')
ok(daysLate('2026-11-15', '2026-12-05') === 20, 'giorni di ritardo')
const proof = (state: string, o: object = {}) => ({ state, residual: 100, expected: 100, paidKnown: 0, entries: [], ...o })
ok(invoiceState(inv({}), proof('senza_riscontro'), '2026-12-05').state === 'in_ritardo', 'scaduta e non coperta: in ritardo')
ok(invoiceState(inv({}), proof('senza_riscontro'), '2026-12-05').days === 20, 'ritardo di 20 giorni')
ok(invoiceState(inv({}), proof('senza_riscontro'), '2026-11-10').state === 'in_attesa', 'non ancora scaduta: in attesa')
ok(invoiceState(inv({}), proof('coperta'), '2026-12-05').state === 'pagata', 'coperta: pagata')
ok(invoiceState(inv({}), undefined, '2026-12-05').state === 'verifica', 'senza prova: da verificare, non pagata')
const sts = new Map([['a', invoiceState(inv({ id: 'a' }), proof('coperta'), '2026-12-05')], ['b', invoiceState(inv({ id: 'b' }), proof('senza_riscontro'), '2026-12-05')]])
const line = (id: string, inv: string | null, m = '2026-11-01') => ({ id, stream_id: 's', invoice_id: inv, month: m, amount_net: 100 })
ok(accordoConfirmation([line('1', null)], sts, '2026-12-05').state === 'concordato', 'nessuna fattura: concordato')
ok(accordoConfirmation([line('1', 'a'), line('2', 'b')], sts, '2026-12-05').state === 'fatturato', 'una fattura non incassata: fatturato')
ok(accordoConfirmation([line('1', 'a'), line('2', 'b')], sts, '2026-12-05').maxDays === 20, 'ritardo dell’accordo')
ok(accordoConfirmation([line('1', 'a')], sts, '2026-12-05').state === 'confermato', 'tutto incassato: confermato')
ok(accordoConfirmation([line('1', 'a'), line('2', null)], sts, '2026-12-05').state === 'fatturato', 'riga dovuta senza fattura: non confermato')
ok(accordoConfirmation([line('1', 'a'), line('2', null, '2027-01-01')], sts, '2026-12-05').state === 'confermato', 'le righe future non contano')
const tx = (id: string, amount: number, cp: string) => ({ id, booked_on: '2026-11-20', amount, counterparty: cp, description: '', kind: 'incasso', source: 'banca' })
const open = [{ id: 'f1', open: 100, issuedOn: '2026-11-01' }, { id: 'f2', open: 250, issuedOn: '2026-11-01' }]
ok(certainCandidates(names, [tx('t1', 100, 'SEVEN HOLDING SRL')], new Set(), open).length === 1, 'abbinamento univoco')
ok(certainCandidates(names, [tx('t1', 100, 'SEVEN HOLDING SRL')], new Set(), [...open, { id: 'f3', open: 100, issuedOn: '2026-11-02' }]).length === 0, 'due fatture uguali: nessun automatismo')
ok(certainCandidates(names, [tx('t1', 100, 'SEVEN HOLDING'), tx('t2', 100, 'SEVEN HOLDING')], new Set(), open).length === 0, 'due entrate uguali: nessun automatismo')
ok(certainCandidates(names, [tx('t1', 100, 'ALTRO SRL')], new Set(), open).length === 0, 'nome diverso: nessun automatismo')
ok(clientTxs(names, [tx('t1', 100, 'SEVEN HOLDING'), tx('t2', 50, 'ALTRO')], new Set(['t1']), new Set()).length === 1, 'solo i movimenti del cliente')
const steps = chainSteps({ names: ['x'], hasBankName: true, streams: 1, projects: 2, uncoveredProjects: 1, streamsWithoutProjects: 0, dueLines: 3, dueLinesWithoutInvoice: 1, invoices: 2, invoicesWithoutAgreement: 0, invoicesUnreconciled: 1, late: 1, maxDays: 20 })
ok(steps.length === 6 && steps[2].ok === false && steps[3].ok === false && steps[5].detail.includes('20 giorni'), 'passi della catena')
const acc = { id: 'a', billing: 'one_off', status: 'attivo', amount: 3000, vat_rate: 0.22, start_date: '2026-12-04', end_date: '2026-12-11', kind: 'digital', label: 'Acconto', client_id: 'c', project_id: null, sales_owner_id: null } as unknown as RevenueStream
const rataDic = [{ stream_id: 'a', due_month: '2026-12-01', amount: 3000, invoiced: false, paid: false }] as unknown as Installment[]
ok(scadenzeMaturate([acc], rataDic, [], '2026-12-06').senzaFattura.length === 0 && scadenzeMaturate([acc], rataDic, [], '2026-12-06').inArrivo.length === 1, 'rata del mese in corso non ancora fatturata: in arrivo, non in ritardo')
ok(scadenzeMaturate([acc], rataDic, [], '2027-01-06').senzaFattura.length === 1, 'rata di un mese passato non fatturata: scadenza senza fattura')
ok(scadenzeMaturate([acc], rataDic, [{ issuedOn: '2026-12-05', taxable: 3000 }], '2026-12-06').senzaFattura.length === 0, 'fatturata: coperta')
const gennaio = { ...acc, start_date: '2027-01-04', end_date: null, billing: 'recurring', amount: 1500 } as unknown as RevenueStream
const nulla = scadenzeMaturate([gennaio], [], [], '2026-12-06')
ok(nulla.maturate.length === 0 && nulla.senzaFattura.length === 0, 'accordo che parte dopo oggi: nessuna scadenza maturata')
const canone = { ...acc, billing: 'recurring', start_date: '2026-09-01', end_date: null, amount: 1000, id: 'k' } as unknown as RevenueStream
ok(scadenzeMaturate([canone], [], [{ issuedOn: '2026-09-02', taxable: 1000 }, { issuedOn: '2026-10-02', taxable: 1000 }, { issuedOn: '2026-12-02', taxable: 2000 }], '2026-12-06').senzaFattura.length === 0, 'una fattura con due quote recupera il mese prima')
ok(scadenzeMaturate([canone], [], [{ issuedOn: '2026-10-02', taxable: 1000 }], '2026-12-06').senzaFattura.map(m => m.month).join() === '2026-11-01,2026-12-01', 'settembre è prima del primo documento: non si giudica; novembre e dicembre sono scoperti')
console.log(`Tutti i controlli passano (${n})`)
