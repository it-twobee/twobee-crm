import { notAnInvoice, autoRefusal } from './archive-auto'
import { emptyArchiveInvoice, suggestArchivedInvoice } from './archived-invoice'

let fail = 0
const is = (nome: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) { fail++; console.error('✗', nome, '\n  ottenuto', got, '\n  atteso  ', want) } }
const OWN = 'IT11030281213'
const base = { ...emptyArchiveInvoice, supplier: 'Acme Srl', vatId: 'IT01234567890', number: '12', date: '2026-10-01', currency: 'EUR', net: '100.00', vat: '22.00', total: '122.00' }

is('proforma', !!notAnInvoice('PROFORMA NUM. 442/2026 del 09/10/2026 GIALEDA SRL Totale documento € 1.006,50'), true)
is('preventivo', !!notAnInvoice('TALENTI SRL Preventivo del 28/05/2026 - Codice: 2026_P_TCA_04730'), true)
is('canone RAI', !!notAnInvoice('RAI Oggetto: Canone di abbonamento radiotelevisivo speciale'), true)
is('fattura vera', notAnInvoice('Fattura Numero fattura: GCITD0007538978 Google Cloud Italy'), null)
is('ricevuta con la parola preventivo nel corpo', notAnInvoice('Receipt Invoice number AB12 ... pagamento preventivo'), null)

is('quadra, IVA 22', autoRefusal(base, 'Fattura n 12 P.IVA 01234567890 cliente P.IVA 11030281213', OWN), null)
is('IVA zero senza dicitura', !!autoRefusal({ ...base, vat: '0.00', total: '100.00' }, 'Fattura n 12', OWN), true)
is('IVA zero con inversione contabile', autoRefusal({ ...base, vat: '0.00', total: '100.00' }, 'Fattura n 12 inversione contabile', OWN), null)
is('partita IVA estranea', /10952881216/.test(autoRefusal(base, 'Fattura IT VAT 10952881216 P.IVA 01234567890', OWN) ?? ''), true)
is('non quadra', !!autoRefusal({ ...base, total: '130.00' }, 'Fattura', OWN), true)
is('ricevuta occasionale a mano', !!autoRefusal({ ...base, kind: 'RICEVUTA_OCCASIONALE' }, 'x', OWN), true)
is('data futura', !!autoRefusal({ ...base, date: '2031-01-01' }, 'x', OWN), true)

const slack = suggestArchivedInvoice('Ricevuta Numero fattura SBIE 11810029 Data di pagamento 8 giugno 2026 Slack Technologies Limited IE VAT IE3336483DH Indirizzo di fatturazione Marco Lucci IT VAT IT10952881216 Subtotale 41,25 € Imposta da versare in regime di inversione contabile Totale 41,25 € Articolo 196').draft
is('Slack intestata a un altro: rifiutata', /10952881216/.test(autoRefusal(slack, 'IE VAT IE3336483DH IT VAT IT10952881216 inversione contabile', OWN) ?? ''), true)

const google = suggestArchivedInvoice('Fattura Numero fattura: GCITD0007538978 ...... GCITD0007538978 ...... 31 ago 2026 ...... Google Cloud Italy S.r.l. Via Federico Confalonieri 4 20124 Milan Italy Partita IVA: 11256580967 Totale in EUR 145,80 € 32,08 € 177,88 €').draft
is('Google riepilogo', [google.number, google.date, google.net, google.vat, google.total, google.vatId], ['GCITD0007538978', '2026-08-31', '145.80', '32.08', '177.88', 'IT11256580967'])
const tung = suggestArchivedInvoice('Google Cloud Italy S.r.l. Fattura Numero fattura GCITD0008201962 Data fattura 30/11/2026 Partita IVA fornitore IT11256580967 Valore imponibile 142,34 Imposta 31,31 Importo totale 173,65').draft
is('Google Tungsten', [tung.number, tung.date, tung.net, tung.vat, tung.total], ['GCITD0008201962', '2026-11-30', '142.34', '31.31', '173.65'])

if (fail) { console.error(`${fail} controlli falliti`); process.exit(1) }
console.log('Tutti i controlli passano.')
