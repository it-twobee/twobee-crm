/* §505 — il primo contatto, i testi pronti e le code di «Oggi».
   Esegui: npx tsx lib/sales-flusso.check.ts */
import { FLUSSO_DAL, inFlusso, statoFlusso } from './sales-flusso'
import { compila, linkEmail, MODELLI_BASE, numeroWhatsapp, problemiModelli } from './sales-messaggi'
import { codeOggi, type LeadOggi } from './sales-oggi'
import { arriviPerSettimana, attivita, durata, primoContatto, type VoceDash } from './sales-dashboard'
import { salesAccess } from './sales'
import { coarseRole, isPortalAccount, isSalesOnly } from './permissions'
import { FASI_SEME } from './sales-stages'

let fail = 0
const is = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(`${ok ? 'OK ' : 'NO '} ${label.padEnd(58)} ${JSON.stringify(got)}${ok ? '' : `  atteso ${JSON.stringify(want)}`}`)
}
const v = (type: string, direction: string | null = null, stato = 'fatta') => ({ type, direction, stato, occurred_at: '2026-12-01T09:00:00Z' })

is('senza diario si chiama', statoFlusso([]).prossimo, 'chiamata')
is('chiamata a vuoto: si passa all’email', statoFlusso([v('chiamata')]).prossimo, 'email')
is('email ricevuta non è la nostra', statoFlusso([v('chiamata'), v('email', 'entrata')]).prossimo, 'email')
is('dopo l’email il messaggio', statoFlusso([v('chiamata'), v('email', 'uscita')]).prossimo, 'whatsapp')
is('completo', statoFlusso([v('chiamata'), v('email', 'uscita'), v('whatsapp', 'uscita')]).prossimo, null)
is('un follow-up in programma non conta', statoFlusso([v('chiamata', null, 'in_programma')]).prossimo, 'chiamata')
is('la fase d’ingresso entra sempre', inFlusso('nuovo', '2026-01-01'), true)
is('avanzata e vecchia no', inFlusso('in_corso', '2026-01-01'), false)
is('avanzata ma nuova sì', inFlusso('in_corso', FLUSSO_DAL), true)
is('persa no', inFlusso('perso', FLUSSO_DAL), false)

is('cellulare italiano', numeroWhatsapp('333 123 4567'), '393331234567')
is('dal foglio, con p:', numeroWhatsapp('p:+393331234567'), '393331234567')
is('con 00', numeroWhatsapp('0041 79 123 45 67'), '41791234567')
is('cellulare che comincia per 39', numeroWhatsapp('3921234567'), '393921234567')
is('testo', numeroWhatsapp('chiedere a Rossi'), null)
is('troppo corto', numeroWhatsapp('1234'), null)
is('segnaposto', compila('Ciao {nome}, per {azienda}: {mio_nome}', { nome: 'Anna Verdi', azienda: 'Acme', mioNome: 'Luca' }), 'Ciao Anna, per Acme: Luca')
is('senza nome niente spazio appeso', compila('Buongiorno {nome},', {}), 'Buongiorno,')
is('email: a capo e spazi codificati', linkEmail('a@b.it', 'x y', 'a\nb'), 'mailto:a@b.it?subject=x%20y&body=a%0D%0Ab')
is('i testi di partenza sono validi', problemiModelli(MODELLI_BASE), [])
is('segnaposto inventato', problemiModelli({ ...MODELLI_BASE, whatsapp: { oggetto: '', testo: '{prezzo}' } }).length, 1)

is('commerciale senza permesso', salesAccess('commerciale', false), null)
is('commerciale: solo i suoi', salesAccess('commerciale', true), 'owner')
is('commerciale: tutta la pipeline', salesAccess('commerciale', true, true, true), 'tutti')
is('commerciale disattivato', salesAccess('commerciale', true, false, true), null)
is('commerciale non è staff', coarseRole('commerciale'), 'guest')
is('commerciale non riceve task', isPortalAccount({ role: 'guest', app_role: 'commerciale' }), true)
is('solo commerciale', [isSalesOnly('commerciale'), isSalesOnly('manager'), isSalesOnly('guest')], [true, false, false])

const ingresso = FASI_SEME.find(f => f.ruolo === 'nuovo')!.chiave
const perso = FASI_SEME.find(f => f.ruolo === 'perso')!.chiave
const L = (id: string, p: Partial<LeadOggi> = {}): LeadOggi => ({
  id, company_name: id, contact_name: null, contact_phone: null, stage: ingresso,
  created_at: '2026-12-01T08:00:00Z', last_interaction_at: null, next_followup_at: null, ...p,
})
const code = codeOggi(FASI_SEME, [
  L('nuovo'), L('scaduto', { next_followup_at: '2026-11-30T08:00:00Z' }), L('perso', { stage: perso }),
  L('fatto', { last_interaction_at: '2026-12-01T09:00:00Z' }), L('fatto-vecchio', { last_interaction_at: '2026-12-01T09:00:00Z' }),
], new Map(['fatto', 'fatto-vecchio'].map(id => [id, [v('chiamata'), v('email', 'uscita'), v('whatsapp', 'uscita')]])), new Date('2026-12-02T10:00:00Z'))
is('nuovo in coda chiamata', code.flusso.chiamata.map(l => l.id), ['nuovo'])
is('follow-up scaduto, una coda sola', code.followup.map(l => l.id), ['scaduto'])
is('sentito ieri non è fermo', code.fermi.length, 0)
const dopo = codeOggi(FASI_SEME, [L('x', { last_interaction_at: '2026-12-01T09:00:00Z' })],
  new Map([['x', [v('chiamata'), v('email', 'uscita'), v('whatsapp', 'uscita')]]]), new Date('2026-12-20T10:00:00Z'))
is('dopo sette giorni è fermo', dopo.fermi.map(l => l.id), ['x'])

const D = (deal_id: string, type: string, occurred_at: string, direction: string | null = null): VoceDash =>
  ({ deal_id, type, occurred_at, direction, stato: 'fatta', created_by: 'io' })
const diario = [D('a', 'chiamata', '2026-12-01T10:00:00Z'), D('a', 'email', '2026-12-01T11:00:00Z', 'uscita'), D('a', 'email', '2026-12-02T11:00:00Z', 'entrata')]
const primo = primoContatto([{ id: 'a', created_at: '2026-12-01T08:00:00Z' }, { id: 'b', created_at: '2026-12-01T08:00:00Z' }], diario)
is('passi fatti', primo.passi, { chiamata: 1, email: 1, whatsapp: 0 })
is('ore alla prima chiamata', [primo.oreMediane, primo.campione], [2, 1])
is('prima del diario il tempo non si calcola', primoContatto([{ id: 'a', created_at: '2026-09-01T08:00:00Z' }], diario).oreMediane, null)
is('le risposte ricevute non sono lavoro nostro', attivita(diario, null).tutte.totale, 2)
is('periodo', attivita(diario, '2026-12-02').tutte.totale, 0)
const sett = arriviPerSettimana([{ id: 'a', created_at: '2026-11-30T08:00:00Z' }, { id: 'b', created_at: '2026-11-29T08:00:00Z' }], new Date('2026-12-02T10:00:00Z'), 2)
is('settimane da lunedì', sett, [{ dal: '2026-11-23', quanti: 1 }, { dal: '2026-11-30', quanti: 1 }])
is('durate', [durata(null), durata(0.5), durata(5), durata(72)], ['n/d', '30 min', '5 h', '3 gg'])

console.log(fail ? `\n${fail} controlli falliti` : '\nTutti i controlli passano')
if (fail) process.exit(1)
