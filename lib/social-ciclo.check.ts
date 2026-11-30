/* §515 — ciclo del mese, richieste ADV e reference. Esegui: npx tsx lib/social-ciclo.check.ts */
import { readFileSync, readdirSync } from 'node:fs'
import { PASSI_CICLO, STATI_ADV, dovSiamo, giorniDiAttesa, linkReference, mancaAdv, meseIntero, nomeStato, passiDelCiclo, periodoValido, sitoDi } from './social-ciclo'

let fail = 0
const is = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(`${ok ? 'OK ' : 'NO '} ${label.padEnd(60)} ${JSON.stringify(got)}${ok ? '' : `  atteso ${JSON.stringify(want)}`}`)
}
const rifiuta = (v: string) => { try { linkReference(v); return false } catch { return true } }

const vuoto = passiDelCiclo([], null)
is('quattro passaggi, nell’ordine', vuoto.map(p => p.passo), ['script', 'shooting', 'ped', 'pubblicazione'])
is('senza dati tutto da fare', vuoto.every(p => p.stato === 'da_fare'), true)
const p = passiDelCiclo(
  [{ step: 'script', status: 'confermato', day: null, note: '', waiting_since: null }, { step: 'shooting', status: 'attesa', day: '2026-12-03', note: 'x', waiting_since: '2026-11-25T10:00:00Z' },
    { step: 'ped', status: 'confermato', day: null, note: '', waiting_since: null }],
  { status: 'cliente', due_date: '2026-12-04', eventi: [{ kind: 'invio_cliente', created_at: '2026-11-28T10:00:00Z' }] })
is('il PED discende dal PED, non da quello che si scrive', [p[2].stato, p[2].attesaDal], ['attesa', '2026-11-28T10:00:00Z'])
is('siamo allo shooting', dovSiamo(p)?.passo, 'shooting')
is('giorni di attesa', giorniDiAttesa(p[1].attesaDal, Date.parse('2026-11-30T10:00:00Z')), 5)
is('in revisione è in corso', passiDelCiclo([], { status: 'in_revisione', due_date: null, eventi: [] })[2].stato, 'in_corso')
is('la pubblicazione si «avvia»', nomeStato('pubblicazione', 'confermato'), 'Avviata')
is('periodo a metà', !!periodoValido('2026-12-01', null), true)
is('periodo rovesciato', !!periodoValido('2026-12-10', '2026-12-01'), true)
is('periodo a cavallo di due mesi', periodoValido('2026-11-15', '2026-12-14'), null)
is('mese intero', meseIntero('2026-02'), { dal: '2026-02-01', al: '2026-02-28' })
is('ADV senza brief', mancaAdv({ hook: 'Apri così', promo: '', cta: 'ok' }), ['Idea promo', 'CTA'])
is('reference valida', linkReference(' https://www.instagram.com/p/x '), 'https://www.instagram.com/p/x')
for (const v of ['javascript:alert(1)', 'data:text/html,x', 'instagram.com/p', 'https://u:p@sito.it', '']) is(`reference rifiutata: ${v || '(vuoto)'}`, rifiuta(v), true)
is('sito di una reference', sitoDi('https://www.tiktok.com/@x'), 'tiktok.com')

const file = readdirSync('supabase/migrations').find(f => f.endsWith('_social_ciclo.sql'))
const sql = file ? readFileSync(`supabase/migrations/${file}`, 'utf8') : ''
is('la migration c’è', !!file, true)
is('passaggi e stati ADV uguali in SQL', [...PASSI_CICLO.filter(x => x !== 'ped'), ...STATI_ADV].filter(x => !sql.includes(`'${x}'`)), [])
const tabelle = Array.from(sql.matchAll(/CREATE TABLE IF NOT EXISTS public\.(social_\w+)/g)).map(m => m[1])
is('ogni tabella ha RLS', tabelle.filter(t => !sql.includes(`'${t}'`)), [])
is('niente grant ad authenticated', /GRANT [^;]*TO[^;]*\b(authenticated|anon)\b/.test(sql), false)
console.log(fail ? `\n${fail} controlli falliti` : '\nTutti i controlli passano')
if (fail) process.exit(1)
