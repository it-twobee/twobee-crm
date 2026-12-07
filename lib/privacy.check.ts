/* §524 — informativa e consensi. Esegui: npx tsx lib/privacy.check.ts */
import { DATI_VUOTI, consensiMancanti, consensiValidi, generaBozza, problemiDati, type DatiPrivacy } from './privacy'

let fail = 0
const is = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(`${ok ? 'OK ' : 'NO '} ${label.padEnd(58)} ${JSON.stringify(got)}${ok ? '' : `  atteso ${JSON.stringify(want)}`}`)
}
const d: DatiPrivacy = { ...DATI_VUOTI, ragioneSociale: 'Esempio S.r.l.', partitaIva: '01234567890', indirizzo: 'Via Roma 1, 00100 Roma', emailPrivacy: 'privacy@esempio.it' }
is('i dati vuoti dicono cosa manca', problemiDati(DATI_VUOTI).length, 4)
is('la bozza separa presa visione e consenso, e non chiede consenso per il lavoro', [generaBozza(d).informativa.includes('presa visione, non un consenso'), generaBozza(d).informativa.includes('non dipende da un consenso')], [true, true])
is('la bozza tutela le assenze e non fa dell\'utilizzo una produttività', [generaBozza(d).informativa.includes('senza indicarne il motivo'), generaBozza(d).informativa.includes('non sono una misura della produttività')], [true, true])
is('i tempi di conservazione sono per categoria', generaBozza({ ...d, conservazioneMesi: 18, conservazioneUsoMesi: 6 }).informativa.includes('accesso e di sicurezza: 18 mesi') && generaBozza({ ...d, conservazioneMesi: 18, conservazioneUsoMesi: 6 }).informativa.includes('utilizzo del gestionale: 6 mesi'), true)
is('senza monitoraggio non si parla di utilizzo', generaBozza({ ...d, monitoraUso: false }).informativa.includes('Utilizzo del gestionale'), false)
is('i dati completi non hanno problemi', problemiDati(d), [])
is('partita IVA sbagliata', problemiDati({ ...d, partitaIva: '123' }), ['la partita IVA (11 cifre)'])
const b = generaBozza(d)
is('la bozza nomina titolare, contatto e Garante', [b.informativa.includes('Esempio S.r.l.'), b.informativa.includes('privacy@esempio.it'), b.informativa.includes('Garante')], [true, true, true])
is('senza Google e AI non se ne parla', (() => { const x = generaBozza({ ...d, usaGoogle: false, usaAi: false }); return [x.informativa.includes('Google'), x.informativa.includes('intelligenza artificiale'), x.consensi.length] })(), [false, false, 1])
is('il consenso all\'informativa è obbligatorio, gli altri no', b.consensi.map(c => [c.key, c.obbligatorio]), [['privacy', true], ['google', false], ['ai', false]])
is('senza spunta obbligatoria manca', consensiMancanti(b.consensi, ['google']), ['privacy'])
is('con la spunta obbligatoria passa', consensiMancanti(b.consensi, ['privacy']), [])
is('consensi validi e chiavi uniche', [consensiValidi(b.consensi), consensiValidi([...b.consensi, b.consensi[0]]), consensiValidi('x')], [true, false, false])
is('un consenso lungo (oltre 400 caratteri) è valido', consensiValidi([{ key: 'ai', label: 'x'.repeat(600), obbligatorio: false }]), true)
is('ma non oltre 1200', consensiValidi([{ key: 'ai', label: 'x'.repeat(1300), obbligatorio: false }]), false)
console.log(fail ? `\n${fail} controlli falliti` : '\nTutti i controlli passano')
if (fail) process.exit(1)
