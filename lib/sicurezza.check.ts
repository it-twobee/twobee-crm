/* §525 — la decisione sul codice a due passaggi. Esegui: npx tsx lib/sicurezza.check.ts */
import { decidiMfa, politicaValida, richiesto } from './sicurezza'

let fail = 0
const is = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(`${ok ? 'OK ' : 'NO '} ${label.padEnd(62)} ${JSON.stringify(got)}${ok ? '' : `  atteso ${JSON.stringify(want)}`}`)
}
const base = { politica: 'nessuno' as const, haFattore: false, aal: 'aal1', admin: false, portale: false, percorso: '/dashboard' }
is('senza fattore e politica facoltativa entra', decidiMfa(base), 'ok')
is('con fattore ma senza codice: sfida', decidiMfa({ ...base, haFattore: true }), 'sfida')
is('con fattore e codice superato: entra', decidiMfa({ ...base, haFattore: true, aal: 'aal2' }), 'ok')
is('durante la sfida si raggiunge il login', decidiMfa({ ...base, haFattore: true, percorso: '/login' }), 'ok')
is('durante la sfida non si raggiunge altro', decidiMfa({ ...base, haFattore: true, percorso: '/sicurezza' }), 'sfida')
is('politica admin: l\'admin senza fattore deve attivarlo', decidiMfa({ ...base, politica: 'admin', admin: true }), 'attiva')
is('politica admin: un junior non è toccato', decidiMfa({ ...base, politica: 'admin' }), 'ok')
is('politica tutti: lo staff deve attivarlo', decidiMfa({ ...base, politica: 'tutti' }), 'attiva')
is('politica tutti: il cliente del portale no', decidiMfa({ ...base, politica: 'tutti', portale: true }), 'ok')
is('per attivarlo si raggiunge /sicurezza', decidiMfa({ ...base, politica: 'tutti', percorso: '/sicurezza' }), 'ok')
is('la porta di servizio riapre tutto', decidiMfa({ ...base, haFattore: true, politica: 'tutti', spento: true }), 'ok')
is('percorsi simili non passano per prefisso sbagliato', decidiMfa({ ...base, politica: 'tutti', percorso: '/sicurezza-finta' }), 'attiva')
is('politiche note', [politicaValida('admin'), politicaValida('x'), richiesto('admin', false)], [true, false, false])
console.log(fail ? `\n${fail} controlli falliti` : '\nTutti i controlli passano')
if (fail) process.exit(1)
