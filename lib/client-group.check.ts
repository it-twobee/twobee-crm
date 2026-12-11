import { candidatiCliente, controllaSpostamento, gruppoDi, stessoGruppo } from './client-group'
let ko = 0
const is = (n: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) { ko++; console.error('✗', n, JSON.stringify(got), '≠', JSON.stringify(want)) } }
const S = { id: 's', account_id: 'A1', legal_name: 'TAILORS STYLE SRL', piva: 'IT 123' }
const C = { id: 'c', account_id: 'A2', legal_name: null, piva: null }
const D = { id: 'd', account_id: 'A1' }
const X = { id: 'x', account_id: 'A3', legal_name: 'Altro srl' }
const tutti = [S, C, D, X]
const libero = { haAccordi: false, haFatture: false }
is('gruppo: i brand dello stesso Cliente', gruppoDi('s', tutti), ['s', 'd'])
is('gruppo: da qualunque brand', gruppoDi('d', tutti), ['s', 'd'])
is('un brand solo è un gruppo da uno', gruppoDi('x', tutti), ['x'])
is('brand sconosciuto', gruppoDi('zzz', tutti), ['zzz'])
is('stesso gruppo', [stessoGruppo('s', 'd', tutti), stessoGruppo('s', 'c', tutti), stessoGruppo('x', 'x', tutti)], [true, false, true])
is('spostamento lecito', controllaSpostamento('c', 'A1', tutti, libero, 'IT123'), null)
is('già nel Cliente', controllaSpostamento('s', 'A1', tutti, libero, null) !== null, true)
is('con accordi non si sposta', controllaSpostamento('c', 'A1', tutti, { haAccordi: true, haFatture: false }, null) !== null, true)
is('con fatture nemmeno', controllaSpostamento('c', 'A1', tutti, { haAccordi: false, haFatture: true }, null) !== null, true)
is('P.IVA diversa: un\'altra società', controllaSpostamento('x', 'A1', [...tutti, { id: 'y', account_id: 'A9', piva: 'IT999' }].map(b => b.id === 'x' ? { ...b, piva: 'IT999' } : b), libero, 'IT123') !== null, true)
is('P.IVA uguale a meno di spazi e maiuscole', controllaSpostamento('x', 'A1', tutti.map(b => b.id === 'x' ? { ...b, piva: 'it 123' } : b), libero, 'IT123'), null)
is('brand inesistente', controllaSpostamento('nope', 'A1', tutti, libero, null) !== null, true)
const clienti = [{ id: 'A1', legal_name: 'Tailors Style SRL', piva: 'IT123' }, { id: 'A3', legal_name: 'Altro srl' }]
is('suggerimento: stessa ragione sociale', candidatiCliente({ id: 'n', account_id: 'A7', legal_name: 'tailors style srl' }, clienti), ['A1'])
is('suggerimento: stessa P.IVA', candidatiCliente({ id: 'n', account_id: 'A7', piva: 'it 123' }, clienti), ['A1'])
is('il proprio Cliente non si suggerisce', candidatiCliente({ id: 's', account_id: 'A1', legal_name: 'Tailors Style SRL' }, clienti), [])
is('senza dati non si suggerisce niente', candidatiCliente({ id: 'n', account_id: 'A7' }, clienti), [])
if (ko) { console.error(`${ko} falliti`); process.exit(1) }
console.log('Tutti i controlli passano.')
