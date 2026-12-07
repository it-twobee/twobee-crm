/* §532 — contrattualizzato, fatturato, incassato. Esegui: npx tsx lib/client-grandezze.check.ts */
import { withRectifications, type Invoice } from './invoices'
import type { Installment, RevenueStream } from './revenue'
import { grandezzeCliente } from './client-grandezze'

let fail = 0
const is = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(`${ok ? 'OK ' : 'NO '} ${label.padEnd(62)} ${JSON.stringify(got)}${ok ? '' : `  atteso ${JSON.stringify(want)}`}`)
}
const canone = { id: 's1', billing: 'recurring', status: 'attivo', amount: 1000, vat_rate: 0.22, start_date: '2026-07-01', end_date: null, kind: 'growth', label: 'Canone', client_id: 'c', project_id: null, sales_owner_id: null } as unknown as RevenueStream
const fat = (o: Partial<Invoice>): Invoice => ({
  id: 'x', direction: 'emessa', docType: 'TD01', number: '1', issuedOn: '2026-07-01', counterpartyName: 'C', counterpartyVat: null, clientId: 'c',
  taxable: 1000, vatAmount: 220, total: 1220, sign: 1, dueDate: '2026-07-16', paidOn: null, ...o,
})
const oggi = '2026-10-10'

const g = grandezzeCliente([canone], [] as Installment[], [
  fat({ id: 'a', issuedOn: '2026-07-01', paidOn: '2026-07-20' }),
  fat({ id: 'b', issuedOn: '2026-08-01', paidOn: '2026-09-05' }),
  fat({ id: 'c', issuedOn: '2026-09-01' }),
], oggi)
is('i mesi vanno dal primo all\'ultimo', [g.mesi[0].month, g.mesi.at(-1)!.month, g.mesi.length], ['2026-07-01', '2026-10-01', 4])
is('contrattualizzato: il canone ogni mese', g.mesi.map(m => m.contrattualizzato), [1000, 1000, 1000, 1000])
is('fatturato: solo i mesi con fattura', g.mesi.map(m => m.fatturato), [1000, 1000, 1000, 0])
is('incassato: nel mese in cui il denaro è arrivato', g.mesi.map(m => m.incassato), [1000, 0, 1000, 0])
is('totali', g.totali, { contrattualizzato: 4000, fatturato: 3000, incassato: 2000 })
is('da fatturare: ottobre non ancora fatturato', g.daFatturare, 1000)
is('da incassare: la fattura di settembre aperta', g.daIncassare, 1000)

const senza = grandezzeCliente([canone], [], [], oggi)
is('senza fatture: fatturato e incassato sono n/d, non zero', [senza.totali.fatturato, senza.totali.incassato, senza.daFatturare, senza.daIncassare], [null, null, null, null])
const tardi = grandezzeCliente([{ ...canone, start_date: '2026-01-01' } as RevenueStream], [], [fat({ issuedOn: '2026-09-01', paidOn: '2026-09-20' })], oggi)
is('prima dell\'archivio non si calcola «da fatturare»', tardi.daFatturare, 1000)
const nota = grandezzeCliente([canone], [], withRectifications([fat({ issuedOn: '2026-07-01' }), fat({ id: 'nc', issuedOn: '2026-07-15', sign: -1, taxable: 400, total: 488, rectifiesId: 'x' })]), oggi)
is('una nota di credito riduce il fatturato', nota.mesi[0].fatturato, 600)
is('senza accordi né fatture non c\'è niente da mostrare', grandezzeCliente([], [], [], oggi).mesi, [])
const comp = grandezzeCliente([{ ...canone, start_date: '2026-07-01' } as RevenueStream, { ...canone, id: 's2', amount: 300, start_date: '2026-08-01' } as RevenueStream], [], [
  fat({ id: 'a', issuedOn: '2026-07-01' }), fat({ id: 'b', issuedOn: '2026-08-01' }), fat({ id: 'c', issuedOn: '2026-09-01', taxable: 1600 }),
], '2026-09-20')
is('sotto il contratto e recuperato dopo: nessun errore', comp.mesi.map(m => [m.mancante, m.recuperato]), [[0, false], [0, true], [0, false]])
const aperto = grandezzeCliente([canone], [], [fat({ id: 'a', issuedOn: '2026-07-01' }), fat({ id: 'c', issuedOn: '2026-09-01' })], '2026-09-20')
is('sotto il contratto e mai recuperato: resta l\'errore', aperto.mesi.map(m => m.mancante), [0, 1000, 0])
const viaBanca = grandezzeCliente([canone], [], [fat({ id: 'a', issuedOn: '2026-07-01' })], '2026-07-20', undefined, new Map([['a', '2026-07-18']]))
is('incasso dal raccordo anche se paid_on è vuoto', [viaBanca.mesi[0].incassato, viaBanca.daIncassare], [1000, 0])
const cess = grandezzeCliente([canone], [], [fat({ id: 'a', issuedOn: '2026-07-01' }), fat({ id: 'b', issuedOn: '2026-08-01' })], '2026-08-20', undefined, undefined, new Map([['a', 'Cessione crediti d’imposta']]))
is('chiusa con cessione: non è incassato in banca, non è da incassare', [cess.totali.incassato, cess.fuoriBanca, cess.daIncassare], [0, { importo: 1000, fatture: 1, fonti: ['Cessione crediti d’imposta'] }, 1000])
console.log(fail ? `\n${fail} controlli falliti` : '\nTutti i controlli passano')
if (fail) process.exit(1)
