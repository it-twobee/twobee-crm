import { emailValida, esterni, puoInvitareEsterni } from './calendario-esterni'
let ko = 0
const is = (n: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) { ko++; console.error('✗', n, JSON.stringify(got), '≠', JSON.stringify(want)) } }
is('social, manager e admin invitano', ['smm', 'manager', 'admin', 'founder', 'super_admin'].map(puoInvitareEsterni), [true, true, true, true, true])
is('gli altri no', ['senior', 'junior', 'stage', 'freelance', 'partner', 'commerciale', 'client', null, undefined].map(puoInvitareEsterni), Array(9).fill(false))
is('esterni: i colleghi non contano, senza badare alle maiuscole', esterni(['Mario@Cliente.it', 'collega@twobee.it'], ['COLLEGA@twobee.it']), ['mario@cliente.it'])
is('esterni: chi era già invitato non è un invito nuovo', esterni(['a@x.it', 'b@x.it'], [], ['a@x.it']), ['b@x.it'])
is('esterni: doppioni e vuoti', esterni(['a@x.it', 'A@x.it', ' '], []), ['a@x.it'])
is('email valida', [emailValida('a@b.it'), emailValida('a@b'), emailValida('a b@c.it'), emailValida('')], [true, false, false, false])
if (ko) { console.error(`${ko} falliti`); process.exit(1) }
console.log('Tutti i controlli passano.')
