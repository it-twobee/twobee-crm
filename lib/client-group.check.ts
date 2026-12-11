import { candidatiCapofila, capofilaDi, controllaCollegamento, gruppoDi, stessoGruppo } from './client-group'
let ko = 0
const is = (n: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) { ko++; console.error('✗', n, JSON.stringify(got), '≠', JSON.stringify(want)) } }
const S = { id: 's', legal_name: 'TAILORS STYLE SRL', piva: 'IT 123' }
const C = { id: 'c', fiscal_parent_id: 's', legal_name: null, piva: null }
const X = { id: 'x', legal_name: 'Altro srl' }
const tutti = [S, C, X]
is('gruppo del capofila', gruppoDi('s', tutti), ['s', 'c'])
is('gruppo del collegato', gruppoDi('c', tutti), ['s', 'c'])
is('un cliente solo è un gruppo da uno', gruppoDi('x', tutti), ['x'])
is('cliente sconosciuto', gruppoDi('zzz', tutti), ['zzz'])
is('stesso gruppo', [stessoGruppo('s', 'c', tutti), stessoGruppo('c', 's', tutti), stessoGruppo('c', 'x', tutti), stessoGruppo('x', 'x', tutti)], [true, true, false, true])
is('capofila del collegato', capofilaDi(C, tutti).id, 's')
is('capofila di chi è solo', capofilaDi(X, tutti).id, 'x')
is('collegamento valido', controllaCollegamento('x', 's', tutti), null)
is('scollegare è sempre lecito', controllaCollegamento('c', null, tutti), null)
is('non a se stesso', controllaCollegamento('s', 's', tutti) !== null, true)
is('il capofila non può avere un capofila', controllaCollegamento('x', 'c', tutti) !== null, true)
is('chi ha collegati non può essere collegato', controllaCollegamento('s', 'x', tutti) !== null, true)
is('cliente inesistente', controllaCollegamento('x', 'nope', tutti) !== null, true)
is('suggerimento: stessa ragione sociale', candidatiCapofila({ id: 'n', legal_name: 'tailors  style S.R.L.' }, tutti), [])
is('suggerimento: stessa ragione sociale esatta', candidatiCapofila({ id: 'n', legal_name: 'Tailors Style SRL' }, tutti), ['s'])
is('suggerimento: stessa partita IVA', candidatiCapofila({ id: 'n', piva: 'it123' }, tutti), ['s'])
is('il collegato non si suggerisce come capofila', candidatiCapofila({ id: 'n', legal_name: 'Tailors Style SRL' }, [S, { ...C, legal_name: 'Tailors Style SRL' }]), ['s'])
if (ko) { console.error(`${ko} falliti`); process.exit(1) }
console.log('Tutti i controlli passano.')
