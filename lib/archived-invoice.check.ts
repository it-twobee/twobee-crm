import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { emptyArchiveInvoice, parseArchiveInvoice, suggestArchivedInvoice } from '@/lib/archived-invoice'

const regus = suggestArchivedInvoice(
  'Partita IVA: IT11030281213 Regus Business Centres Italia Srl, Gruppo IVA: IT12581270969 ' +
  '8493-26-566INV Data fattura: 12 Novembre 2026 Totale (IVA escl.) € 297,00 Totale (IVA incl.) € 362,34',
)
assert.equal(regus.draft.vatId, 'IT12581270969', 'Usa l’identificativo del fornitore invece di quello del cliente')
assert.equal(parseArchiveInvoice(regus.draft).vat, 65.34)

const meta = suggestArchivedInvoice(
  'Data pagamento/fattura 15 nov 2026 Numero di riferimento: K4AAZCAL64 Pagamento effettuato 237,54 € ' +
  'Meta Platforms Ireland Limited VAT Reg. No. IE9692928F Num. fattura FBADS-190-106926078 articolo 196',
)
const read = parseArchiveInvoice(meta.draft)
assert.equal(read.reference, 'K4AAZCAL64')
assert.equal(read.total, 237.54)
assert.equal(read.vat, 0)
assert.ok(suggestArchivedInvoice('Meta Platforms Ireland Limited Operazione non riuscita').blocked)
assert.throws(() => parseArchiveInvoice(emptyArchiveInvoice))
assert.throws(() => parseArchiveInvoice({ ...meta.draft, date: '2026-02-30' }))
assert.throws(() => parseArchiveInvoice({ ...meta.draft, total: '237.57' }))
const anthropic = parseArchiveInvoice(suggestArchivedInvoice(
  'Receipt Invoice number AK9RHRQA \x00 0001 Receipt number 2284 \x00 0335 \x00 3675 Date paid May 9, 2026 ' +
  'Anthropic, PBC Bill to Two Bee HU VAT 11030281213 Total excluding tax €105.20 ' +
  'VAT - Italy \x00 22% on €105.20 \x00 €23.14 Total €128.34 Amount paid €128.34',
).draft)
assert.equal(anthropic.number, 'AK9RHRQA-0001')
assert.equal(anthropic.reference, '2284-0335-3675')
assert.equal(anthropic.date, '2026-05-09')
assert.equal(anthropic.net, 105.20)
assert.equal(anthropic.vat, 23.14)
assert.equal(anthropic.total, 128.34)
assert.equal(anthropic.vatId, '', 'Non attribuisce al fornitore la partita IVA riportata sotto Bill to')
const slackText = (num: string, date: string, amount: string, tail = 'Imposta da versare in regime di inversione contabile') =>
  `Ricevuta Numero fattura SBIE \x00 ${num} Numero ricevuta 2531 \x00 6402 \x00 1144 Data di pagamento ${date} Slack Technologies Limited ` +
  `Salesforce Tower Dublin 1 Irlanda IE VAT IE3336483DH Indirizzo di fatturazione Marco Lucci IT VAT IT10952881216 ` +
  `Importo di ${amount} € pagato Descrizione Q.tà Prezzo unitario Importo Inizio del piano mensile Pro 3 8,25 € ${amount} € ` +
  `Subtotale ${amount} € ${tail} Totale ${amount} € Importo pagato ${amount} €`
const slack = parseArchiveInvoice(suggestArchivedInvoice(slackText('11277703', '1 aprile 2026', '24,75')).draft)
assert.equal(slack.number, 'SBIE-11277703')
assert.equal(slack.date, '2026-04-01')
assert.equal(slack.total, 24.75)
assert.equal(slack.net, 24.75)
assert.equal(slack.vat, 0)
assert.equal(slack.reference, '2531-6402-1144')
assert.equal(slack.vatId, 'IE3336483DH', 'La partita IVA è quella di Slack, non quella sotto l’indirizzo di fatturazione')
const slackNoReverse = suggestArchivedInvoice(slackText('11277703', '1 aprile 2026', '24,75', 'IVA 22% 5,45 €')).draft
assert.equal(slackNoReverse.vat, '', 'Senza inversione contabile l’IVA non si presume zero')
assert.equal(suggestArchivedInvoice('Slack Technologies Limited Ricevuta').draft.total, '', 'Un campo assente resta vuoto')
const archiveAction =readFileSync('app/actions/lab-invoice-archive.ts', 'utf8')
assert.doesNotMatch(archiveAction, /\bfrom_sdi\s*:/, 'Il registro genera from_sdi dal documento XML')
// §549 — lettore generico: layout non noto, etichette comuni (esempio nel formato tipico di un SaaS inglese)
const asana = suggestArchivedInvoice('Notion Labs, Inc. 548 Market Street San Francisco Invoice Invoice number: INV-EU-10860672 Invoice date: May 19, 2026 VAT ID IE3668997OH Notion Plus 5 users Subtotal €249.92 VAT 22% €54.98 Total €304.90 Amount paid €304.90 Payment method SEPA Direct Debit Mandate reference IYLMAHPDZA6A5QAS')
assert.equal(asana.blocked, null)
assert.equal(asana.draft.supplier, 'Notion Labs, Inc.')
assert.equal(asana.draft.number, 'INV-EU-10860672')
assert.equal(asana.draft.date, '2026-05-19')
assert.equal(asana.draft.total, '304.90')
assert.equal(asana.draft.net, '249.92')
assert.equal(asana.draft.vat, '54.98', 'l\'IVA si ricava dal totale se l\'etichetta ha una percentuale in mezzo')
assert.equal(asana.draft.currency, 'EUR')
assert.equal(asana.draft.reference, 'IYLMAHPDZA6A5QAS')
const italiana = suggestArchivedInvoice('Fornitore Esempio Srl Fattura n. 45/26 Data fattura 03/07/2026 Imponibile 100,00 IVA 22,00 Totale documento 122,00 EUR')
assert.equal(italiana.draft.number, '45/26')
assert.equal(italiana.draft.date, '2026-07-03')
assert.equal(italiana.draft.total, '122.00')
assert.equal(suggestArchivedInvoice('testo senza dati contabili').draft.total, '', 'un campo che non si trova resta vuoto')
// §549 — «Customer Invoice» di Asana, testo come lo estrae il PDF (etichette in colonna, valori sotto, mesi abbreviati)
const asanaReal = suggestArchivedInvoice("Asana, Inc. 633 Folsom St. San Francisco, CA 94107 United States Customer Invoice For billing inquiries email us at: https://asana.com/support OSS TRN: EU372045640 Bill To TWO BEE SOCIETA' A RESPONSABILITA' LIMI TATA Your VAT ID: 11030281213 Account # Invoice # PO # Billed On Currency Payment Term Due On A01735511 INVEU10852687 giu 29, 2026 EUR Due on receipt giu 29, 2026 Date Description Quantity Subtotal Tax Total giu 29, 2026 to lug 14, 2026 Starter 10 -71,95 0,00 -71,95 giu 29, 2026 to lug 14, 2026 Advanced 10 162,61 0,00 162,61 Customer Notes: Subtotal: Tax: Total: Payment Due: 90,66 0,00 90,66 0,00 Reverse charges mechanism may apply Date Transaction Number Type Description Applied Amount giu 29, 2026 PEU10946046 Payment -€90,66")
assert.equal(asanaReal.draft.supplier, 'Asana, Inc.')
assert.equal(asanaReal.draft.number, 'INVEU10852687')
assert.equal(asanaReal.draft.date, '2026-06-29')
assert.equal(asanaReal.draft.total, '90.66')
assert.equal(asanaReal.draft.vat, '0.00')
assert.equal(asanaReal.draft.vatId, 'EU372045640', 'l\'identificativo del fornitore (OSS), non il nostro «Your VAT ID»')
assert.equal(asanaReal.draft.reference, 'PEU10946046')
assert.doesNotThrow(() => parseArchiveInvoice(asanaReal.draft))
console.log('Tutti i controlli passano')
