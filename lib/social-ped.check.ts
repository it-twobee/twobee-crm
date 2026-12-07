/* §508 — le regole del PED mensile. Esegui: npx tsx lib/social-ped.check.ts */
import { readFileSync, readdirSync } from 'node:fs'
import { coarseRole, sezioneUnica, isPortalAccount } from './permissions'
import { salesAccess } from './sales'
import {
  PED_FLUSSO, PED_STATI, PDF_MAX_BYTES, problemiPunti, azioniDisponibili, briefMancante, capacitaDi, giornoValido, linkCanva,
  meseValido, nomeBrand, puoConsegnare, puoVedere, rifiutaPdf,
} from './social-ped'

let fail = 0
const is = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(`${ok ? 'OK ' : 'NO '} ${label.padEnd(60)} ${JSON.stringify(got)}${ok ? '' : `  atteso ${JSON.stringify(want)}`}`)
}
const rifiuta = (v: string) => { try { linkCanva(v); return false } catch { return true } }

is('Canva valido', linkCanva(' https://www.canva.com/design/ABC/view '), 'https://www.canva.com/design/ABC/view')
is('Canva con la lingua: si toglie', linkCanva('https://www.canva.com/it_it/design/ABC/edit?utm=1'), 'https://www.canva.com/design/ABC/edit?utm=1')
for (const v of ['http://www.canva.com/design/A', 'https://canva.com.evil.it/design/A', 'https://evilcanva.com/design/A',
  'https://u:p@www.canva.com/design/A', 'https://www.canva.com:8443/design/A', 'https://www.canva.com/brand/A', 'javascript:alert(1)', '']) {
  is(`rifiutato: ${v || '(vuoto)'}`, rifiuta(v), true)
}
is('PDF valido', rifiutaPdf({ name: 'PED.pdf', size: 10, testa: '%PDF-' }), null)
is('PDF vuoto', !!rifiutaPdf({ name: 'PED.pdf', size: 0 }), true)
is('oltre 25 MB', !!rifiutaPdf({ name: 'PED.pdf', size: PDF_MAX_BYTES + 1 }), true)
is('estensione sbagliata', !!rifiutaPdf({ name: 'PED.docx', size: 10 }), true)
is('firma falsa', !!rifiutaPdf({ name: 'PED.pdf', size: 10, testa: 'PK\u0003\u0004' }), true)
is('mese', [meseValido('2026-12'), meseValido('2026-13'), meseValido('dic')], [true, false, false])
is('giorno vero', [giornoValido('2026-12-04'), giornoValido('2026-02-30')], [true, false])

const smm = capacitaDi({ role: 'team', app_role: 'junior' })
const manager = capacitaDi({ role: 'team', app_role: 'manager' })
const admin = capacitaDi({ role: 'admin', app_role: 'admin' })
is('manager gestisce ma non è direzione', [manager.gestione, manager.direzione], [true, false])
is('admin è direzione', admin.direzione, true)
is('SMM assegnata vede', puoVedere(smm, 'a', 'a'), true)
is('altra SMM non vede', puoVedere(smm, 'b', 'a'), false)
is('cliente non assegnato: solo gestione', [puoVedere(smm, 'a', null), puoVedere(manager, 'm', null)], [false, true])
is('viewer non consegna', puoConsegnare(capacitaDi({ role: 'team', app_role: 'viewer' }), 'a', 'a'), false)
is('SMM: dalla bozza invia', azioniDisponibili('bozza', smm, true), ['invia'])
is('SMM non approva', azioniDisponibili('in_revisione', smm, true), [])
is('da modifiche non si reinvia identico', azioniDisponibili('modifiche', smm, true), [])
is('gestione in revisione', azioniDisponibili('in_revisione', manager, false), ['approva', 'modifiche'])
is('invio solo dopo approvazione', azioniDisponibili('approvato', manager, false), ['invio_cliente', 'modifiche'])
is('decisione cliente solo in attesa', azioniDisponibili('cliente', manager, false), ['approva_cliente', 'modifiche'])
is('brief incompleto', briefMancante({ obiettivo: 'Aumentare le richieste' }).length, 4)
is('brainstorming: lo chiude chi coordina', [azioniDisponibili('brainstorming', manager, false), azioniDisponibili('brainstorming', smm, true)], [['brainstorming'], []])
is('il flusso ha cinque colonne e copre ogni stato', [PED_FLUSSO.length, PED_STATI.filter(s => !PED_FLUSSO.some(c => c.stati.includes(s)))], [5, []])
is('punto senza indicazione', !!problemiPunti([{ numero: '3', titolo: 'Reel', testo: ' ' }]), true)
is('sperimentale solo al super admin', [capacitaDi({ role: 'admin', app_role: 'super_admin' }).sperimentale, admin.sperimentale], [true, false])
is('brand da progetto', nomeBrand('Sartoria Condotti · Marketing · Social Media Management · Condotti & Co', 'Sartoria Condotti'), 'Condotti & Co')
is('brand senza coda', nomeBrand('Visionark (Costruisci & Arreda) · Marketing · Social Media Management', 'Visionark'), 'Visionark')

const esterna = { role: 'guest', app_role: 'smm' }
is('solo Social: né staff né direzione', capacitaDi(esterna), { gestione: false, direzione: false, sola_lettura: false, sperimentale: false })
is('solo Social: per la RLS è guest', coarseRole('smm'), 'guest')
is('solo Social: la sua casa', [sezioneUnica('smm'), sezioneUnica('commerciale'), sezioneUnica('manager')], ['/smm', '/vendite', null])
is('solo Social: niente commerciale', salesAccess('smm', true, true, true), null)
is('solo Social: non riceve le task', isPortalAccount(esterna), true)
const accesso = readdirSync('supabase/migrations').find(f => f.endsWith('_accesso_smm.sql'))
const sqlSmm = accesso ? readFileSync(`supabase/migrations/${accesso}`, 'utf8') : ''
is('la migration dell’accesso chiude le altre tabelle', ['smm_fuori', 'AS RESTRICTIVE', 'storage.objects', "'smm'"].filter(x => !sqlSmm.includes(x)), [])

/* il database dice le stesse cose: stati uguali, tabelle chiuse al browser */
const file = readdirSync('supabase/migrations').find(f => f.endsWith('_social_ped.sql'))
const flusso = readdirSync('supabase/migrations').find(f => f.endsWith('_social_flusso.sql'))
const regole = readdirSync('supabase/migrations').find(f => f.endsWith('_social_regole.sql'))
const sql = [file, flusso, regole].map(f => f ? readFileSync(`supabase/migrations/${f}`, 'utf8') : '').join('\n')
is('la migration c’è', !!file, true)
is('stati uguali in SQL', PED_STATI.filter(s => !sql.includes(`'${s}'`)), [])
const tabelle = Array.from(sql.matchAll(/CREATE TABLE IF NOT EXISTS public\.(social_\w+)/g)).map(m => m[1])
is('ogni tabella ha RLS', tabelle.filter(t => !sql.includes(`'${t}'`)), [])
is('niente grant ad authenticated', /GRANT [^;]*TO[^;]*\b(authenticated|anon)\b/.test(sql), false)
is('limite PDF uguale', sql.includes(String(PDF_MAX_BYTES)), true)

console.log(fail ? `\n${fail} controlli falliti` : '\nTutti i controlli passano')
if (fail) process.exit(1)
