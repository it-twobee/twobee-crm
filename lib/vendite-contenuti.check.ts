import assert from 'node:assert/strict'
import { PERCORSI, AREE, PERCORSO_CLIENTE, IMBUTO, GLOSSARIO, SETTORI, PITCH } from './vendite-contenuti'

let n = 0
const ok = (c: boolean, m: string) => { n++; if (!c) { console.error('FAIL', m); process.exit(1) } }

const tutti = Object.values(PERCORSI)
ok(tutti.length === 2 && tutti.map(p => p.tipo).sort().join() === 'digital,growth', 'due percorsi: growth e digital')
const ids = tutti.flatMap(p => [...p.obiezioni.map(o => o.id), ...p.gruppi.map(g => g.id), ...p.painPoint.map(x => x.id)])
ok(new Set(ids).size === ids.length, 'gli id sono unici')
for (const p of tutti) {
  ok(p.obiezioni.length >= 10, `${p.tipo}: almeno dieci obiezioni`)
  ok(p.painPoint.length >= 6 && p.painPoint.every(x => x.titolo && x.come.length > 20 && x.conseguenza.length > 20 && x.domanda.endsWith('?')), `${p.tipo}: pain point completi`)
  ok(p.audit.cosaE.includes('proposta') && p.audit.come.length >= 4 && p.audit.frase.length > 60 && /budget/i.test(p.audit.seChiedonoCosti), `${p.tipo}: l'audit gratuito è spiegato, con la risposta sui costi`)
  ok(p.obiezioni.every(o => !/cost|prezzo|euro|soldi|sconto|caro|budget/i.test(o.frase)), `${p.tipo}: nessuna obiezione sui soldi (non si arriva a parlarne nella prima chiamata)`)
  ok(p.gruppi.length >= 4 && p.gruppi.every(g => g.domande.length >= 3 && g.scopo.length > 20), `${p.tipo}: gruppi di domande completi`)
  ok(p.obiezioni.every(o => o.frase && o.sotto.length > 20 && o.risposta.length > 40 && o.domanda.endsWith('?')), `${p.tipo}: ogni obiezione ha frase, lettura, risposta e domanda`)
  ok(p.gruppi.every(g => g.domande.every(d => d.endsWith('?') || d.endsWith('.'))), `${p.tipo}: domande scritte per intero`)
}
ok(AREE.length === 3 && AREE.every(a => a.servizi.length >= 2 && a.esempio.length > 40), 'tre aree con esempio e servizi')
ok(PERCORSO_CLIENTE.map(p => p.n).join() === '1,2,3,4,5', 'cinque passi in ordine')
ok(IMBUTO.length === 5 && GLOSSARIO.length >= 8 && SETTORI.length >= 5, 'imbuto, glossario e settori')

/* nessuna promessa di risultato, di prezzo o di tempo scritta nei contenuti */
const testo = JSON.stringify([PERCORSI, AREE, PERCORSO_CLIENTE, IMBUTO, GLOSSARIO, SETTORI, PITCH]).toLowerCase()
ok(!/\b\d+\s?(€|euro)\b/.test(testo.replace(/\bqualche migliaio di euro\b/g, '')), 'nessun prezzo scritto')
ok(!/garantiam|garantito il|100%|in \d+ (giorni|settimane)/.test(testo), 'nessuna garanzia né tempo promesso')
ok(!/agenzi/.test(testo), 'la parola «agenzia» non si usa nei contenuti (§359)')
ok(/passepartout/i.test(JSON.stringify(PERCORSI.digital.gruppi)) && /formazione/i.test(JSON.stringify(PERCORSI.digital)), 'digital: chiede del CRM (Passepartout) e parla di formazione continuativa')
ok(/margin/i.test(JSON.stringify(PERCORSI.growth)) && /follower/i.test(JSON.stringify(PERCORSI.growth.obiezioni)), 'growth: parte dai margini e dice che like e follower non pagano gli stipendi')
console.log(`Tutti i controlli passano (${n})`)
