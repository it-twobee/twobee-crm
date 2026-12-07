import assert from 'node:assert/strict'
import { calibrazione, descriviCalibrazione } from '@/lib/lab-calibrazione'
import type { MatchDocument, MatchMovement } from '@/lib/lab-matching'

const mov = (id: string, label: string): MatchMovement => ({ id, label, description: `Bonifico ${label}`, date: '2026-11-10', account: 'Banca', currency: 'EUR', signedAmount: 300, available: 0, why: null, href: '/x' })
const doc = (id: string, name: string): MatchDocument => ({ id, label: `Emessa ${id} · ${name}`, counterpartyName: name, number: id, date: '2026-11-01', currency: 'EUR', direction: 1, side: 'emessa', total: 300, paid: 300, remaining: 0, why: null, href: '/x' })
const movements = Array.from({ length: 6 }, (_, k) => mov(`m${k}`, 'Tailors Style')), invoices = Array.from({ length: 6 }, (_, k) => doc(`i${k}`, 'Tailors Style SRL'))
const records = movements.map((m, k) => ({ status: 'active', verified_at: '2026-11-20', items: [{ tx_id: m.id, invoice_id: invoices[k].id, amount: 300 }] }))
const c = calibrazione(records, movements, invoices)
assert.equal(c.alta.confermati, 6)
assert.equal(c.alta.tasso, 100)
assert.equal(c.alta.piccolo, false)
assert.match(descriviCalibrazione(c.alta), /6 collegamenti su 6/)
// i non verificati e non rimossi non contano: nessuna decisione presa
assert.equal(calibrazione([{ status: 'active', verified_at: null, items: records[0].items }], movements, invoices).alta.confermati, 0)
// un collegamento rimosso pesa contro il suo livello
const one = calibrazione([{ status: 'cancelled', verified_at: null, items: records[0].items }], movements, invoices)
assert.equal(one.alta.rimossi, 1)
assert.match(descriviCalibrazione(one.alta), /Campione piccolo/)
assert.match(descriviCalibrazione(c.bassa), /ancora decisioni/)
console.log('Tutti i controlli passano')
