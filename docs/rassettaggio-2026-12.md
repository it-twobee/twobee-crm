# Rassettaggio di TwoBee OS — richiesta del 1° dicembre 2026

Si sviluppa e si prova nella **copia di test** (`docs/ambiente-test.md`), a
blocchi; ognuno passa in produzione dopo l'approvazione.

## Decisioni prese
- Ambiente: copia separata con database suo, accesso al solo super admin.
- PED: Brainstorming interno → Da consegnare → In verifica → Da revisionare →
  Approvato. «Approvato» è l'ok interno; invio e ok del cliente restano due
  registrazioni sotto lo stato.
- PED: si conserva **solo l'ultimo file**; restano versioni, date, feedback e
  risposte. (Supera la regola del §508.)
- Primo blocco dopo l'ambiente: **Social**.
- «Sperimentale» = visibile solo al super admin.

## Blocco 1 — Social (scritto sul ramo `test`, §516: da provare)
- Confermato il 1° dicembre: Ciclo solo al super admin (richieste ADV comprese);
  «Lavori» invariata per admin e manager, «Le mie attività» per le SMM;
  «Scadenze» sostituita da un **Calendario** che va avanti nei mesi.
- SMM: non gestiscono assegnazioni; vedono solo i clienti assegnati.
- Ordine delle viste: Panoramica, **PED** (principale), poi le altre.
- PED a flusso con i cinque stati; scadenza di consegna **obbligatoria**.
- «Lavori» per gli account solo Social diventa «Le mie attività».
- Ciclo e Scadenze: sperimentali.
- Clienti: solo admin e manager; solo clienti con progetto Social attivo,
  legata a Progetti.
- Feedback sul PED: puntuale (numero del post, titolo…); la SMM prende in
  carico, conferma o **rifiuta con motivazione obbligatoria**; ricarica rapida.
- Direzione: admin e manager scrivono contesto e brief; la SMM estrae contesto,
  crea prompt e memorie per gli LLM, usa le reference.
- Metodo: eliminare.
- Calendario del flusso mensile (da decidere se sostituisce Scadenze):
  1ª settimana pubblicazione dei PED del mese precedente e brainstorming
  interno (uno per SMM); 2ª realizzazione PED; 3ª approvazione del cliente,
  revisioni e data shooting; 4ª shooting e inizio editing.

## Blocco 2 — Navigazione e visibilità (scritto sul ramo `test`, §517)
Fatto: Customer Care, Ticket e HR → Team sperimentali (voce **e** pagina, `lib/sperimentale.ts`);
Economics apre il Laboratorio nel test (`soloTest`/`soloProduzione` in `nav-config.ts`);
Asana tolta (pagina, azioni, `lib/asana.ts`); HR senza Performance e Risorse;
Impostazioni per ultima; Calendario a solo Social e solo commerciali (la propria
agenda: Google si collega solo con email @twobee.it), Sfida LinkedIn e Lavagna ai solo Social.
Deciso dopo: il **solo Social** vede gli impegni del team (sempre «Occupato») e fissa
riunioni dalla propria agenda Google, collegabile anche con email esterna; i solo
commerciali hanno solo la propria agenda. **Vendite: solo admin e commerciali**
(il workspace non ci entra più). Customer Care sperimentale confermato; il workspace
si decide dopo. Catalogo progetti: ok a toglierlo con il blocco 3.
Non fatto: Catalogo progetti (si toglie quando la creazione progetto lo assorbe, blocco 3);
accesso a Vendite lasciato com'è (admin, commerciale e chi ha `can_view_deals`).
- Sperimentali: Customer Care, Ticket, HR → Team.
- Calendario, Sfida LinkedIn e Lavagna anche a solo Social e solo commerciali
  (il calendario; LinkedIn e Lavagna ai solo Social).
- Economics: la voce resta, con il contenuto del Laboratorio al posto di quella
  attuale (nel test).
- Asana: via **anche dalla produzione**, non in test.
- Eliminare: HR → Performance e Risorse; Catalogo progetti (assorbito nella
  creazione progetto, sottotipo di Marketing/Growth/Digital).
- Vendite: solo super admin, admin e solo commerciali; design system uniforme.
- Impostazioni in fondo al menu.

## Blocco 3 — Clienti e progetti (prima parte scritta sul ramo `test`, §518)
Fatto: tab della scheda cliente senza «Task ad hoc» e «Social» (il resto nell'ordine
chiesto); calendario milestone con una corsia per progetto in corso (tasto per tornare
al raggruppamento per cliente); l'avviso «Pagamento scaduto» delle priorità legge lo
scaduto delle fatture, lo stesso numero della colonna Pagamenti (prima `payment_status`).
Seconda parte (§519): **workstream tolto dall'interfaccia, non dal database.** Un
progetto è un servizio (catalogo come sotto-livello di Marketing/Growth/Digital,
una scelta sola); la creazione monta una workstream sola che non si nomina e
mostra milestone → task → subtask (`StrutturaMilestone`); la tab «Struttura» del
progetto elenca le milestone, e solo i progetti storici con più workstream
mantengono l'elenco («Aree di lavoro»). «Corsie» e «Ricorrenze commerciali» non
si offrono più alla creazione. Catalogo progetti fuori dal menu (resta
`/impostazioni/catalogo`, linkato dal passo del servizio).
Economics del cliente: «Fatturato mese per mese» dalle **fatture emesse** e
dall'incasso in banca (`lib/client-storico.ts`); il conto economico solo se non ci
sono fatture, e lo dice. Segnala «Manca il riscontro» soltanto per competenza senza
fattura e fattura scaduta senza incasso. RFM e margine restano sul conto economico.
Accordi: solo «Nuovo accordo», via «Aggiungi da listino». Forecast invariato (in sospeso).
- Lista clienti: priorità allineate, studiare da dove arrivano i dati.
- Scheda: Panoramica, Anagrafica, Progetti, Task al cliente, Tracking, Report,
  Chiavi, Accessi, File (collegato a Documenti), Portale cliente, Economics.
  Via «Task ad hoc».
- Progetti: via il workstream; Milestone → Task → Subtask, una tantum o
  continuativa; per Marketing, Growth, Digital. Calendario milestone diviso per
  progetti in corso.
- Economics del cliente: storico da banca e fatturazione, poi progetti attivi,
  errori solo se manca il riscontro; accordi più semplici, via «aggiungi da
  listino». **Forecast: in sospeso.**

## Blocco 4 — Accessi, persone e notifiche (prima parte sul ramo `test`, §520)
Fatto: Documenti a due colonne (aziende a sinistra, area a destra; il workspace già
nascondeva le aziende riservate); buste paga per persona e anno con ricerca, filtri,
ordine, selezione e ZIP (`/api/payslips/export`, solo admin); richieste HR avvisate ad
admin e al manager **solo se responsabile dell'unità** del richiedente
(`lib/hr-notify.ts`, la gerarchia è l'organigramma attuale); profilo incompleto
(nome e cognome, telefono) ricordato in ogni pagina; feedback: l'**IT Manager** (un
admin scelto in /feedback, permesso `is_it_manager`, migration da applicare) è avvisato
dei nuovi, crea la task con la data e l'autore riceve ogni cambio di stato.
Organigramma a nodi (§521, migration da applicare): ogni unità è un nodo trascinabile,
collegato a quella da cui dipende (`parent_id`, `pos_x`/`pos_y`); «Disponi in automatico»
rimette tutto ad albero; i cicli sono impediti nell'azione (`lib/org-chart.ts`). Il
responsabile di un'unità risponde anche delle richieste di chi sta nelle unità sotto.
Impostazioni come porta unica (§522): sopra le tab Utenti/Permessi/Inviti un indice
a tre gruppi (Accessi, Configurazione, Controllo) che porta a Accessi Social e Vendite,
Chiavi tracking, Fasi del commerciale, Catalogo servizi, Feedback/IT Manager, Cronologia,
Utilizzo; Chiavi tracking e Fasi escono dal menu; la pagina ora la apre anche un founder
(`isAdminRole`, prima solo `admin`). Le pagine di configurazione restano dove sono.
Manager vendite (§523, migration): permesso `is_sales_manager` su un account «solo
Commerciale» (lo nominano admin e super admin dalla tabella «Chi lavora i lead»);
governa la pipeline come un manager e invita altri commerciali da `/vendite/inviti`,
senza uscire da Vendite. Organigramma: manager sulla scheda, persone trascinabili fra
le aree, «Senza area», zoom. Privacy (§524, migration): `/impostazioni/privacy` genera
la bozza dell'informativa dai dati dell'azienda, si corregge, si salva e si pubblica;
al primo accesso (e a ogni versione nuova) tutti passano da `/consenso`; chi ha accettato
resta registrato. Doppio codice (§525, migration): app di autenticazione (TOTP di
Supabase); `/sicurezza` per attivarlo, `/impostazioni/sicurezza` per la politica
(facoltativo · admin · tutti) e per azzerarlo a chi perde il telefono; il middleware
chiede il codice a chi lo ha attivo; `MFA_DISABLED=1` è la porta di servizio.
Prima di scrivere: consensi GDPR e doppio codice al login (testi e metodo);
«manager vendite» (ruolo o permesso); Utilizzo.
- Impostazioni: permessi, utenti e inviti tutti da lì, anche personalizzati.
- Login: consensi GDPR, doppio codice, recupero password.
- Profilo completo e obbligatorio, con notifica se mancano dati.
- HR: notifiche delle richieste ad admin, super admin e al manager **solo se
  riporto gerarchico**; buste paga per risorsa e anno, cerca, filtri, export
  anche di tutto; organigramma rifatto, modificabile a nodi.
- Documenti: UI/UX molto migliore; niente aziende nascoste al team.
- Feedback: notifica all'IT Manager, che crea una task con date e aggiorna chi
  l'ha scritto.
- Utilizzo: migliorare molto e certificarne il funzionamento.
- Fasi commerciale: l'invito a Vendite anche a manager vendite, dentro Vendite.

## Invariati
Commerciale, Progetti (calendario), Task, Tracking, Chiavi tracking,
Cronologia, HR → Assenze, caricamento buste paga.

## Da chiarire prima del blocco che le riguarda
1. Chi è l'**IT Manager** (persona o ruolo)?
2. Che cos'è il **manager vendite**: un ruolo nuovo o un permesso?
3. GDPR: servono i testi di informativa e consensi, approvati.
4. Doppio codice: app autenticatore o email? Anche per portale cliente e
   account esterni?
5. Gerarchia: si ricava dal nuovo organigramma?
6. LinkedIn e Lavagna anche ai solo commerciali?

## Sottodominio cliente, Economics e Social — seconda tornata (§527–§530)
Fatto: **Priorità oggi** completa (`lib/priorita-oggi.ts`, `-server`): per ogni riga cosa,
perché, chi, scadenza e stato, dal lavoro vero (task, milestone, PED, feedback, rigetti da
decidere) e, solo a chi vede i numeri, dagli avvisi economici; **wizard a quattro passaggi**
(Identità, Modalità, Piano, Riepilogo; l'accordo economico è un riquadro facoltativo);
**fatturazione**: `invoice_every` sull'accordo (lavoro mensile, fattura trimestrale) e le
anomalie aspettano la fattura solo nei mesi del ciclo; **ripartizione** di un accordo su più
progetti (`revenue_stream_allocations`, somma ≤ 100%); informativa con presa visione ≠
consenso, assenze senza motivo, utilizzo non è produttività, conservazione per categoria;
Social: nessuno approva ciò che ha caricato, stato `pubblicato`, il rigetto di un feedback
non lo chiude (lo decide chi ha chiesto la modifica).
Ancora aperto: la ripartizione non è letta dalla marginalità per progetto (`lib/pl-rows.ts`);
contrattualizzato / fatturato / incassato affiancati nell'Economics del cliente; permessi a
tre livelli (ruolo, capacità, ambito); Documenti con selezione multipla e anteprime; aziende
nascoste fuori da conteggi ed esportazioni; IT Manager alternativo e esiti nelle notifiche.

## Capacità, Documenti, feedback, Economics — terza tornata (§532–§534)
**Permessi a tre livelli** (`lib/capacita.ts`): ruolo, capacità, ambito. L'elenco delle
capacità sensibili sta in un posto solo e in Impostazioni → «Capacità». HR: il manager vede
le richieste dei **suoi riporti** (l'organigramma: l'area di cui è referente e quelle sotto),
non decide, non legge le buste paga né le valutazioni; l'admin su tutto. Il gate è sulla
pagina, sulle azioni e sui download, non sulla voce di menu. **Documenti**: ordinamento delle
aziende, «Caricati di recente» (solo da aziende che compaiono in elenco: quelle nascoste al
team restano fuori da elenco, conteggi e recenti; le API dei file passano dalla RLS della
sorgente). **Feedback** (migration): stati «serve un chiarimento» e «da verificare», esito
obbligatorio per chiudere, destinatario alternativo (super admin, poi un admin), legame con la
task. **Economics**: Laboratorio → Accordi mostra «fattura ogni» e dice come si ripartisce un
accordo condiviso.

## Ricerca (§537)
La ricerca globale e quella del workspace escludono le aziende nascoste al team **e i loro
file**, anche per gli admin (prima `clients` e `documents` rispondevano con tutto quello che la
RLS lasciava passare, e la RLS non conosce `workspace_hidden`). Nota: la ripartizione di un
accordo su più progetti vive su `revenue_stream_projects.share_pct` (la tabella
`revenue_stream_allocations` citata più sopra è stata tolta da `XXX_ripartizione_ponte`).

## Raccordi banca e fatture — primo giro (§538)
Popup «Collega banca e fatture» (`components/lab/LabReconciliationPopup.tsx`):
- **La ricerca trova**: chi scrive nel campo cerca vede anche le voci già collegate, da
  verificare o senza residuo, col motivo sotto (prima sparivano); cerca senza accenti, per
  più parole, per numero, controparte, riferimento di pagamento e importo (anche «1.234,50»).
- **«Nessun riscontro trovato»**: ogni voce che nessuna proposta sfiora lo dichiara, e il
  filtro «Riscontro» (tutti / con una controparte probabile / nessun riscontro) le isola.
- **Stati delle fatture** (`XXX_stati_fatture_banca.sql`, tabella `invoice_bank_marks`,
  `/api/economics/invoice-marks`): *pagata da fonte esterna* (con la fonte: contanti, carta,
  compensazione…) e *in attesa di pagamento*. Valgono solo senza movimento in banca: se la
  fattura viene raccordata vince la banca, e una pagata esterna non diventa mai cassa
  bancaria. Non compaiono più come anomalie nelle verifiche. Senza la migration il
  Laboratorio resta quello di prima.
- **Movimenti**: «È un giroconto fra miei conti» (abbina le due gambe) e «Non ha una fattura»
  (commissione, imposta, altro) li tolgono dalle cose da raccordare; si possono riaprire.
Aperto: riesame in blocco dei raccordi già fatti, punteggio con storico, lettura dei PDF.

## Acquisire un collegamento storico con righe costo (§542)
`XXX_raccordi_storici_righe_costo.sql`: il controllo lato fattura di `save_bank_invoice_reconciliation`
(283) bloccava come anomalo il movimento stesso che si stava acquisendo, se aveva righe costo senza
fattura propria (addebiti Vivid «spese marketing e software»): «Riferimenti bancari della fattura da
verificare» e niente salvataggio. Ora il controllo lato fattura accetta gli stessi riferimenti che la 283
accetta lato movimento (`costLineOnlyMovement`).

## Scollegare un abbinamento sbagliato (§543)
Un movimento (o una fattura) «non utilizzabile» per il raccordo ha già un legame con un'altra parte
della contabilità, e quasi sempre è l'abbinamento a essere sbagliato. Nel popup, su quelle righe:
«Il collegamento è sbagliato? Vedi cosa lo tiene legato e scollegalo»
(`app/actions/lab-scollega.ts`: `leggiRiferimenti`, `scollegaRiferimenti`). Elenca i legami — riga di
ricavo o costo, quota (a riga, compenso soci, F24), distinta di cedolini, busta paga, fattura di una
risorsa, fattura collegata direttamente — con checkbox; dopo una conferma esplicita toglie **solo il
legame**, con gli stessi gesti delle schermate di origine (`annullaAbbinamento`, `deallocate`,
`unlinkPayslipsFromTx`): movimenti, fatture e righe restano, le righe del conto economico tornano
«da pagare». Dalla fattura si vedono i movimenti legati a lei tramite righe e fatture risorse.
Il messaggio di blocco dice quale legame c'è («è collegato a una riga di costo che ha già una
fattura», «ha una quota assegnata a un F24»…).

## Ricominciare da zero e raccordo guidato (§544)
- **Ricomincia da zero** (`/api/economics/reconciliations/reset`, scheda «Riesame del passato», **solo copia di
  test**: in produzione risponde 403): annulla tutti i raccordi del registro (la cronologia resta) e toglie i
  vecchi collegamenti diretti movimento→fattura; non tocca righe del conto economico, quote, distinte né
  cedolini. Serve scrivere SCOLLEGA TUTTO; si ripete da sé finché non resta niente.
- **Passo dopo passo** (scheda iniziale del popup «Collega banca e fatture»): una proposta alla volta, dalla
  più pertinente. Mostra movimento e fattura con i due importi e la differenza, gli indizi e il peso
  nello storico. «Confermo» salva e passa alla successiva; «Non è questo» la mette da parte; «Scegli a mano»
  apre gli elenchi con la proposta già dentro. Finite le proposte, rimanda agli elenchi per stati e giroconti.

## Fatture a zero e controllo dell'acquisizione (§545)
Una fattura da 0,00 € (crediti, omaggi: le due di Google Cloud di ottobre) ha lo stato proprio
`importo_zero` — «Importo zero: nessun pagamento atteso» — e non risulta più né «senza riscontro» né
«Importo già coperto dalle quote bancarie». Controllo sull'archivio di test (214 fatture: 122 solo XML,
88 solo PDF, 4 entrambi): nessuna senza numero, data, controparte o originale; nessun duplicato; una
sola controparte scritta in due modi (Affinity); i totali che «non quadrano» (22) sono XML con bollo
da 2 € non addebitato, e sono coerenti. In test i file non ci sono (nessuno storage): la rilettura dei PDF
si prova in produzione o con un file caricato a mano.

## Regola: un movimento bancario si collega solo a una fattura (§546)
Nessun movimento bancario si collega a righe di costo o di ricavo, né a quote su quelle righe: l'unico
legame è banca→fattura. Nella copia di test sono stati tolti tutti (143 agganci diretti, 127 quote, 132
righe-quota; le righe interessate tornano «da pagare»). Restano solo quote a compensi dei soci (6), F24 (3)
e distinte di cedolini (6): non sono righe né fatture, e aspettano una decisione. Il popup verifica per
**mese** o per **giorno** (‹ ›, «Tutto il periodo»): il periodo vale per i movimenti, non per le fatture.
`/api/economics/reconciliations/reset` toglie anche i legami che passano da righe con fattura.

## Più raccordi, un solo salvataggio (§547)
Nel popup «Passo dopo passo» «Confermo e passo al prossimo» mette il raccordo **in coda**; dagli elenchi
c'è «Aggiungi alla coda e continua». Le fonti in coda spariscono da proposte ed elenchi (nessuna si usa
due volte). In cima, la barra «N raccordi pronti da salvare» con «Salva tutti», «Rivedi la coda» (si può
togliere un raccordo) e «Svuota la coda»; chiudere il popup con una coda piena chiede conferma. Rotta
`/api/economics/reconciliations/batch`: legge le fonti una volta, controlla la base una volta, e fa passare
ogni raccordo dalla stessa funzione del database del salvataggio singolo; se uno non regge gli altri
vengono salvati e l'esito dice quali. Fonti ripetute in due raccordi della coda sono rifiutate.

## Distinte di bonifici (§548)
«Beneficiari vari distinta» è un solo movimento che paga più persone (stipendi e collaboratori): il nome
non dice a chi, quindi i suggerimenti per nome non lo vedevano. Ora, per i movimenti in uscita con
«distinta» o «beneficiari vari» nel nome, si cercano le ricevute emesse nei 75 giorni prima (esclusi
piattaforme come Meta e Google, e importi sotto 100 €) la cui somma coincide **esattamente** con
l'importo: proposta «Distinta di pagamenti: la somma di N ricevute…», sempre «da confrontare», con
l'avviso di controllare i beneficiari nella distinta. Nei dati di test: 20 agosto, 2.854 € = Gabriele
Saraiello 1.300 + Annalisa Smiraglia 1.554. Le altre distinte non hanno una somma esatta di sole
ricevute: contengono anche stipendi (cedolini), che non sono fatture.

## Lettura generica delle fatture e riferimento di addebito (§549)
`suggestGenericInvoice` (`lib/archived-invoice.ts`): quando nessun lettore per fornitore (Meta, Anthropic,
Canva, Slack, Regus) riconosce il PDF, si cercano le etichette comuni in italiano e inglese — numero,
data, scadenza, imponibile, IVA (ricavata dal totale se l'etichetta ha una percentuale in mezzo),
totale («amount paid», «totale documento»…), valuta, partita IVA, riferimento di addebito (mandato SDD) —
e il fornitore dall'elenco dei noti (Asana, OpenAI, Microsoft, AWS, Adobe, Notion, Figma, Zoom, HubSpot,
Dropbox). Un campo che non si trova resta vuoto: sono suggerimenti da controllare. Inoltre
`paymentReference` legge anche «Riferimento PDF: …» (l'acquisizione scrive quello, il raccordo leggeva
solo «Riferimento bancario PDF: …»): il codice letto dal PDF ora aiuta davvero a riconoscere l'addebito.
Nei dati di test non c'è nessuna fattura Asana (0) e nessun PDF con «asana» nel nome: i PDF da acquisire
sono 27, fra cui tre «INVEU…», probabilmente Asana. In test i file non ci sono: l'acquisizione si prova
con i file veri.

## Asana: lettore dedicato (§549, seguito)
`Customer Invoice` di Asana, Inc.: lettore per fornitore (etichette in colonna, valori sotto, mesi
abbreviati «mag/giu/lug»): numero `INVEU…`, data, scadenza, valuta, imponibile, IVA, totale, identificativo
OSS del fornitore (non il nostro «Your VAT ID») e numero di transazione `PEU…`. Provato sui tre PDF veri
(15/05, 29/06, 15/07: 304,90 · 90,66 · 304,90 €) e acquisiti nel database di test (senza il file: lo
storage di test non c'è). Restano da trovare le fatture per l'addebito del 23 giugno (134,90 €) e quello del
16 luglio con carta (304,90 €, ASANA.COM Dublin: forse la stessa del 15 luglio pagata due volte).

## Asana, fattura di giugno e istruzioni all'AI (§550)
Acquisita INVEU10844032 (19/06/2026, 134,90 €: l'addebito del 23 giugno). Gli altri tre PDF ricevuti
(`8a12…`) erano copie delle fatture già acquisite (INVEU10824805, …852687, …860672): nessun doppione.
La lettura con AI (`invoiceExtractionPrompt`) ora porta `layoutNotes`: come si leggono le «Customer Invoice»
di Asana (etichette in colonna e valori sotto in ordine, saltando i campi vuoti; `Billed On`/`Due On`;
blocco `Subtotal/Tax/Total/Payment Due`; righe negative = storni di piano; OSS TRN = fornitore, «Your
VAT ID» = cliente; `PEU…` = riferimento) e una nota generale per i layout a colonne. Restano
citazioni obbligatorie: il prompt insegna a leggere, non a indovinare.

## Google Cloud e Giacobbe Walter: tetto delle proposte e canoni uguali (§551)
Causa trovata sui dati di test: i suggerimenti erano **al massimo 40 in tutto** e il periodo (mese/giorno)
si applicava dopo, quindi quelle di un mese scelto potevano non esserci. Ora il periodo si applica **prima**
(solo i movimenti del periodo entrano nel calcolo) e il tetto nel popup è 400 (parametro `limit`; i
controlli dicono che con tetto alto non si perde niente: 817 proposte sui dati veri, tutte le fatture
di Google e Giacobbe ne hanno almeno una).
Canoni uguali (tre addebiti da 177,88 € per tre fatture da 177,88 €): se, messi in ordine di data, ogni
pagamento segue la sua fattura (0–60 giorni dopo), si propone quell'abbinamento (84, «da confrontare»)
senza l'avviso di concorrenza, e gli incroci scendono a 45. Cumulativo: Google giugno 148,23 € =
111,18 € (8/6) + 37,05 € (6/7). Dati: 4 uscite classificate «finanziamento» (Giacobbe Walter 5.610 € e
3.380 €; Piacente 3.030 €; Lucci 3.165 €) avevano una fattura con lo stesso importo: riclassificate «pagamento».
Restano: Giacobbe 28/4 −1.200 € senza fattura; i 2 GCITD da 0,00 €; i 5 Google Play nascosti.

## Fatture ricevute con ritenuta: si pagano al netto (§552)
Roberto Annunziata: ricevuta occasionale 187,50 €, ritenuta 37,50 €, bonifico 150,00 €. Prima ogni
documento con ritenuta era escluso dal raccordo. Ora, per le fatture **ricevute** non rettificate con
0 < ritenuta < totale, il dovuto è `totale − ritenuta` (`invoiceBankReconciliation`, `XXX_raccordi_ritenuta.sql`
per la funzione del database); nel popup si legge «Totale documento − ritenuta = netto da pagare».
Emesse con ritenuta, ritenute negative o ≥ totale restano da raccordare a mano. In test: Roberto
(150 €) e Sabrina Nastro (2.000 € − 400 € = 1.600 €; due bonifici da 1.600 € l'1/8 e l'1/9, una sola ricevuta).

## Affinity senza IVA, distinte con buste paga, Aruba (§553)
- **Pagata senza IVA**: un bonifico pari all'imponibile di una fattura (Affinity 2.100 € su FPR 9/26 da 2.562 €:
  imponibile 2.100 + IVA 462) ora è una proposta credibile («Importo uguale all'imponibile: pagata senza IVA»,
  con l'avviso sull'IVA che resta da saldare). L'IVA rimasta si salda poi in un pagamento successivo: il 7
  novembre 3.451 € = FPR 13/26 (2.989 €) + i 462 € residui di FPR 9/26 — la proposta cumulativa compare da
  sola dopo aver raccordato i 2.100 €.
- **Distinte con buste paga**: «Beneficiari vari distinta» paga collaboratori (ricevute, al netto della ritenuta)
  **e dipendenti** (`hr_payslips.net_paid`). Le proposte sommano ricevute e buste paga; la parte delle buste
  paga resta sul movimento (sono stipendi, non fatture). Nei dati di test: 19 giugno 4.400 € = Nastro 1.600 +
  busta di Michele 1.500 + Gabriele 3/2026 1.300; 17 luglio 3.868 € = tre sole buste paga (nessuna fattura da
  raccordare). Le altre quattro distinte non hanno una somma esatta.
- **Aruba** (16/07, 4,87 €, Vivid): nel registro non c'è nessuna fattura Aruba da acquisire.

## Più movimenti per più fatture (§554)
Nel popup si possono spuntare più movimenti **e** più fatture insieme (prima la selezione si bloccava).
Il database salva un movimento per più fatture o una fattura per più movimenti, non una matrice: quando le
somme dei due lati coincidono, `chainedPlan` (lib/lab-matching.ts) scompone in raccordi validi — uno per
movimento, in ordine di data — e ogni passo consuma i residui lasciati dal precedente. Esempio: 2.100 € →
FPR 9/26 (2.562 €); poi 3.451 € → i 462 € rimasti + FPR 13/26 (2.989 €). L'anteprima elenca i passaggi, e
«Aggiungi N raccordi alla coda» li mette in coda; `/api/economics/reconciliations/batch` li salva **in sequenza**
(copie di lavoro dei residui, ogni passo dalla stessa funzione del database). Somme diverse → il popup lo
dice (con i due totali); un gruppo non scomponibile (movimento che non copre tutti i residui di un gruppo)
chiede di lavorare un gruppo alla volta.
