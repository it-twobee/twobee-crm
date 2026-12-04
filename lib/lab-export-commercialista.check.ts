import { buildCommercialistaExport, exportNotes, invoiceState, resolveExportPeriod, sdiChannel, type ExportSource } from './lab-export-commercialista'
import { xlsxBytes } from './xlsx-min'

let fail = 0
function is(label: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(`${ok ? 'OK ' : 'NO '} ${label.padEnd(64)} ${JSON.stringify(got)}${ok ? '' : `  atteso ${JSON.stringify(want)}`}`)
}

const inv = (id: string, over: Record<string, unknown> = {}) => ({ id, direction: 'ricevuta', doc_type: 'TD01', number: id, issued_on: '2026-06-04', counterparty_name: 'Fornitore', taxable: 1000, vat_amount: 0, withholding: 0, total: 1000, sign: 1, paid_on: null, source_file: 'x.xml', sdi_progressive: 'P1', sdi_recipient: 'KRRH6B9', excluded_reason: null, rectifies_id: null, ...over })
const src: ExportSource = {
  accounts: [{ id: 'a', label: 'Conto Two Bee' }],
  transactions: [
    { id: 't1', account_id: 'a', booked_on: '2026-06-19', amount: -4400, source: 'banca', kind: 'stipendio', description: 'distinta', counterparty: 'Beneficiari Vari', note: null, no_match_needed: false, hidden_reason: null },
    { id: 't2', account_id: 'a', booked_on: '2026-06-20', amount: -1.5, source: 'banca', kind: 'commissione', description: 'comm', counterparty: '', note: null, no_match_needed: true, hidden_reason: null },
    { id: 't3', account_id: 'a', booked_on: '2026-06-21', amount: -100, source: 'banca', kind: 'pagamento', description: 'x', counterparty: 'Chi', note: null, no_match_needed: false, hidden_reason: null },
    { id: 't4', account_id: 'a', booked_on: '2026-06-22', amount: -1545, source: 'banca', kind: 'pagamento', description: 'istantaneo', counterparty: '', note: null, no_match_needed: true, hidden_reason: 'Stornato' },
    { id: 't5', account_id: 'a', booked_on: '2026-06-23', amount: -50, source: 'manuale', kind: 'pagamento', description: 'dichiarato', counterparty: '', note: null, no_match_needed: false, hidden_reason: null },
  ],
  invoices: [
    inv('A', { number: '3/2026', total: 1300 }),
    inv('B', { number: '01', doc_type: 'RICEVUTA_OCCASIONALE', source_file: 'r.pdf', total: 2000, withholding: 400, sdi_progressive: null }),
    inv('C', { number: 'FPR 31/26', direction: 'emessa', total: 2196 }),
    inv('D', { number: 'FPR 45/26', direction: 'emessa', doc_type: 'TD04', sign: -1, total: 2196, rectifies_id: 'C' }),
    inv('E', { number: 'PF-1', counterparty_name: 'OpenAI Ireland Limited', source_file: 'Invoice.pdf', sdi_progressive: null, total: 18.85 }),
    inv('F', { number: 'ZERO', total: 0 }),
    inv('G', { number: 'FPR 72/26', direction: 'emessa', excluded_reason: 'Da stornare' }),
    inv('H', { number: '12/2026', paid_on: '2026-07-10' }),
    inv('I', { number: '99', total: 300 }),
    inv('J', { number: 'OVH', total: 45 }),
  ],
  heads: [{ id: 'h1', status: 'active' }, { id: 'h2', status: 'cancelled' }],
  items: [
    { reconciliation_id: 'h1', tx_id: 't1', invoice_id: 'A', amount: 1300 }, { reconciliation_id: 'h1', tx_id: 't1', invoice_id: 'B', amount: 1600 },
    { reconciliation_id: 'h2', tx_id: 't3', invoice_id: 'I', amount: 100 }, // testata annullata: non conta
  ],
  marks: [{ invoice_id: 'J', source: 'Anticipo di Marco', note: 'assorbita' }],
  payslipLinks: [], payslips: [], allocations: [], f24Docs: [],
}
const { sheets, counts } = buildCommercialistaExport(src)
const [moves, invoices, exceptions] = sheets
const rowsOf = (t: number) => moves.rows.filter(r => r[2] === t)

is('tre fogli', sheets.map(s => s.name), ['Movimenti → documenti', 'Fatture → pagamenti', 'Eccezioni'])
is('solo i movimenti di banca (non i dichiarati)', new Set(moves.rows.map(r => r[2])).has(-50), false)
is('la distinta ha una riga per documento + il non attribuito', moves.rows.filter(r => r[2] === -4400).map(r => [r[6], r[11]]), [['Fattura', 1300], ['Fattura', 1600], ['Quota non attribuita', 1500]])
is('commissione: spiegata, non «da raccordare»', rowsOf(-1.5)[0][12], 'Commissione bancaria: non ha un documento')
is('testata annullata: il movimento torna da raccordare', rowsOf(-100)[0][12], 'DA RACCORDARE')
is('movimento nascosto: dice il motivo', rowsOf(-1545)[0][12], 'Stornato')
const st = (n: string) => invoices.rows.find(r => r[2] === n)![9]
is('stati', ['3/2026', 'FPR 31/26', 'FPR 45/26', 'ZERO', 'FPR 72/26', '12/2026', '99', 'OVH'].map(st),
  ['Raccordata a banca', 'Annullata da nota di credito', 'Nota di credito', 'Importo zero', 'Esclusa dai conti', 'Pagata (compenso socio / allocazione)', 'Da pagare', 'Pagata fuori banca'])
is('emessa non pagata = da incassare', invoiceState(inv('Z', { direction: 'emessa' }), { paid: false, mark: undefined, cancelledBy: [] }).state, 'Da incassare')
is('nota di credito col segno nel totale', invoices.rows.find(r => r[2] === 'FPR 45/26')![8], -2196)
is('canali SdI', [sdiChannel(inv('x')), sdiChannel(inv('y', { source_file: 'a.pdf', counterparty_name: 'Meta Platforms Ireland Limited' })), sdiChannel(inv('w', { doc_type: 'RICEVUTA_OCCASIONALE', source_file: 'r.pdf' })), sdiChannel(inv('z', { source_file: 'p.pdf', counterparty_name: 'Gialeda' }))],
  ['SdI', 'Estera: nessun SdI (reverse charge)', 'Documento non SdI (ricevuta occasionale)', 'Da verificare (proforma o documento fuori SdI)'])
is('il nome file SdI solo dove c’è l’XML', [invoices.rows.find(r => r[2] === '3/2026')![13], invoices.rows.find(r => r[2] === 'PF-1')![13]], ['x.xml', ''])
is('conteggio dei canali', counts['SdI'], 8)
is('eccezioni: fuori banca, esclusa, annullata, nascosto, senza riscontro', exceptions.rows.map(r => r[0]), ['Annullata da nota di credito', 'Esclusa dai conti', 'Pagata fuori banca', 'Movimento senza riscontro necessario', 'Movimento nascosto'])

/* il periodo */
const R = (o: Parameters<typeof resolveExportPeriod>[0]) => resolveExportPeriod(o, '2026-12-04')
const range = (o: Parameters<typeof resolveExportPeriod>[0]) => { const p = R(o); return typeof p === 'object' && p ? [p.from, p.to, p.slug] : p }
is('trimestri', [1, 2, 3, 4].map(n => range({ periodo: `t${n}`, anno: '2026' })),
  [['2026-01-01', '2026-03-31', '2026-T1'], ['2026-04-01', '2026-06-30', '2026-T2'], ['2026-07-01', '2026-09-30', '2026-T3'], ['2026-10-01', '2026-12-31', '2026-T4']])
is('anno intero', range({ periodo: 'anno', anno: '2025' }), ['2025-01-01', '2025-12-31', '2025'])
is('date personalizzate', range({ periodo: 'personalizzato', da: '2026-05-10', al: '2026-06-20' }), ['2026-05-10', '2026-06-20', '2026-05-10_2026-06-20'])
is('senza periodo o «tutto»: tutto l’archivio', [R({}), R({ periodo: 'tutto' })], [null, null])
is('periodi sbagliati', [R({ periodo: 'anno', anno: '2019' }), R({ periodo: 'anno', anno: '2027' }), R({ periodo: 't9', anno: '2026' }), R({ periodo: 'anno', anno: 'x' })], ['Anno non valido.', 'Anno non valido.', 'Periodo non valido.', 'Anno non valido.'])
is('date sbagliate', [R({ periodo: 'personalizzato', da: '2026-06-20', al: '2026-06-10' }), R({ periodo: 'personalizzato', da: '2026-02-30', al: '2026-06-10' }), R({ periodo: 'personalizzato', da: '2026-01-01', al: '2026-12-05' }), R({ periodo: 'personalizzato', da: '2020-01-01', al: '2026-12-01' }), R({ periodo: 'personalizzato' })],
  ['La data di inizio è dopo quella di fine.', 'Indica la data di inizio e di fine.', 'La data di fine è nel futuro.', 'Il periodo non può superare cinque anni.', 'Indica la data di inizio e di fine.'])
const giorno = buildCommercialistaExport(src, { from: '2026-06-19', to: '2026-06-19', label: 'x', slug: 'x' })
is('nel periodo: solo i movimenti di quel giorno', Array.from(new Set(giorno.sheets[0].rows.map(r => r[0]))), ['2026-06-19'])
is('nel periodo: fatture emesse o pagate in quel giorno', giorno.sheets[1].rows.map(r => r[2]).sort(), ['01', '3/2026'])
is('una data senza nulla: fogli vuoti ma con le intestazioni', buildCommercialistaExport(src, { from: '2030-01-01', to: '2030-01-02', label: 'x', slug: 'x' }).sheets.map(s => s.rows.length), [0, 0, 0])
is('il Leggimi dice il periodo', exportNotes({ from: '2026-07-01', to: '2026-09-30', label: '3° trimestre (luglio–settembre) 2026', slug: 'x' })[1].startsWith('Periodo: 3° trimestre'), true)

;(async () => {
  const bytes = await xlsxBytes([...exportNotes(), '=SOMMA(A1)'], [...sheets, { name: 'Prova', columns: [{ title: 'Data', kind: 'date' }, { title: 'Testo' }, { title: 'Euro', kind: 'money' }], rows: [['2026-06-19', '=cmd|calc', 12.5], ['non una data', '<a&b>', null]] }])
  const names = ['[Content_Types].xml', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet5.xml']
  const text = bytes.toString('latin1')
  if (process.env.XLSX_OUT) (await import('node:fs')).writeFileSync(process.env.XLSX_OUT, bytes)
  is('è uno zip', bytes.subarray(0, 2).toString('latin1'), 'PK')
  is('contiene le parti dell’xlsx', names.filter(n => !text.includes(n)), [])
  is('niente più di cinque fogli (leggimi + tre + prova)', text.includes('xl/worksheets/sheet6.xml'), false)
  if (fail) { console.log(`\n${fail} controlli falliti`); process.exit(1) }
  console.log('\nTutti i controlli passano')
})()
