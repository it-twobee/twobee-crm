# Tracking (§316)

Port nel CRM dell'app «arealavoro» scritta a parte (Express + SQLite) da un
collega: è entrata solo la logica di dominio, agganciata a clienti, auth e
portali esistenti. Il DB del collega era vuoto: nessun travaso.

**Dove sta.** Tre tab nella scheda cliente (`ClientPageClient`, indici 6, 7 e
9: Tracking · Report · Accessi), condivise da `/clienti/[id]` e
`/workspace/clienti/[id]`; pagina elenco `/tracking` e `/workspace/tracking`
(badge per cliente, colonna QA, «Controlla ora»). L'indice 8 era il tab Chiavi
(§505): resta libero, così i link `?tab=9` agli Accessi non cambiano. Le
action rispondono con `ActionResult` (`lib/tracking/action-result.ts`) e **non
lanciano**: in produzione Next maschera il messaggio di un throw da server
action, e qui i messaggi sono la sostanza («Pixel ID non valido», «il file dice
settembre, hai scelto ottobre»).

**Nessuna API esterna** (§505). Il modulo non parla più con GA4, Meta o
Klaviyo: il report si carica a mano e il controllo giornaliero legge l'HTML del
sito. Sono spariti con questo il tab Chiavi, la pagina «Chiavi tracking»
(`/impostazioni/tracking` e `/workspace/tracking/impostazioni`), i client
`ga4.ts`/`meta.ts`/`klaviyo.ts`, la generazione dei report e il CSV.

**Dati.** `client_tracking` è una tabella satellite 1:1 e non colonne su
`clients`, perché `clients_workspace` è una VIEW con l'elenco esplicito delle
colonne: ogni campo nuovo lì obbligherebbe a rifarla. L'URL del sito resta
`clients.website`. Il tab Note di arealavoro non esiste: le note stanno già in
Anagrafica. `client_accounts` esisteva già (customer care) → gli accessi umani
sono `client_logins`.

**Segreti.** Restano solo le password degli accessi (`client_logins.secret_blob`).
AES-256-GCM con la chiave in env **`VAULT_KEY`** (32 byte hex o base64), letta a
chiamata e mai all'import: `next build` non deve averne bisogno. Blob = base64
di iv(12)|tag(16)|ct, stesso formato di arealavoro. La tabella ha RLS senza
policy: ci arriva solo il service role da dentro una server action, e **chi
vede** lo decide `TRACKING_SECRET_ROLES` in `lib/permissions.ts` (admin +
manager/senior/junior/stage; mai freelance, partner, viewer) — unica fonte per
il tab montato e per `requireInternalStaff`. La lista restituisce solo
`has_secret`; il valore esce solo da `revealLoginSecret`. Non c'è rekey per
scelta: persa la chiave, le password si reinseriscono.

**Verifica sito e QA: la politica asimmetrica.** Lo snippet GTM sta sempre
nell'HTML, quindi il suo stato sale e scende; GA4 e Pixel spesso li inietta GTM
a runtime, quindi dall'HTML si può solo **promuovere** ad attivo, mai
declassare, e con GTM presente l'assenza vale «non deducibile» (giallo), non
«problema». Klaviyo non è più un canale (§505): uno script Klaviyo sul sito
viene ignorato. Il QA giornaliero fa tre controlli per cliente con una sola
richiesta al sito — GTM, GA4 (Measurement ID o `gtag.js` nel sorgente), Meta
Pixel — tutti dall'HTML: i controlli sono puri in `lib/tracking/qa-checks.ts`
(li condivide anche l'app di laboratorio `it-twobee/arealavoro`, vedi sotto),
`qa.ts` è solo l'orchestrazione su Supabase. Un cliente in cui nessun controllo
era possibile **non è verde**. Il giro lo lancia `POST /api/tracking/qa/run` con
`Authorization: Bearer $TRACKING_CRON_SECRET` (task pianificato Coolify
`tracking-qa-daily`, `0 7 * * *`, `wget` di busybox perché l'immagine è alpine
e curl non c'è; **`127.0.0.1`, non `localhost`**: nel container `localhost`
risolve in IPv6 e Next ascolta solo su IPv4, quindi «connection refused»):
sincrono, sequenziale, guardia anti-concorrenza a 30 minuti. Se Traefik risponde
504 sui giri lunghi, la route passa a «avvia e rispondi 202» senza toccare
`runQa`.

**L'ID misurazione GA4** (§455). In Configurazione c'è l'**ID misurazione**
(`ga4_measurement_id`, `G-XXXXXXXXXX`): è quello che il tag installa sul sito.
Il campo rifiuta un numero puro e dice che quello è il Property ID, che qui non
serve. La verifica sito lo confronta con quello che trova nell'HTML: se è
diverso **non promuove** GA4 e scrive «Disallineamento GA4», come per il Pixel.
Se l'ID non compare perché lo carica GTM, vale la regola asimmetrica sopra:
nessun declassamento. Il Property ID, che serviva alla Data API, non c'è più.

**Report mensili** (§505). Il report lo prepara **Claude Code** e si carica nel
tab Report, un file per mese: HTML o PDF, fino a 15 MB (le server action ne
reggono 25, §453). Il file va su MinIO (`tracking-report/<cliente>/<mese>/…`),
la riga in `tracking_monthly_reports`, una per cliente e mese.

- *Il confronto* è col **mese di calendario precedente**, metrica per metrica
  per `chiave`: mese prima · questo mese · variazione (differenza col segno e
  percentuale; per le percentuali la differenza è in punti). Verde meglio, rosso
  peggio, grigio stabile sotto l'1%; «meglio» dipende da `meglio`, quindi per
  costi e rimbalzi conta il calo. Metriche nuove e sparite compaiono segnate.
  Quando non si può confrontare lo si dice (manca il mese prima, il mese prima
  non ha dati, il file è un PDF o un HTML senza blocco) invece di una tabella
  vuota.
- *I numeri* non si leggono dal testo, che cambia impaginazione ogni mese, ma da
  un blocco JSON nell'HTML, `<script type="application/json"
  id="twobee-report-data">`. Formato e istruzioni da dare a Claude Code stanno in
  `lib/tracking/monthly-report.ts` (`REPORT_PROMPT`), e il tab le mostra con
  «Copia istruzioni». Un blocco presente ma sbagliato blocca il caricamento con
  il motivo preciso.
- *Le regole del caricamento*: il tipo si riconosce dal contenuto (`%PDF-`, un
  documento HTML), non dal nome; se il mese scelto e quello del blocco non
  coincidono si ferma; un mese già presente si sostituisce solo dopo conferma
  (l'action risponde 409, la UI chiede). Il campo Mese è vuoto di proposito:
  serve solo per un PDF o un HTML senza blocco.
- *Sicurezza dell'HTML*: lo serve `GET /api/tracking/reports/[clientId]/[month]`
  (sessione staff) con `Content-Security-Policy: sandbox allow-scripts
  allow-popups`: gli script del report girano, i grafici funzionano, ma in
  un'origine opaca che non legge la sessione né le API del CRM, sia nell'iframe
  del tab sia aperto da solo. Non si usa l'attributo `sandbox` dell'iframe:
  alcuni browser incorporati bloccano gli iframe che ce l'hanno, e
  l'intestazione basta.

Template checklist e JSON importati come moduli (`lib/tracking/templates`): con
`output: standalone` una lettura da `fs` non verrebbe tracciata. Gli id delle
voci di checklist sono chiavi a DB: rinominarne uno perde la spunta.

**La checklist dice cosa fare, non come** (§456, template versione 2). Era di
22–27 voci per archetipo, con le variabili di GTM e i singoli eventi di micro
conversione: nessuno la spuntava fino in fondo, quindi non diceva a che punto
eravamo. Adesso sono le tappe che contano, uguali per tutti — GTM (crea,
installa, invita), GA4 (proprietà, tag di misurazione, eventi chiave, invito),
Meta (Pixel, tag su GTM, segmenti di pubblico, **fatturazione**, invito),
Google Ads (collegamento, conversioni, **principali e secondarie**,
**fatturazione**, invito), consenso e collaudo — più **una sola voce di
conversione per archetipo**: `purchase` per l'e-commerce, `generate_lead` per il
lead gen, la prenotazione confermata per l'hospitality, con il gemello Meta.
Le quattro voci Klaviyo dell'e-commerce sono state tolte (§505): 21 voci per
ogni archetipo. Gli id delle voci rimaste sono gli stessi di prima, quindi le
spunte restano; le voci tolte lasciano righe orfane in
`tracking_checklist_state`, che `mergeChecklist` ignora. I tre JSON nascono
dalla stessa base: se cambi una voce comune, cambiala in tutti e tre.

**Migration** (§505). `285_tracking_report_mensili.sql` è additiva e serve al
tab Report: senza, il tab dice che manca la migration. `286_tracking_pulizia.sql`
è **distruttiva** — toglie le tabelle dei report generati e delle chiavi, le
colonne Klaviyo, Property ID ed evento lead, le spunte `kl-*` — e il codice
funziona anche prima di applicarla: si applica quando quei dati non servono più.

Gate: `npx tsx lib/tracking/{crypto,vocab,validate,site-check,checklist,qa-checks,monthly-report}.check.ts`.
Env: `VAULT_KEY`, `TRACKING_CRON_SECRET` (entrambe `openssl rand -hex 32`), più
le `S3_*` dell'archivio file per i report.
