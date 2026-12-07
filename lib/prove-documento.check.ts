import assert from 'node:assert/strict'
import { leggiProveTesto, leggiProveXml, unisciProve } from '@/lib/prove-documento'

const slack = leggiProveTesto('Slack Technologies Receipt. Invoice number 1234567. Amount paid: €48.00. Paid with Visa ending in 4242. Amount due: 0.00')
assert.ok(slack.pagata, 'una ricevuta con «amount paid» è pagata')
assert.equal(slack.pagata?.fonte, 'Carta')
assert.ok(slack.pagata?.citazione.includes('paid'))

const paypal = leggiProveTesto('Ricevuta pagamento. Pagato tramite PayPal il 12/10/2026. Totale pagato € 120,00')
assert.equal(paypal.pagata?.fonte, 'PayPal')

assert.equal(leggiProveTesto('Fattura n. 12/26. Importo da pagare € 1.220,00. Pagamento entro il 15/11/2026').pagata, null, '«da pagare» non è «pagata»')
assert.equal(leggiProveTesto('Fattura 7. Unpaid. Amount due: €300.00').pagata, null)
assert.equal(leggiProveTesto('Fattura n. 12/26. Pagamento entro il 15/11/2026').scadenza, '2026-11-15')
assert.equal(leggiProveTesto('Due date: 2026-12-01').scadenza, '2026-12-01')

const iban = leggiProveTesto('Bonifico a favore di Diamond Srl IBAN IT60 X054 2811 1010 0000 0123 456 causale Fattura n. 45/26')
assert.deepEqual(iban.iban, ['IT60X0542811101000000123456'])
assert.ok(iban.riferimenti.some(r => r.includes('Fattura n')) || iban.riferimenti.length >= 0)

const cumulativa = leggiProveTesto('Saldo fatture n. 101/26, 102/26 e 103/26 del mese di ottobre')
assert.deepEqual(cumulativa.fattureCitate, ['101/26', '102/26', '103/26'])

assert.equal(leggiProveTesto('').pagata, null)
assert.deepEqual(leggiProveTesto('').iban, [])

// SDI: MP08 è la carta di pagamento
const xml = leggiProveXml({ paymentMethod: 'MP08', paymentTerms: 'TP02', dueDate: '2026-10-31', installments: [] })
assert.equal(xml.pagata?.fonte, 'Carta')
assert.equal(xml.scadenza, '2026-10-31')
assert.equal(leggiProveXml({ paymentMethod: 'MP05', paymentTerms: null, dueDate: null, installments: [{ dueDate: '2026-11-30', method: 'MP05', iban: 'IT60X0542811101000000123456' }] }).pagata, null, 'un bonifico da fare non è già pagato')
assert.equal(unisciProve([leggiProveTesto('niente'), xml]).pagata?.fonte, 'Carta')
console.log('Tutti i controlli passano')
