/* §477 — La sfida LinkedIn: le regole pure. Esegui: npx tsx lib/linkedin.check.ts */
import { createRequire } from 'node:module'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { msDaUrn, meseRoma, meseCorrente, parseCsv, leggiCsvSfida, classifica, ordinaPost, distacco, giorniAllaChiusura, ultimoGiorno, giornoRoma, isMeseSfida, mesiAperti, prorogaFino, chiusuraCaricamenti, COLONNE, type PostSfida } from '@/lib/linkedin'
import { crc32, zipStore } from '@/lib/zip-store'

let fail = 0
const is = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(`${ok ? 'OK ' : 'NO '} ${label.padEnd(64)} ${JSON.stringify(got)}${ok ? '' : `  atteso ${JSON.stringify(want)}`}`)
}

/** Un URN con l'ora che si vuole: i 41 bit alti sono i millisecondi. */
const urnAlle = (iso: string, coda = 123456) => `urn:li:activity:${(BigInt(Date.parse(iso)) << BigInt(22)) + BigInt(coda)}`
const req = createRequire(join(process.cwd(), 'package.json'))
const est = req(join(process.cwd(), 'public', 'estensione-linkedin', 'raccolta.js'))

console.log('\n— La data del post viene dall\'ID —')
{
  const u = urnAlle('2026-10-14T09:30:00Z')
  is('i millisecondi tornano', msDaUrn(u), Date.parse('2026-10-14T09:30:00Z'))
  is('ugcPost vale uguale', msDaUrn(u.replace('activity', 'ugcPost')), Date.parse('2026-10-14T09:30:00Z'))
  is('un testo non è un post', msDaUrn('urn:li:activity:abc'), null)
  is('un ID troppo corto non è un post', msDaUrn('urn:li:activity:12345'), null)
  is('la profilo-URN non è un post', msDaUrn('urn:li:person:7123456789012345678'), null)
}

console.log('\n— Il mese è quello di Roma —')
{
  is('00:30 del 1° ottobre a Roma è ottobre', meseRoma(Date.parse('2026-09-30T22:30:00Z')), '2026-10')
  is('23:30 del 31 ottobre a Roma è ottobre (ora solare)', meseRoma(Date.parse('2026-10-31T22:30:00Z')), '2026-10')
  is('00:30 del 1° novembre a Roma è novembre', meseRoma(Date.parse('2026-10-31T23:30:00Z')), '2026-11')
  is('il mese corrente', meseCorrente(new Date('2026-10-16T10:00:00Z')), '2026-10')
}

console.log('\n— L\'estensione e l\'OS dicono lo stesso mese —')
{
  const casi = ['2026-09-30T22:30:00Z', '2026-10-31T23:30:00Z', '2026-03-29T00:59:00Z', '2027-01-01T00:00:00Z']
  is('stesso URN, stesso mese', casi.map(c => est.meseRoma(est.msDaUrn(urnAlle(c)))), casi.map(c => meseRoma(msDaUrn(urnAlle(c))!)))
  is('stesse colonne del CSV', est.COLONNE_CSV, COLONNE)
}

console.log('\n— L\'estensione legge i numeri —')
{
  is('«1.234 impressioni»', est.contaDa(['1.234 impressioni'], est.PAROLE_SFIDA.impression), 1234)
  is('«1,234 impressions»', est.contaDa(['1,234 impressions'], est.PAROLE_SFIDA.impression), 1234)
  is('«12.345.678 impressioni»', est.contaDa(['12.345.678 impressioni'], est.PAROLE_SFIDA.impression), 12345678)
  is('«1,2K impressions»', est.contaDa(['1,2K impressions'], est.PAROLE_SFIDA.impression), 1200)
  is('«3 mila impressioni»', est.contaDa(['3 mila impressioni'], est.PAROLE_SFIDA.impression), 3000)
  is('spazio insecabile', est.contaDa(['1 234 impressioni'], est.PAROLE_SFIDA.impression), 1234)
  is('«45 reazioni»', est.contaDa(['Consiglia', '45 reazioni'], est.PAROLE_SFIDA.reazioni), 45)
  is('«1 reazione»', est.contaDa(['1 reazione'], est.PAROLE_SFIDA.reazioni), 1)
  is('«12 commenti sul post di …»', est.contaDa(['12 commenti sul post di Mario Rossi'], est.PAROLE_SFIDA.commenti), 12)
  is('«Commenta» senza numero non è un conteggio', est.contaDa(['Commenta', 'Diffondi'], est.PAROLE_SFIDA.commenti), null)
  is('i commenti non si prendono dalle reazioni', est.contaDa(['45 reazioni', '3 commenti'], est.PAROLE_SFIDA.commenti), 3)
  is('«3 diffusioni»', est.contaDa(['12 commenti • 3 diffusioni'], est.PAROLE_SFIDA.diffusioni), 3)
  is('«Mario Rossi e altri 44» = 45', est.reazioniDa('Mario Rossi e altri 44'), 45)
  is('«Anna and 9 others» = 10', est.reazioniDa('Anna and 9 others'), 10)
  is('«45» = 45', est.reazioniDa('45'), 45)
  is('niente numero → null', est.numeroDa('Consiglia'), null)
  is('«Claudia Amodei e 78 altre persone» = 79', est.reazioniDa('Claudia Amodei e 78 altre persone'), 79)
  is('«Tu e altri 5» = 6', est.altriDa('Tu e altri 5'), 6)
  is('un nome senza altri non è un conteggio', est.altriDa('Claudia Amodei'), null)
}

console.log('\n— Le reazioni senza parola, sulla riga dei commenti —')
{
  is('«18 · 3 commenti · 1 diffusione post» → 18', est.numeroNudo('18\n3 commenti · 1 diffusione post'), 18)
  is('sulla stessa riga: «18 3 commenti»', est.numeroNudo('18 3 commenti'), 18)
  is('«Claudia Amodei e 78 altre persone 18 commenti» → 79', est.numeroNudo('Claudia Amodei e 78 altre persone\n18 commenti'), 79)
  is('solo commenti: niente reazioni', est.numeroNudo('3 commenti · 1 diffusione post'), null)
  is('le impression non sono reazioni', est.numeroNudo('1.207 impressioni'), null)
  is('«1s» non è un numero', est.numeroNudo('Michele • 1s •'), null)
  is('«1.204» con il punto', est.numeroNudo('1.204\n12 commenti'), 1204)
  is('le icone delle reazioni si riconoscono', ['like', 'PRAISE', 'Consiglia', 'empathy', 'Michele Cristallo'].map(n => est.ICONE_REAZIONI.test(n)), [true, true, true, true, false])
}

console.log('\n— L\'intervallo della finestrella —')
{
  const ora = Date.parse('2026-10-16T10:00:00Z')
  is('di default: dal 1° del mese a oggi', est.intervalloDi({}, ora), { dal: '2026-10-01', al: '2026-10-16' })
  is('quello scelto', est.intervalloDi({ dal: '2026-10-03', al: '2026-10-09' }, ora), { dal: '2026-10-03', al: '2026-10-09' })
  is('al rovescio si raddrizza', est.intervalloDi({ dal: '2026-10-09', al: '2026-10-03' }, ora), { dal: '2026-10-03', al: '2026-10-09' })
  is('una data storta vale il default', est.intervalloDi({ dal: 'ieri', al: '2026-10-09' }, ora), { dal: '2026-10-01', al: '2026-10-09' })
  is('il giorno è quello di Roma', est.giornoRoma(Date.parse('2026-09-30T22:30:00Z')), '2026-10-01')
}

console.log('\n— Il CSV dell\'estensione lo legge l\'OS —')
const ORA = new Date('2026-10-16T10:00:00Z')
{
  const ott = urnAlle('2026-10-03T08:00:00Z')
  const set = urnAlle('2026-09-28T08:00:00Z')
  const csv = est.csvDi([
    { post_urn: ott, url: `https://www.linkedin.com/feed/update/${ott}/`, reazioni: 45, commenti: 12, diffusioni: 3, impression: 1234, testo: 'Ciao, "mondo"\nseconda riga' },
    { post_urn: set, url: '', reazioni: 1, commenti: 0, diffusioni: 0, impression: null, testo: '=SOMMA(A1)' },
  ])
  is('il BOM c\'è (Excel legge gli accenti)', csv.charCodeAt(0), 0xfeff)
  const letto = leggiCsvSfida(csv, '2026-10', ORA)
  is('legge il file', letto.ok, true)
  if (letto.ok) {
    is('entra solo il post di ottobre', letto.righe.map(r => r.post_urn), [ott])
    is('settembre è un altro mese', letto.fuoriMese, 1)
    is('virgolette e a capo nel testo', letto.righe[0].testo, 'Ciao, "mondo" seconda riga')
    is('i numeri', [letto.righe[0].reazioni, letto.righe[0].commenti, letto.righe[0].diffusioni, letto.righe[0].impression], [45, 12, 3, 1234])
    is('la data viene dall\'ID, non dal file', letto.righe[0].published_at, '2026-10-03T08:00:00.000Z')
    is('il mese', letto.righe[0].mese, '2026-10')
  }
  const formula = leggiCsvSfida(est.csvDi([{ post_urn: ott, url: '', reazioni: 0, commenti: 0, diffusioni: 0, impression: 5, testo: '=SOMMA(A1)' }]), '2026-10', ORA)
  is('l\'apostrofo anti-formula si toglie', formula.ok && formula.righe[0].testo, '=SOMMA(A1)')
  is('un url vuoto si ricostruisce', formula.ok && formula.righe[0].url, `https://www.linkedin.com/feed/update/${ott}/`)
}

console.log('\n— Un numero che manca non diventa zero —')
{
  const u = urnAlle('2026-10-05T08:00:00Z')
  const csv = `post_urn,url,reazioni,commenti,diffusioni,impression,testo\n${u},,7,2,,,ciao\n`
  const l = leggiCsvSfida(csv, '2026-10', ORA)
  is('impression vuota → null', l.ok && l.righe[0].impression, null)
  is('diffusioni vuote → null', l.ok && l.righe[0].diffusioni, null)
  const senza = leggiCsvSfida(`post_urn,reazioni,commenti,impression\n${u},,2,10\n`, '2026-10', ORA)
  is('senza reazioni la riga si scarta', senza.ok && [senza.righe.length, senza.scartate.length], [0, 1])
  const neg = leggiCsvSfida(`post_urn,reazioni,commenti,impression\n${u},-3,2,10\n`, '2026-10', ORA)
  is('un negativo non è un conteggio', neg.ok && [neg.righe.length, neg.scartate.length], [0, 1])
  const dec = leggiCsvSfida(`post_urn,reazioni,commenti,impression\n${u},1.5,2,10\n`, '2026-10', ORA)
  is('un decimale non è un conteggio', dec.ok && dec.righe.length, 0)
}

console.log('\n— File che non sono il CSV —')
{
  is('vuoto', leggiCsvSfida('', '2026-10', ORA).ok, false)
  is('colonne sbagliate', leggiCsvSfida('nome,cognome\nMario,Rossi\n', '2026-10', ORA).ok, false)
  const u = urnAlle('2026-10-05T08:00:00Z')
  const doppio = leggiCsvSfida(`post_urn,reazioni,commenti,impression\n${u},1,1,10\n${u},2,1,20\n`, '2026-10', ORA)
  is('lo stesso post due volte: vale l\'ultima riga', doppio.ok && doppio.righe.map(r => r.reazioni), [2])
  is('punto e virgola: colonne mancanti', leggiCsvSfida(`post_urn;reazioni;commenti;impression\n${u};1;1;10\n`, '2026-10', ORA).ok, false)
  is('CRLF', parseCsv('a,b\r\n1,2\r\n'), [['a', 'b'], ['1', '2']])
}

console.log('\n— La classifica —')
{
  const p = (profile_id: string, autore: string, reazioni: number, commenti: number, impression: number | null, updated_at = '2026-10-10T10:00:00Z'): PostSfida =>
    ({ post_urn: `${profile_id}${reazioni}${impression}`, url: '', published_at: '2026-10-05T10:00:00Z', testo: '', reazioni, commenti, diffusioni: 0, impression, updated_at, profile_id, autore })
  const posts = [p('a', 'Anna', 10, 1, 1000), p('a', 'Anna', 5, 0, 500, '2026-10-12T10:00:00Z'), p('b', 'Bruno', 40, 3, 900), p('c', 'Carla', 2, 0, null)]
  const imp = classifica(posts, 'impression')
  is('per impression', imp.map(r => r.autore), ['Anna', 'Bruno', 'Carla'])
  is('i totali di Anna', [imp[0].post, imp[0].reazioni, imp[0].commenti, imp[0].impression], [2, 15, 1, 1500])
  is('l\'ultimo caricamento è il più recente', imp[0].ultimoCaricamento, '2026-10-12T10:00:00Z')
  is('impression mancanti: parziali, non zero', [imp[2].impressionParziali, imp[2].impression], [true, 0])
  is('per reazioni', classifica(posts, 'reazioni').map(r => r.autore), ['Bruno', 'Anna', 'Carla'])
  is('i post senza impression vanno in fondo', ordinaPost(posts, 'impression').map(x => x.impression), [1000, 900, 500, null])
  is('il primo vede il vantaggio sul secondo', distacco(imp, 0, 'impression'), { tipo: 'vantaggio', su: 'Bruno', di: 600 })
  is('il secondo vede quanto manca per il sorpasso', distacco(imp, 1, 'impression'), { tipo: 'insegue', chi: 'Anna', di: 601 })
  is('da soli non c\'è distacco', distacco(imp.slice(0, 1), 0, 'impression'), { tipo: 'solo' })
}

console.log('\n— Il CSV va sul mese aperto nella pagina, il mese finito fino al 15 (§572) —')
{
  const ott = urnAlle('2026-10-20T08:00:00Z')
  const nov = urnAlle('2026-11-02T08:00:00Z')
  const dic = urnAlle('2026-12-03T08:00:00Z')
  // le 00:30 del 1° dicembre a Roma: è un post di dicembre
  const confine = urnAlle('2026-11-30T23:30:00Z')
  const csv = est.csvDi([ott, nov, dic, confine].map(u => ({ post_urn: u, url: '', reazioni: 1, commenti: 0, diffusioni: 0, impression: 10, testo: '' })))
  const il9 = new Date('2026-12-09T10:00:00Z')
  const nov9 = leggiCsvSfida(csv, '2026-11', il9)
  is('il 9 dicembre, su novembre, entra solo novembre', nov9.ok && nov9.righe.map(r => r.post_urn), [nov])
  is('gli altri mesi si contano e si ignorano', nov9.ok && nov9.fuoriMese, 3)
  const dic9 = leggiCsvSfida(csv, '2026-12', il9)
  is('su dicembre entra dicembre, confine di Roma compreso', dic9.ok && dic9.righe.map(r => r.post_urn).sort(), [dic, confine].sort())
  is('il 9 dicembre ottobre è chiuso', leggiCsvSfida(csv, '2026-10', il9).ok, false)
  is('alle 23:30 del 15 dicembre a Roma novembre entra ancora', leggiCsvSfida(csv, '2026-11', new Date('2026-12-15T22:30:00Z')).ok, true)
  is('alle 00:30 del 16 dicembre a Roma novembre è chiuso', leggiCsvSfida(csv, '2026-11', new Date('2026-12-15T23:30:00Z')).ok, false)
  is('un mese non ancora cominciato no', leggiCsvSfida(csv, '2027-01', il9).ok, false)
  is('alle 00:30 del 1° dicembre a Roma dicembre è cominciato', leggiCsvSfida(csv, '2026-12', new Date('2026-11-30T23:30:00Z')).ok, true)
  is('alle 23:30 del 30 novembre a Roma no', leggiCsvSfida(csv, '2026-12', new Date('2026-11-30T22:30:00Z')).ok, false)
  is('un mese scritto male non passa', [leggiCsvSfida(csv, 'novembre', il9).ok, leggiCsvSfida(csv, '2026-13', il9).ok], [false, false])
  is('il formato del mese', [isMeseSfida('2026-11'), isMeseSfida('2026-1'), isMeseSfida(null)], [true, false, false])
  is('a gennaio il mese prima è dicembre dell\'anno prima', mesiAperti(new Date('2027-01-05T10:00:00Z')), ['2027-01', '2026-12'])
  is('il 16 del mese è aperto solo quello', mesiAperti(new Date('2026-10-16T10:00:00Z')), ['2026-10'])
  is('novembre, il 9 dicembre: si carica fino al 15', prorogaFino('2026-11', '2026-12-09'), '2026-12-15')
  is('novembre, il 16 dicembre: chiuso', prorogaFino('2026-11', '2026-12-16'), null)
  is('il mese in corso non è in proroga', prorogaFino('2026-12', '2026-12-09'), null)
  is('ottobre, il 9 dicembre: chiuso', prorogaFino('2026-10', '2026-12-09'), null)
  is('dicembre chiude il 15 gennaio', chiusuraCaricamenti('2026-12'), '2027-01-15')
}

console.log('\n— Il conto alla rovescia —')
{
  is('16 ottobre: mancano 15 giorni', giorniAllaChiusura('2026-10', '2026-10-16'), 15)
  is('31 ottobre: è l\'ultimo giorno', giorniAllaChiusura('2026-10', '2026-10-31'), 0)
  is('febbraio 2028 è bisestile', giorniAllaChiusura('2028-02', '2028-02-01'), 28)
  is('un mese chiuso non ha conto alla rovescia', giorniAllaChiusura('2026-09', '2026-10-16'), null)
  is('l\'ultimo giorno di settembre', ultimoGiorno('2026-09'), '2026-09-30')
  is('il giorno di Roma', giornoRoma(new Date('2026-09-30T22:30:00Z')), '2026-10-01')
}

console.log('\n— La migration e il codice parlano delle stesse colonne —')
{
  const dir = join(process.cwd(), 'supabase', 'migrations')
  const file = readdirSync(dir).find(f => /^(\d+|XXX)_sfida_linkedin\.sql$/.test(f))
  is('la migration esiste', !!file, true)
  const sql = file ? readFileSync(join(dir, file), 'utf8') : ''
  is('ogni colonna del CSV è una colonna della tabella', COLONNE.filter(c => !new RegExp(`^\\s+${c} `, 'm').test(sql)), [])
  is('nessuna policy di scrittura dal browser', /FOR (INSERT|UPDATE|DELETE|ALL)/.test(sql), false)
}

console.log('\n— Lo zip dell\'estensione —')
{
  is('crc32 di «123456789»', crc32(new TextEncoder().encode('123456789')).toString(16), 'cbf43926')
  const z = zipStore([{ name: 'a/x.txt', data: new TextEncoder().encode('ciao') }, { name: 'a/y.txt', data: new Uint8Array(0) }])
  const v = new DataView(z.buffer)
  is('comincia con un file locale', v.getUint32(0, true).toString(16), '4034b50')
  const fine = z.length - 22
  is('finisce con la directory centrale', v.getUint32(fine, true).toString(16), '6054b50')
  is('due voci', v.getUint16(fine + 10, true), 2)
  is('la directory centrale è dove dice', v.getUint32(z.length - 22 + 16, true) + v.getUint32(fine + 12, true), fine)
  const files = readdirSync(join(process.cwd(), 'public', 'estensione-linkedin')).sort()
  is('l\'estensione ha i suoi file', files, ['background.js', 'manifest.json', 'popup.html', 'popup.js', 'raccolta.js'])
  const manifest = JSON.parse(readFileSync(join(process.cwd(), 'public', 'estensione-linkedin', 'manifest.json'), 'utf8'))
  is('manifest V3, solo linkedin.com, con la finestrella', [manifest.manifest_version, manifest.host_permissions, manifest.action.default_popup], [3, ['https://www.linkedin.com/*'], 'popup.html'])
}

console.log(fail ? `\n${fail} controlli falliti.` : '\nTutti i controlli passano.')
process.exit(fail ? 1 : 0)
