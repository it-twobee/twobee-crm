/**
 * §524 — informativa e consensi: dalla bozza generata dai dati dell'azienda,
 * alla versione pubblicata che ognuno accetta al primo accesso.
 *
 * Il generatore scrive una **bozza** su un'impalcatura di informativa ex art. 13
 * del Regolamento (UE) 2016/679. Non è una consulenza legale: il testo va fatto
 * rivedere a chi segue la privacy dell'azienda prima di pubblicarlo, e la pagina
 * lo dice. Il monitoraggio dell'uso del tool (Utilizzo, presenza) tocca anche
 * l'art. 4 dello Statuto dei lavoratori: è un punto da portare al consulente.
 *
 * Gate: `npx tsx lib/privacy.check.ts`.
 */
export type DatiPrivacy = {
  ragioneSociale: string
  partitaIva: string
  indirizzo: string
  emailPrivacy: string
  dpo: string
  conservazioneMesi: number
  /** §529 — i dati di utilizzo hanno un tempo loro, più breve: non sono una misura di produttività */
  conservazioneUsoMesi: number
  usaGoogle: boolean
  usaAi: boolean
  monitoraUso: boolean
  doppioCodice: boolean
}

export type Consenso = { key: string; label: string; obbligatorio: boolean }

export const DATI_VUOTI: DatiPrivacy = {
  ragioneSociale: '', partitaIva: '', indirizzo: '', emailPrivacy: '', dpo: '', conservazioneMesi: 24, conservazioneUsoMesi: 12,
  usaGoogle: true, usaAi: true, monitoraUso: true, doppioCodice: false,
}

export function problemiDati(d: DatiPrivacy): string[] {
  const out: string[] = []
  if (d.ragioneSociale.trim().length < 2) out.push('la ragione sociale')
  if (!/^\d{11}$/.test(d.partitaIva.replace(/\s/g, ''))) out.push('la partita IVA (11 cifre)')
  if (d.indirizzo.trim().length < 8) out.push('la sede')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.emailPrivacy.trim())) out.push('l’email per la privacy')
  if (!Number.isInteger(d.conservazioneMesi) || d.conservazioneMesi < 1 || d.conservazioneMesi > 120) out.push('i mesi di conservazione degli accessi (1–120)')
  if (!Number.isInteger(d.conservazioneUsoMesi ?? 12) || (d.conservazioneUsoMesi ?? 12) < 1 || (d.conservazioneUsoMesi ?? 12) > 120) out.push('i mesi di conservazione dell’utilizzo (1–120)')
  return out
}

export function generaBozza(d: DatiPrivacy): { informativa: string; consensi: Consenso[] } {
  const titolare = `${d.ragioneSociale.trim()}, P. IVA ${d.partitaIva.replace(/\s/g, '')}, con sede in ${d.indirizzo.trim()}`
  const fornitori = [
    'Supabase (database, autenticazione e archivio dei dati del gestionale)',
    'il fornitore dell’infrastruttura su cui gira l’applicazione (server virtuale)',
    ...(d.usaGoogle ? ['Google (calendario, solo se colleghi il tuo account)'] : []),
    ...(d.usaAi ? ['i fornitori di modelli di intelligenza artificiale usati dall’assistente integrato'] : []),
  ]
  const finalita = [
    'gestire il tuo accesso e le tue credenziali, e proteggere il sistema da accessi non autorizzati;',
    'permetterti di lavorare con il gestionale: assegnazione di attività, progetti, clienti, richieste di ferie e permessi, documenti e buste paga;',
    'adempiere agli obblighi di legge connessi al rapporto di lavoro o di collaborazione;',
    ...(d.monitoraUso ? ['rilevare in forma aggregata l’uso del gestionale (accessi, tempo di utilizzo) per verificarne il funzionamento e la sicurezza;'] : []),
    ...(d.usaGoogle ? ['sincronizzare gli eventi del tuo calendario Google, se scegli di collegarlo;'] : []),
    ...(d.usaAi ? ['fornirti l’assistente integrato, che elabora i testi e i dati che gli sottoponi per rispondere alle tue richieste;'] : []),
  ]
  const facoltativi = [...(d.usaGoogle ? ['calendario Google'] : []), ...(d.usaAi ? ['assistente AI'] : [])]
  const informativa = `INFORMATIVA SUL TRATTAMENTO DEI DATI PERSONALI
(art. 13 del Regolamento (UE) 2016/679 — «GDPR»)

1. Titolare del trattamento
${titolare}. Per qualsiasi richiesta sul trattamento dei tuoi dati puoi scrivere a ${d.emailPrivacy.trim()}.${d.dpo.trim() ? `\nResponsabile della protezione dei dati (DPO): ${d.dpo.trim()}.` : ''}

2. Quali dati trattiamo
Dati identificativi e di contatto (nome, cognome, email, telefono, foto), dati di lavoro (ruolo, area, attività assegnate, richieste di assenza, documenti e buste paga), dati tecnici di accesso (credenziali in forma protetta, indirizzi e orari di accesso${d.doppioCodice ? ', fattore di autenticazione a due passaggi' : ''}).

3. Perché li trattiamo e su quale base
${finalita.map(f => `• ${f}`).join('\n')}
Le basi giuridiche sono l’esecuzione del rapporto di lavoro o di collaborazione (art. 6.1.b), gli obblighi di legge (art. 6.1.c), il legittimo interesse alla sicurezza del sistema (art. 6.1.f) e, dove indicato, il tuo consenso (art. 6.1.a), che puoi revocare in ogni momento senza effetti sul passato.

4. A chi comunichiamo i dati
Ai fornitori che trattano i dati per nostro conto come responsabili del trattamento: ${fornitori.join('; ')}. I tuoi dati non sono diffusi né venduti. Alcuni fornitori possono trattare dati fuori dallo Spazio Economico Europeo: in tal caso il trasferimento avviene con le garanzie previste dal GDPR (decisioni di adeguatezza o clausole contrattuali standard).

5. Per quanto tempo li conserviamo
Ogni categoria ha il suo tempo:
• dati del rapporto di lavoro o di collaborazione (anagrafica, ruolo, attività assegnate): per la durata del rapporto e per i termini di legge successivi;
• buste paga, documenti e dati richiesti da obblighi di legge: per i tempi che la legge impone;
• dati tecnici di accesso e di sicurezza: ${d.conservazioneMesi} mesi;${d.monitoraUso ? `\n• dati aggregati di utilizzo del gestionale: ${d.conservazioneUsoMesi ?? 12} mesi;` : ''}
• registro delle accettazioni di questa informativa: per tutta la durata del rapporto e per i termini di prescrizione.

6. Assenze e dati sulla salute
Le richieste di ferie, permessi e malattia sono visibili solo a chi deve decidere e al tuo riporto gerarchico. Nei calendari condivisi e nelle notifiche un’assenza compare come «Assenza», senza indicarne il motivo: anche una semplice indicazione di malattia può rivelare dati sulla salute e non viene mostrata ai colleghi.${d.monitoraUso ? `

7. Utilizzo del gestionale
Rileviamo in forma aggregata quando e quanto il gestionale è usato, per verificarne il funzionamento e la sicurezza. Questi dati non sono una misura della produttività individuale e non sono usati per valutare le prestazioni. Le rilevazioni che consentono di ricostruire l’attività dei lavoratori sono soggette alla disciplina sui controlli a distanza (art. 4 L. 300/1970).` : ''}

8. I tuoi diritti
Puoi chiedere l’accesso ai dati, la rettifica, la cancellazione, la limitazione, la portabilità, e opporti al trattamento (artt. 15–22 GDPR) scrivendo a ${d.emailPrivacy.trim()}. Hai diritto di proporre reclamo al Garante per la protezione dei dati personali (www.garanteprivacy.it).

9. Natura del conferimento
Il conferimento dei dati necessari all’accesso e al lavoro nel gestionale è obbligatorio: senza non è possibile usarlo, e non dipende da un consenso. Alla prima apertura ti chiediamo di confermare di aver letto questa informativa — è una presa visione, non un consenso. ${facoltativi.length ? `I consensi facoltativi (${facoltativi.join(', ')}) non condizionano l’accesso e puoi revocarli in ogni momento.` : ''}`
  const consensi: Consenso[] = [
    { key: 'privacy', label: 'Dichiaro di aver preso visione dell’informativa sul trattamento dei dati personali.', obbligatorio: true },
    ...(d.usaGoogle ? [{ key: 'google', label: 'Acconsento a collegare il mio calendario Google e a sincronizzarne gli eventi.', obbligatorio: false }] : []),
    ...(d.usaAi ? [{ key: 'ai', label: 'Acconsento a che l’assistente integrato elabori i testi e i dati che gli sottopongo.', obbligatorio: false }] : []),
  ]
  return { informativa, consensi }
}

/** i consensi obbligatori che non sono stati spuntati */
export const consensiMancanti = (voci: Consenso[], accettati: string[]) =>
  voci.filter(v => v.obbligatorio && !accettati.includes(v.key)).map(v => v.key)

export function consensiValidi(voci: unknown): voci is Consenso[] {
  return Array.isArray(voci) && voci.length <= 10 && voci.every(v =>
    v && typeof v === 'object' && typeof (v as Consenso).key === 'string' && /^[a-z0-9_-]{1,30}$/.test((v as Consenso).key)
    && typeof (v as Consenso).label === 'string' && (v as Consenso).label.trim().length > 0 && (v as Consenso).label.length <= 1200
    && typeof (v as Consenso).obbligatorio === 'boolean')
    && new Set((voci as Consenso[]).map(v => v.key)).size === voci.length
}
