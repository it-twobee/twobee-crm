# Laboratorio (`/economics`, §474-§500)

## Il Laboratorio è `/economics` — 5 dicembre 2026

Il Laboratorio non vive più in `/lab`: le sue pagine sono sotto **`/economics`** (stessa guardia, `hasLabAccess` → solo super admin, nel gruppo di rotte `app/(dashboard)/economics/(lab)/`) e le sue API sotto **`/api/economics/…`** (prima `/api/lab/…`). `/lab` risponde 404. La pagina «Mese» (`/economics/mese`, prima `/lab/novembre`) non porta più il nome di un mese.

Sono state **eliminate** le vecchie pagine che il Laboratorio sostituisce: conto economico (`/economics`), Banca, Fatturazione. Il conto economico è ora `/economics/conto-economico`. **Restano** fuori dal Laboratorio, con la guardia `canSeeEconomics` del layout `economics/`, le pagine che il Laboratorio non ha: Prospetto, Costi e budget, Personale, Fiscale & tasse, Carica documenti.

La home `/economics` apre con il **riepilogo del mese** (`components/lab/LabMonthOverview.tsx`): una scheda per sezione — banca, fatture, conto economico, verifiche, accordi, IVA, risorse — con i numeri che la sezione stessa mostra e un link che la apre già su quel mese. Ogni scheda legge per conto suo; una fonte che manca dice «n/d», mai zero.

I percorsi scritti nei controlli (`lib/lab-*.check.ts`) leggono i file delle pagine: dopo uno spostamento vanno aggiornati, altrimenti il gate cade con `ENOENT`.

## Esporta per il commercialista (§557) — 4 dicembre 2026

Bottone in `/economics/raccordi` (`components/lab/LabRaccordiExport.tsx`): un menu con **anno intero, i quattro trimestri, date personalizzate** (dal/al, non nel futuro, al massimo cinque anni) o tutto l'archivio. Scarica `raccordi-twobee-2026-T3.xlsx` (GET `/api/economics/raccordi/export?periodo=anno|t1…t4|personalizzato&anno=&da=&al=`, stesso permesso del Lab, solo lettura; un periodo sbagliato risponde 400 con il motivo). Nel periodo: i **movimenti** con data contabile dentro, le **fatture** emesse dentro *o* con almeno un pagamento dentro (la colonna dei pagamenti li riporta tutti), le eccezioni di quelle e di quei movimenti; il Leggimi scrive il periodo. Quattro fogli: **Leggimi** (cosa c'è e cosa no), **Movimenti → documenti** (ogni movimento di banca con fatture, buste paga, F24 o compensi a cui è collegato; la parte senza documento è «Quota non attribuita»), **Fatture → pagamenti** (stato: raccordata, pagata fuori banca, annullata da nota di credito, da incassare/da pagare, importo zero; date dei pagamenti; canale SdI), **Eccezioni** (pagate fuori banca, annullate, escluse, movimenti nascosti, con il motivo).

Il registro vale solo con le testate `active`: un raccordo annullato non compare. Le fatture estere (Meta, OpenAI, Anthropic, Slack…) non passano dallo SdI e sono marcate così; per le altre ci sono nome file SdI, progressivo d'invio e codice destinatario dove li abbiamo. **L'«Identificativo SdI» numerico non sta nell'XML**: si legge dal portale Fatture e Corrispettivi. Non c'è il periodo di competenza né il costo del personale a persona. Il file contiene nomi e importi di persone.

Il file è un `.xlsx` scritto a mano con `yazl` (già dipendenza, `lib/xlsx-min.ts`): niente libreria nuova, stringhe inline (un testo che comincia con `=` resta testo). Costruzione dei fogli in `lib/lab-export-commercialista.ts` (pura). Gate: `npx tsx lib/lab-export-commercialista.check.ts`. Non provato su un database di produzione: la route legge le stesse tabelle del Lab e risponde 503 se una non c'è (per esempio il registro raccordi non attivo).

## Raccordi su addebiti con righe costo, e lettura AI senza parser nativo — 19 novembre 2026

**Righe costo (migration 283).** Gli addebiti Meta di luglio-agosto hanno `cost_line_id` e quote su righe costo senza fattura propria. La 281 li rifiutava; la 283 li accetta nel raccordo documentale (`costLineOnlyMovement`, `lib/lab-matching.ts`, scritta anche nella RPC: le due devono dire la stessa cosa). Restano bloccati ricavi, compensi, F24, cedolini, fatture risorse e righe che puntano già a una fattura.

**Lettura AI.** `/economics/fonti` non usa più `pdf-parse` sul server (in produzione la route rispondeva 500): il testo lo estrae il browser con pdfjs e la route lo invia al modello. Scansioni senza testo restano da compilare singolarmente.

## Acquisizione AI e prestazioni occasionali — 19 novembre 2026

Estensione del percorso esistente /economics/fonti: estrazione AI per PDF di layout diversi, oltre ai quattro lettori locali già presenti. L'utente sceglie «Estrai con AI»: il server legge l'originale privato, non un testo fornito dal browser, e propone campi con citazione. Nessuna scrittura dalla route di estrazione. Gate Lab ed Economics prima del documento e del provider; chiave AI solo server. I documenti sono dati non attendibili, senza strumenti o URL eseguibili dal modello. Campi senza citazione riscontrabile restano vuoti; citazione presente non significa interpretazione contabile certificata. L'utente controlla l'originale e conferma prima dell'acquisizione già esistente.

Ricevute occasionali distinte tramite doc_type RICEVUTA_OCCASIONALE: codice fiscale prestatore, compenso/imponibile, IVA esplicita, ritenuta, bollo addebitato nel lordo, totale lordo e netto dovuto. Quadrature lordo = imponibile + IVA + bollo addebitato; netto = lordo − ritenuta. Nessuna percentuale fiscale presunta; bollo soltanto assolto non equivale a bollo addebitato. Numero/data/valuta mancanti richiedono verifica e non vengono inventati. Il documento non viene marcato SdI, né pagato; ritenuta acquisita non significa F24 versato. I raccordi con ritenute restano da verificare nei rispettivi workflow. Registrazione con attore e controlli duplicati del percorso esistente, estesi alle componenti fiscali e al codice fiscale; nessuna acquisizione reale eseguita durante il lavoro.

La lettura locale ora include tutte le pagine fino al limite di venti, senza ignorare silenziosamente le successive. Il percorso AI ammette PDF fino a 15 MB, venti pagine e 20.000 caratteri; file troppo estesi richiedono separazione. PDF multipli riconosciuti e tentativi di pagamento falliti non vengono proposti come un'unica fattura. Nei lotti la verifica sul PDF va spuntata per documento; i layout non riconosciuti si aprono singolarmente per AI e controllo. Nessuna acquisizione di massa perché un parser ha soltanto trovato importi plausibili.

OCR opzionale per scansioni o PDF misti fino a tre pagine: rasterizzazione server, trascrizione visiva e successiva estrazione, citazioni qualificate come OCR. Nessuna pagina vuota ignorata; risposta troncata o originale illeggibile interrompono la proposta. GROQ_DOCUMENT_VISION_MODEL va configurato con un modello compatibile. Nell'ambiente locale del controllo tale variabile non è presente: integrazione predisposta, prova visiva con provider e scansioni ancora aperta. Chiave GROQ_API_KEY presente. GROQ_DOCUMENT_MODEL è centralizzato in lib/ai/model.ts; default documentale separato dall'assistente. Il modello generale attuale è stato rifiutato dal provider (404); nessuna modifica alla sua configurazione. Il modello documentale scelto è stato verificato fra quelli accessibili, con limite osservato di 8.000 token/minuto: possibili attese/429 sono dichiarate, nessun retry infinito o dato inventato.

Verifiche: 150 gate passati con Europe/Rome, compresi casi sintetici di ricevuta, quadratura, citazioni inventate, cifra non nella citazione, data/valuta incoerenti, campi assenti e compatibilità col formato precedente. Una prova reale del provider su ricevuta sintetica ha estratto codice fiscale, lordo, ritenuta, bollo e netto con riscontri, HTTP 200. Nessun originale o dato di produzione inviato nei test. SELECT senza righe ha verificato che doc_type, counterparty_tax, withholding e stamp siano già disponibili, HTTP 200: nessuna migration. Secondo test reale con fattura sintetica inglese/reverse charge, emissione e scadenza distinte, HTTP 200 e output completo. Build finale passata; sette chunk HTTP 200, estrazione e originale anonimi 403, pagina anonima 307 verso login. Nessun browser integrato disponibile: prova autenticata del workflow ancora da eseguire.

Riferimenti: lib/invoice-extraction.ts:9 (validazione evidenze), lib/archived-invoice.ts (quadratura e tipo), app/api/economics/invoice-archive/[id]/extract/route.ts (lettura protetta/AI), components/lab/LabInvoiceArchiveForm.tsx (citazioni e conferma), app/actions/lab-invoice-archive.ts:13 (acquisizione con attore). Documentazione provider consultata: [JSON](https://console.groq.com/docs/structured-outputs), [Vision/OCR](https://console.groq.com/docs/vision). JSON valido non garantisce correttezza semantica; validazione applicativa e verifica umana restano obbligatorie.


## Controllo totale e coda raccordi — 17 novembre 2026

Mandato esplicito: raccordare i riscontri univoci e rendere semplici gli altri. Audit di 318 movimenti bancari dal 28 aprile al 17 novembre; coda per causale, proposte rigorose, popup e registro. [Riscontri, Gabriele, implementazione e blocco SQL](controllo-totale-banca-2026-11-17.md). Nessun raccordo reale dichiarato salvato senza attivazione del registro.

## Periodi estesi e liberi in Banca Lab — 17 novembre 2026

Mese, 30/90 giorni, 6 mesi, trimestre, anno, storico e dal/al. Flussi e grafici seguono il periodo; saldo cumulato alla fine osservabile. [Criteri e controlli](banca-periodi-2026-11-17.md). Nessuna scrittura o sostituzione Economics.

## Saldo Banca come Economics — 17 novembre 2026

Riquadro saldo/andamento e azioni di caricamento nel Lab; sottoconti Vivid personali rimossi dalla presentazione di entrambe le sezioni, senza cancellare dati. [Perimetro, azioni e limiti della previsione](studio-banca-economics-laboratorio-2026-11-17.md#riquadro-saldo-economics-nel-lab).

## Banca quotidiana: prima integrazione UI/UX — 17 novembre 2026

Schede conto, viste Movimenti/Analisi/Controlli, lista compatta per giorno, ricerca importi, filtri rapidi e rimovibili, prove progressive e accesso diretto al popup. Totali dei risultati separati dai saldi. [Perimetro realizzato e roadmap](studio-banca-economics-laboratorio-2026-11-17.md#prima-integrazione-realizzata). Nessuna nuova scrittura o sostituzione Economics.

## Studio Banca Economics → Laboratorio — 17 novembre 2026

[Confronto funzionale, proposta di pagina, priorità e criteri di usabilità](studio-banca-economics-laboratorio-2026-11-17.md). Analisi dei componenti, non verifica visiva autenticata; nessuna funzione nuova implementata da questo studio e nessuna sostituzione Economics.

## Popup raccordi: spazio agli elenchi — 17 novembre 2026

Corpo unico scorrevole, finestra ampliata, righe compatte e riepilogo espandibile richiamabile dalla barra finale. [Percorso aggiornato](raccordi-popup-2026-11-17.md#spazio-di-lavoro-aggiornato). Nessuna modifica al calcolo o al salvataggio.

## Suggerimenti intelligenti di raccordo — 17 novembre 2026

Proposte motivate nel popup, indice di compatibilità, cumulativi e parziali, riuso prudente dei raccordi verificati. «Usa proposta» prepara le selezioni; conferma sempre esplicita. [Criteri e limiti](suggerimenti-raccordi-2026-11-17.md). Nessuna scrittura automatica; attivazione del registro ancora necessaria.

## Raccordi in popup e registro — 17 novembre 2026

Nuovo mandato: salvare, modificare, verificare e rimuovere i raccordi con conferma esplicita. [Implementazione, controlli e attivazione database](raccordi-popup-2026-11-17.md). Supera la sola anteprima per questa capacità; Economics non viene sostituito. Schema nuovo ancora da attivare in produzione.

## Abbinamento guidato — 16 novembre 2026

Due percorsi semplici per cumulativi e pagamenti frazionati, selezione ricercabile e riepilogo quote/residui. [Esperienza e limite operativo dell’anteprima](abbinamento-banca-fatture-2026-11-16.md). Nessuna conferma persistente o sostituzione Economics.

## Completamento prima della sostituzione — 16 novembre 2026

Centro verifiche trasversale, anteprima estratti e viste dei grafici salvabili. [Capacità, perimetro e matrice delle mancanze](completamento-laboratorio-2026-11-16.md). Economics resta operativo; nessuna promozione o modifica ai dati finanziari.

## Raccordo banca e fatture — 16 novembre 2026

Consolidato di cassa soltanto dai movimenti bancari reali, quote documentali comuni e navigazione bidirezionale. [Criteri, riscontro e priorità](banca-fatture-consolidato-2026-11-16.md). Nessuna scrittura DB o sostituzione Economics.

## Percorso unico e verificabile — 16 novembre 2026

Riepilogo per compiti e sequenza patto→documento→movimento→risultato; navigazione compatta, sorgente immediata e origine del controllo conservate nei collegamenti e nei form. Accessi comuni a sintesi/grafico/dati, ritorno alla voce con filtri di pagina e riapertura dei dettagli. Banca giornaliera per singolo conto; Fatture mensili con drill-down esplicito; canoni e totali a corpo separati; impostazioni ed esportazioni progressive. Stato di caricamento comune. [Flusso, grafici e limiti della verifica](percorso-economics-2026-11-16.md). Nessuna scrittura economica, nuovo permesso o promozione delle sezioni in uso.


## Compensi soci leggibili anche con fonti incomplete — 16 novembre 2026

Corretti il blocco indiscriminato dai mesi precedenti e l’identità Toto Piacente/Toto. Quote sulle righe note e sugli incassi verificati con dettaglio e qualifica parziale; registro compensi e prove bancarie caricati, senza inferire pagamenti dalle spunte. PDF v2 e grafico allineati. [Criteri, riscontro reale e verifiche](compensi-lab-2026-11-16.md). I totali incompleti e il debito complessivo non sono trasformati in importi da bonificare; nessuna scrittura DB.


## Grafici interattivi — 16 novembre 2026

Grafici nel Lab per Banca, Fatturazione, Accordi, Risorse/F24, IVA, Conto economico/compensi, Previsionale/scenario e Progetti. Filtri, serie, titolo, barre/linee, dettaglio con fonti, vista compatta mobile e CSV/SVG/PNG. Dati dai motori esistenti; nessuna scrittura economica o promozione. [Uso, fonti e limiti di verifica](grafici-economics.md).


## Raccordi documentali — checkpoint 16 novembre 2026

Audit in sola lettura con cutoff 15 novembre: [dossier e fonti](raccordi-economics-2026-11-15.md), [proposte esatte da approvare](raccordi-economics-proposti-2026-11-15.json). Undici collegamenti fattura passano la simulazione canonica; F24 ottobre 842,38 € recuperato e quadrato, con movimento candidato identificato. Nessuna scrittura economica applicata.

Il Lab esclude dal piano cinque voci seed del centro Personale come il percorso canonico, conservando i costi HR registrati: restano tre ricavi e un costo attesi senza occorrenza per ottobre/novembre. Le 43 righe con riferimenti da raccordare comprendono cause sovrapposte, non solo divergenze fra registri; il dettaglio apre il movimento coinvolto. Il dossier aggiorna i conteggi delle sezioni precedenti. Saldi assoluti, copertura IVA e sostenibilità restano non certificati. Verifica visiva autenticata aperta: nessun browser collegato alla sessione CLI.


## Integrazione e usabilità Economics — 15 novembre 2026

Chiusura dei percorsi: IVA→fatture del trimestre/competenze, accordo→riga economica/editor, originale fattura e accessi alle sezioni di gestione esistenti. Storico fatture integrale salvo filtro esplicito; contesto mese conservato. L’utente ha autorizzato commit/push su main a verifiche concluse. Nessuna migration, scrittura DB o promozione; saldi/riserva/regolamenti non documentati restano n/d. Verifiche finali passate: TypeScript, 137/137 gate Europe/Rome e build; Banca/Collegamenti/Fatture anche UTC e America/Los_Angeles; dieci ingressi HTTP anonimi 307 con parametri conservati e 17 chunk 200/MIME JS. Rilascio su main autorizzato; prova autenticata/visuale e promozione restano aperte. Vedere il dossier iniziale nel progetto per perimetro e limiti. Le righe seguenti descrivono i checkpoint locali precedenti.

Secondo intervento locale: percorsi Banca→competenza/risorsa/F24/compensi dai riferimenti reali, selezione diretta risorsa/modello/liquidazione, home con controlli per mese, ricerca movimenti e selettore mese. Nuovo gate `lib/lab-connections.check.ts`; TypeScript, 137/137 controlli e build finale passati. Nove ingressi anonimi 307 con parametri conservati, 17 chunk HTTP 200. Banca/Collegamenti anche UTC e America/Los_Angeles. Prova visuale e autenticata dei nuovi percorsi ancora aperta; due blocchi locali, non pubblicati. Letture produzione solo GET; nessun raccordo monetario scritto o promozione. Il dossier iniziale nel progetto contiene conteggi e limiti aggiornati.

Nuovo mandato: collegare i dati dei moduli e rendere UI/UX responsive e più leggibile. Primo intervento locale: navigazione comune, mese mantenuto fra Banca/Risorse/Conto economico, link all’accordo realmente selezionato, profili di simulazione bloccati con motivazione e confronto mobile a schede. Nessun cambio di formule, scrittura DB o promozione. Raccordi economici e verifica browser restano aperti; dettaglio e perimetro nel [progetto Economics](progetto-moduli-economics.md), sezione iniziale del 15 novembre.


## Previsionale / Simulatore parziale nel Lab — 14 novembre 2026

Nuovo ingresso /economics/previsionale: accordi attuali, scenari growth/digital su profili reali, tre condizioni d'incasso, delta su società/soci e date. Sei mesi dal prossimo mese intero, dodici su scelta. Quantità e assunzioni non scrivono dati. La base resta incompleta: saldo assoluto, riserva e numero di clienti necessario alla sicurezza sono n/d, anche se un delta è positivo. Nessuna promozione.

TypeScript e 136 gate passati; nuovo gate anche UTC e America/Los_Angeles. Build finale e HTTP passati: sei chunk 200, base/scenario anonimi 307 verso login. Prova autenticata ancora aperta. Dossier e fonti nel [progetto Economics](progetto-moduli-economics.md), sezione «Previsionale / Simulatore parziale nel Lab». [Consegne Claude Code](passaggio-economics-claude.md) aggiornate; l'utente continua qui.


## Conto economico nel Laboratorio — 14 novembre 2026

Nuovo ingresso /economics/conto-economico: Effettivo dai movimenti, Maturato dal registro con occorrenze mancanti, area dei tre soci e PDF binario della stessa fotografia. Sola lettura, super admin, nessuna promozione. I compensi completi di ottobre/novembre restano n/d: tre occorrenze ricavo e sei costo da raccordare, registri bancari concorrenti nello storico. Non sono somme pronte da bonificare.

Dossier e riferimenti in [progetto Economics](progetto-moduli-economics.md), sezione «Conto economico nel Laboratorio». [Passaggio a Claude Code](passaggio-economics-claude.md) pronto per un altro terminale. TypeScript, 135 gate e build passati; sei chunk HTTP 200, pagine anonime 307 verso login e PDF anonimo 403/no-store. Prova autenticata ancora aperta.


## IVA nel Laboratorio — 14 novembre 2026

Nuovo ingresso /economics/iva da Risorse & tasse: dovuto, riscontri del versamento, scadenza e giorni, IVA passata dai conti. Sola lettura, super admin; nessuna promozione o scrittura. Modello prima della stima esistente, fatture come confronto. Scaduti mantenuti; paid_on non certifica il versamento. F24 misti con compensazioni non sono ripartiti automaticamente.

Riserva e leva n/d finché base iniziale, detraibilità e consolidato non sono documentati. Controlli: TypeScript e 134 gate; IVA anche UTC e America/Los_Angeles. Build isolata passata; sei chunk HTTP 200 e accesso anonimo 307 verso login. Dossier, dati reali e limiti in [progetto Economics](progetto-moduli-economics.md), sezione «IVA nel Laboratorio». La prova visiva e la matrice dei ruoli autenticati restano aperte.

## Risorse & tasse: riscontri, analytics e download dei documenti (§563) — 4 dicembre 2026

**Riscontri** (`lib/lab-resources-audit.ts`, pannello «Riscontri dei dati» in ogni vista e in IVA): ogni numero contro la fonte che lo spiega, con tre esiti — *torna*, *da vedere* (manca una fonte: n/d, non un errore), *non torna* (due fonti discordano, con lo scarto). Cedolini: netto = competenze − trattenute, originale collegato, contributi a carico azienda. F24: totale = somma delle righe, movimento in banca dello stesso importo e data, originale collegato, **ritenute dell'F24 = IRPEF dei cedolini del mese**, INPS ≥ contributi dei dipendenti, riepilogo del personale = modello (IVA esclusa), versamenti scaduti senza pagamento. Esterni: ogni fattura del professionista è nel riepilogo risorse e gli importi coincidono. IVA: modello = saldo dalle fatture, trimestre scaduto senza versamento.

**Analytics** (`/economics/risorse?vista=analytics`, `lib/lab-resources-analytics.ts`): *Interni* (lordo, netto, IRPEF, contributi, TFR per persona e per mese), *Esterni* (fatture dei professionisti, ritenute, pagato in banca dai raccordi, residuo), *Tasse e versamenti* (F24 per mese di competenza: pagato / da pagare / non ancora fatto; per dipendente quanto trattenuto, versato, da versare), *13ª e 14ª* (erogata nei cedolini; maturata come **stima** RAL ÷ mensilità × mesi di rapporto). La quota INPS a carico azienda è **ricavata** (INPS dell'F24 − contributi dei dipendenti) e solo aggregata: per persona resta n/d finché lo studio paghe non consegna il prospetto del costo aziendale. IVA: tabella per trimestre (vendite, acquisti, saldo calcolato, versato con F24, scarto) in `/economics/iva`.

**Download**: dalla riga il singolo originale; da ogni vista «Scarica la selezione» (`/api/economics/risorse/archivio`): zip dei documenti con gli stessi filtri e ordine dell'indirizzo + `indice.xlsx` (anche i documenti senza file, col motivo), elenco in Excel, tabella in Excel (`tabella=interni|tasse|persone-tasse|tredicesime|esterni|riscontri|iva`). Limiti: 150 file, 120 MB. Tutte le tabelle sono ordinabili dall'intestazione e filtrabili.

**Dati corretti sul test (4 dicembre)**: i riepiloghi delle fatture dei professionisti (`hr_invoices`) erano tre righe segnaposto: ora sono tredici, una per fattura canonica, con `invoice_id`, importi e stato pagato dai raccordi. Cedolini e F24 dal Downloads caricati e collegati (maggio–luglio, quattro F24); cinque cedolini classificati «altro» riportati a «cedolino» con persona e mese. **Rimasti aperti**: contributi a carico azienda per persona (serve il prospetto), scarto IVA T2 di 44 € fra modello e fatture (da chiarire col commercialista), IVA T3 scaduta il 16/11 senza versamento in banca, F24 di novembre non ancora consegnato.

**Ambiente di prova**: senza bucket, `lib/storage/s3.ts` scrive su disco in `.test-storage/` (solo con `NEXT_PUBLIC_AMBIENTE=test`, mai in produzione) così caricare e scaricare si prova davvero. Gate: `npx tsx lib/lab-resources-analytics.check.ts`.

## Risorse & tasse nel Laboratorio — 14 novembre 2026

Quarta capacità in verifica: /economics/risorse, super admin, sola lettura. Mese iniziale precedente a quello corrente; competenza e data bancaria separate, pagamento risorse atteso entro il 20 del mese successivo. Netto concordato attuale distinto da netto del cedolino, costo e quota bancaria. Un F24 aggregato non certifica gli oneri della singola persona. Professionisti collegati alle fatture ricevute canoniche, senza creare un secondo costo. Documenti privati scaricabili solo dopo il gate Lab, anche sulle API; profili disattivati esclusi.

Fatti verificati con SELECT di produzione il 14 novembre: cinque risorse, sette cedolini HR, nove PDF cedolino, sei collegamenti di distinta, tre fatture HR, tre F24 con undici componenti. Nove registrazioni di documenti personali risultano senza file collegato: la pagina lo dichiara e non offre download inesistenti. Parametri paghe 2026 non confermati: gli oneri che ne dipendono restano stimati. Letture separate, nessuna garanzia di snapshot. Mancanze e legami ambigui producono n/d. Nessuna migration o scrittura sui dati.

Verifica: TypeScript, 133 gate in Europe/Rome, controllo risorse anche UTC e America/Los_Angeles, build di produzione. HTTP anonimo: pagina 307 verso login, download 403 con no-store. Restano aperte prova visiva autenticata, matrice ruoli autenticati, completezza documentale e confronto vecchio/nuovo sullo stesso snapshot. Nessuna promozione delle sezioni Economics. Prossimo modulo: IVA.


Ambiente di prova **solo per il super admin** (`lib/lab-guard.ts`: `hasLabAccess`
nel layout, `requireLabAdmin()` in ogni azione). Le nuove versioni delle sezioni
economiche nascono qui e leggono i dati veri. Dal mandato del 17 novembre i
**raccordi banca–fatture** hanno una persistenza dedicata con conferma esplicita
(vedi dossier in apertura); le altre capacità restano in sola lettura. Finché non
vengono promosse, quelle in uso non cambiano.

- **Mese** (`/economics/mese`, §500): **solo banca**. Niente maturato, niente
  spunte, niente piano dai contratti: entrato e uscito sono i movimenti del conto
  nel mese, uno per uno, ciascuno con la sua IVA e con ciò che lo spiega
  (fattura, riga di conto economico, personale, o «nessuna»). Sopra: la leva
  dell'IVA e i compensi dall'incassato.
- **Progetti** (`/economics/progetti`): una riga per progetto da `projectDeal`. Un
  accordo che copre più progetti non si attribuisce a nessuno (§188): margine n/d.
- **Accordi** (`/economics/accordi`): lettura di cliente/progetto, patto, calendario,
  righe e riferimenti alle fatture. Conserva i conclusi e le loro rate; una
  bozza resta distinta da un accordo attivo con avvio futuro. Gli accordi
  condivisi compaiono una volta e non ricevono quote inventate per progetto.
  **§561 — ora si modifica da qui**, per accordo e per progetto: due viste (`?vista=progetti`),
  sei grafici selezionabili (`?grafico=importi|clienti|stati|calendario|avvii|pacchetti`, `lib/lab-deals-view.ts`),
  la modifica di un accordo (stato, avvio, fine, importo, progetti coperti) e la seconda vista «Per progetto»
  con la **partenza ufficiale** (`projects.start_date`), gli accordi che coprono il progetto e la modifica
  **massiva** (selezione di più progetti: partenza ufficiale, stato/date degli accordi coinvolti, aggiunta a un
  pacchetto). Un accordo può coprire più progetti (`revenue_stream_projects`, quote in % o parti uguali).
  Le scritture (`app/actions/lab-accordi.ts`) chiedono super admin del Lab **e** dominio economico e passano
  dalle azioni di Economics (`updateStream`, `salvaRipartizione`): le barriere sullo stato e le quote al 100%
  restano quelle; la massiva riporta accordo per accordo chi non è riuscito e non cambia mai gli importi (uno per
  volta). Gate: `npx tsx lib/lab-deals-view.check.ts`. Non provato dal browser con login.
  Non certifica le spunte delle rate. Subappalti
  anche non attivi, senza dedurne uno stato di vita non presente nella fonte.
- **Fatturazione** (`/economics/fatturazione`): nuova lettura emesse/ricevute in verifica,
  con ricerca e filtri su registro, note e riscontri. Mantiene `isOpen`,
  `invoiceStatus`, `txCandidates` e il mapper `lib/invoices-load.ts` condivisi con
  la pagina in uso. Distingue data di pagamento nel registro e movimenti di
  origine banca; residuo certificato n/d finché quote/ritenute/rettifiche non
  sono provate. Proposte senza scritture, escluse le somme già impegnate e i
  movimenti non idonei; contese dichiarate. L'esperimento precedente è in
  `/economics/fatturazione/precedente`.
- **Banca** (`/economics/banca`): prima lettura del nuovo progetto Economics, **in verifica**.
  Conti principali e sottoconti separati, movimenti lordi per mese, saldo ricostruito
  da `balance` e confronto con il saldo dichiarato alla sua data. Nascosti e
  giroconti restano nella cassa; manuali/derivati esclusi. Riferimenti diretti
  non equivalgono a copertura integrale: residuo riconciliato e consolidato n/d.
  Nessun import, aggancio o modifica. Gate esplicito `requireLabAdmin` anche nel
  loader, paginazione con conteggio esatto, errore distinto da archivio vuoto.

## Avvio del progetto Economics — 14 novembre 2026

Il progetto `docs/progetto-moduli-economics.md` è approvato. La home `/economics`
presenta i sei moduli concordati, con Accordi, Banca, Fatturazione, Risorse & tasse e Conto economico in verifica;
gli esperimenti precedenti restano consultabili a parte. Tutti i sei ingressi
sono ora in verifica: la presenza del link non certifica promozione o fonti complete.

La nuova Banca legge tutti i conti presenti, inclusi i sottoconti dei soci,
senza dedurre il perimetro dai nomi o sommare padre e figli. Il saldo è
**ricostruito dai record**, non certificato come completo: la coincidenza con
un estratto passato non dimostra la copertura dei mesi seguenti. Il loader
`lib/lab-bank-load.ts` è server-only e applica il gate. La lettura paginata
condivisa `lib/lab-read.ts`, usata anche da `lib/lab-invoices-load.ts`, verifica
di nuovo `requireLabAdmin` prima del client di servizio e usa soltanto SELECT.
Le letture paginate non sono una transazione:
il confronto formale e la promozione richiedono ancora la verifica prevista
nel progetto. Nessuna sezione `/economics/*` è stata sostituita.

Gate: `TZ=Europe/Rome npx tsx lib/lab-bank.check.ts` e
`TZ=Europe/Rome npx tsx lib/lab-invoices.check.ts`; casi di data anche con
`TZ=UTC` e `TZ=America/Los_Angeles`. Le verifiche statiche delle dipendenze
non sostituiscono prove runtime di permessi e assenza di scritture.
Accordi: `TZ=Europe/Rome npx tsx lib/lab-deals.check.ts`. Il lettore comune
gestisce anche la chiave composta stream/progetto, senza ordinare una tabella
di relazioni su una colonna `id` inesistente.

Fatturazione e Banca si aprono reciprocamente sul documento/movimento preciso,
con mese e conto del movimento e dettaglio aperto. Il totale dei bonifici
direttamente collegati non viene chiamato quota della fattura: un cumulativo
può avere altre destinazioni. Una nota di debito integra, non storna. Le note
sono risolte sull'archivio intero prima dei filtri di ricerca/stato, mantenendo
anche gli arretrati. Valute diverse restano separate; importi mancanti o errori
di lettura non sono convertiti in zero. Nessuna conferma o import attivato.

## Il mese letto dalla banca (§500, `lib/mese-banca.ts`)
Contano i movimenti `banca`/`manuale`; un `derivato` nasce da una spunta e non
certifica, i nascosti (§381) e i giroconti non sono né incasso né spesa.

**L'IVA di un movimento** (`vatOf`) viene, in ordine, dalla **fattura agganciata**
(IVA scritta sul documento, in proporzione a quanto il movimento ne paga), dalla
**riga di conto economico** (lordo allocato × aliquota; sui costi per la
detraibilità §191), dalla **natura** (uno stipendio o un'imposta non hanno IVA).
Il resto **non è zero, è sconosciuto**: `basis` dice per quanto del movimento si
sa, e la pagina scrive «IVA n/d» e quanto lordo ne è privo.

**La leva dell'IVA** (`vatLever`) = IVA incassata dai clienti − IVA pagata ai
fornitori, dal primo trimestre **dopo l'ultimo versamento registrato** in
`vat_settlements` fino a oggi. È cassa passata dal conto, non il debito fiscale
(quello si calcola sulle fatture, §325). Un trimestre senza riga non è «versato»:
a novembre 2026 il 3º (dovuto il 16 novembre) è ancora dentro. Accanto, il saldo
dei conti senza la leva, e uno scenario al ribasso: se tutta l'uscita non
agganciata avesse IVA al 22%.

**I compensi** usano il motore e la finestra del conto economico (§286), ma con
una sola lettura di «incassata»: la riga è pagata solo se i movimenti la coprono
**per intero** (`lineBank`, `withBankPaid`); una copertura parziale aspetta il
resto. Competenza del mese prima, erogazione del 20; gli arretrati di mesi
precedenti non sono inclusi.

**Voce per voce** (`payoutPeople` + `groupRows` di `lib/payout-report.ts`): i tre
soci — Marco Lucci, Toto Piacente, Walter Giacobbe — sono una persona ciascuno
(socio e commerciale uniti da `mergePeople`, §226), ogni compenso si apre nelle
sue righe con base × percentuale = importo, e il commerciale non socio sta a
parte. `mergeVoci` toglie i doppioni (stessa riga, stesso motivo, stesso mese):
identici → una sola; pezzi diversi dello stesso fatto → sommati.

**Proposte per i movimenti senza fattura né riga** (`matchCandidates`, `lib/bank.ts`):
sotto il movimento compaiono fino a due righe candidate, con punteggio e ragione
(importo lordo, numero documento, cliente) e l'IVA che avrebbe se fosse quella.
Sono **proposte**: non si scrive niente, l'aggancio lo conferma una persona
(§189). Sono candidate solo le righe non già coperte da un movimento vero, e se
una riga è la prima scelta di più movimenti la pagina dice «contesa da N».
Su ottobre 2026: 19 movimenti senza riga, 2 con proposta — gli altri non hanno una
riga di costo a cui agganciarsi, e questo è il dato.

Gate: `npx tsx lib/mese-banca.check.ts`.

## Conto economico: P/L dalla sola banca — 5 dicembre 2026

`/economics/conto-economico` non ha più il tab «Maturato». La pagina ha tre blocchi, tutti dalla banca:

- **P/L effettivo** (`effectivePnl`, `lib/lab-pnl.ts`): entrate e uscite reali dei conti principali in euro, senza giroconti. I finanziamenti sono fuori dal netto; i bonifici con quota `payout_id` sono «compensi già pagati», non spesa. Le entrate si dividono per area (Growth, Digital, misto) solo se un'allocazione certa, la riga ricavo del movimento o la fattura le collega a una riga ricavo; altrimenti restano «da attribuire» e **non** entrano nei compensi. L'area non si indovina.
- **P/L ipotetico** (`hypotheticalPnl`): media dei 6 mesi precedenti con movimenti. Un mese senza movimenti non conta, non vale zero.
- **Compensi soci** sulle sole entrate effettive (`eligible` del motore, regole del piano invariate) e `partnerCap`: erogabile = min(compenso residuo, netto − già pagato − riserva). La riserva è il disavanzo di un mese medio (`−avgNet` se negativo). La riduzione è pro quota, uguale per tutti; ciò che si trattiene resta dovuto. Mai un compenso negativo, mai un netto dopo i compensi sotto zero partendo da un netto positivo. Gate: `lib/lab-pnl.check.ts`.

Il dettaglio righe/prove del registro resta raggiungibile solo dai collegamenti con `riga=` o `documenti=mancanti` (fatturazione, verifiche, accordi), non come tab.

## Compensi: sezione a parte, `/economics/compensi` — 5 dicembre 2026

I compensi (fatture dei soci e provvigioni) hanno una pagina propria. Il mese scelto è quello **fatturato**: si eroga il 20 del mese dopo (`payoutDateFor`), con gli incassi entrati fino a quella data e gli arretrati della finestra precedente (`lib/payout-window.ts`, invariata). La spartizione che protegge la cassa (`partnerCap`) usa il netto del **mese di erogazione**: effettivo dai movimenti finora, o la media dei 6 mesi precedenti, dichiarata «stima», se in quel mese non c'è ancora nulla.

Commerciale: del cliente in anagrafica o della riga del mese (vince la riga). Più commerciali si scrivono con «+», «,», «;», «/», «&» o «e» (`splitOwners`, `lib/pl.ts`): la provvigione si divide in parti uguali al centesimo, il resto al primo nominato. Senza commerciale la quota va in parti uguali ai tre soci. Chi è socio e commerciale è una persona sola (`mergePeople`). Gate: `lib/pl.check.ts`, `lib/lab-pnl.check.ts`.

## Pagine eliminate: Prospetto, Costi e budget, Personale, Fiscale & tasse — 5 dicembre 2026

Le quattro pagine sotto `/economics` (`prospetto`, `costi`, `personale`, `fiscale`) e i loro componenti non esistono più. Persone, F24 e tasse si leggono in **Risorse & tasse** (`/economics/risorse`), il risultato in **Conto economico**, i patti e gli esterni in **Accordi** e **Progetti**. Restano solo **Carica documenti** e le pagine del Laboratorio.

- Gli accordi non puntano più alle pagine eliminate: i collegamenti dei costi esterni vanno a `/economics/progetti`, quelli di persone e F24 a `/economics/risorse`. I `revalidatePath` delle azioni sono stati spostati di conseguenza.
- Dal piano costi il motore (`economicAccrual`) si aspetta solo le voci **di progetto** (esterni, `project_id`): i costi di struttura non generano più «occorrenze costo mancanti» né bloccano il calcolo dei compensi.
- Le tabelle e le azioni dati (`cost_items`, `pl_cost_lines`, cedolini, F24) restano: sono la fonte dei subappalti del progetto e dei compensi. Cambia solo la porta d'ingresso.

## Catena cliente → banca — 5 dicembre 2026

`lib/client-chain.ts` (pura) e `lib/client-chain-load.ts` leggono la catena cliente → accordo → progetti → economics → fattura → banca. Due superfici: il pannello **«Catena del cliente»** in testa al tab Economics della scheda (`components/clients/ClientChainPanel.tsx`, solo super admin) e la pagina **`/economics/catena`** («Raccorda tutto» nell'elenco clienti), con la coda dei clienti da sistemare.

- **Stati dell'accordo**: *concordato* (deciso a voce, nessuna fattura sulle righe già dovute) → *fatturato* → *confermato* (tutte le fatture dovute incassate, nessuna riga dovuta senza fattura). Le righe future non contano.
- **Ritardo**: scadenza della fattura, o emissione + 15 giorni se manca (`dueFromIssue`). In ritardo = scaduta e non coperta dalla banca; i giorni sono quelli dalla scadenza. «Pagata» solo se la prova bancaria la copre.
- **Movimenti del cliente**: quelli raccordati alle sue fatture, più quelli il cui testo riconduce a nome, ragione sociale o «Nomi in banca» (`clients.bank_aliases`, migration `XXX_clienti_nomi_banca`). Il riconoscimento chiede tutte le parole significative del nome.
- **Automatico**: il raccordo degli univoci è quello di Banca (`certainReconciliationPairs`, `/api/economics/reconciliations/automatic`: importo intero, soggetto riconosciuto, nessuna alternativa), lanciabile dalla pagina catena. I raccordi movimento ↔ fattura stanno in `bank_invoice_reconciliation_items`, non in `payment_allocations`.
- Gate: `lib/client-chain.check.ts`, `lib/lab-pnl.check.ts`.

## Acquisizione autonoma dei PDF in archivio — §574
`/economics/fonti` → «Acquisisci tutte in automatico» (`components/lab/LabInvoiceArchiveAuto.tsx`, regole in `lib/archive-auto.ts`). Per ogni PDF non associato: testo letto dal browser, **prima** il lettore del layout (Meta, Anthropic, OpenAI, Slack, Canva, Asana, Regus, Google Cloud Italy), **poi** l'AI solo se il lettore non basta, e in quel caso ogni campo (fornitore, numero, data, valuta, imponibile, IVA, totale) deve avere la citazione nel testo. Si acquisisce solo se `autoRefusal` dice null: tipo TD01/TD04, quadratura, data sensata, IVA zero con la dicitura che la spiega, nessuna partita IVA estranea a TwoBee e al fornitore. Il resto resta in archivio **con il motivo**.
- **Non sono fatture** (`notAnInvoice`): proforma, preventivi, canone/bollettino, solleciti. Il 442 Gialeda era una proforma, il TCA un preventivo, l'ATTPRO il canone RAI.
- **Fornitore italiano** (`isItalianSupplier`): il documento vero è l'XML dello SdI, il PDF una copia. Il PDF si **collega** alla fattura già nel registro (`attachOnly`), non ne crea una. Se l'XML non è ancora arrivato dice di caricarlo.
- Slack è intestato a «Marco Lucci» con altra partita IVA (IT10952881216): finisce sempre «da controllare», perché dedurlo è una decisione fiscale, non di lettura.

**Mese predefinito (9 dicembre 2026).** Panoramica `/economics`, conto economico, compensi, risorse e verifiche si aprono sul **mese in corso**, non più sull'anno o sul mese precedente. `?m=` sceglie un altro mese. Compensi: il mese scelto resta quello fatturato, quindi sul mese in corso l'erogazione è il 20 del successivo.

## Risorse & tasse rifatta per chi non è del mestiere — §577
`/economics/risorse` e `/economics/iva`. Tutti i numeri vengono dagli stessi registri di prima (cedolini, F24, fatture, banca): niente di nuovo da digitare, e un dato assente è **n/d, mai zero**. Cambia come si leggono.
- **«Che cosa devo fare adesso»** (`lib/lab-risorse-azioni.ts`): F24 scaduti, IVA scaduta, F24 segnati pagati senza prova, cedolini mancanti, prossime scadenze — in ordine di urgenza, ognuna con il perché e il link. In fondo il glossario (lordo, netto, TFR, F24…).
- **Scheda risorsa** (`lib/lab-risorse-scheda.ts`): costo per l'azienda, lordo, netto, IRPEF, addizionali, contributi dipendente e azienda, INAIL, 13ª, 14ª, TFR — mese e cumulato da gennaio; maturati e residui (`maturatiAl`), TFR in azienda/al fondo/liquidato (`tfrLedger`). Contributi azienda e INAIL NULL nel cedolino → n/d (arrivano dall'F24), mai un totale parziale. Senza parametri paghe dell'anno: costo e maturati n/d.
- **Ferie e permessi cumulati** (`lib/lab-assenze.ts`): dalle richieste **approvate** (`hr_requests`) contro il diritto annuo di `employee_contracts`. Ferie in giorni lun–ven, permessi in ore (giornata intera = 8 h); goduto fino a fine mese e a oggi, programmato dopo, maturato pro rata. Non vengono dal cedolino. Senza contratto il diritto è n/d. Se le due tabelle non rispondono la scheda dice n/d e la pagina si apre lo stesso.
- **F24 spiegato** (`lib/lab-f24-vista.ts`): che cosa copre (ritenute, INPS, INAIL, IVA, crediti che si sottraggono), per quale mensilità, e **chi l'ha pagato**: banca (movimento raccordato), crediti d'imposta (confermati a mano), oppure «data senza prova».
- **Confermare un F24 pagato con i crediti** (`app/actions/lab-f24-crediti.ts`): `paid_via='crediti'` + `markPaid`. Rifiuta se c'è già un pagamento raccordato in banca, se il modello non quadra, se la data è futura. Il conto «Crediti d'imposta» conta come utilizzo ogni modello `paid_via='crediti'` con data: **il saldo si aggiorna da solo**, senza un secondo inserimento. Si può annullare dalla stessa scheda.
- **IVA** (`lib/lab-iva-riepilogo.ts`): versata, scaduta da versare, da versare, trimestre in corso (stima, **non** è un debito), a credito (non è un debito), prossima scadenza, storico per trimestre con il motivo in una riga.
- **Analytics**: recap in testa con tutte le sottocategorie (`lib/lab-recap.ts`): dipendenti, professionisti, F24 del personale (dovuto, versato, da versare).
- Gate: `lab-assenze`, `lab-risorse-scheda`, `lab-f24-vista`, `lab-iva-riepilogo`, `lab-recap`, `lab-risorse-azioni`.
- **Non fatto**: i crediti d'imposta restano com'erano («sezione OK»); il saldo crediti non è mostrato nella conferma (c'è il link) perché il conto include crediti impliciti calcolati nella pagina dedicata.

**Due «da vedere» di Risorse & tasse chiusi — §579.**
- *Contributi a carico azienda per persona*: il cedolino Ranocchi non li porta (NULL) e prima il riscontro diceva «n/d, serve il prospetto». Ora `lib/lab-oneri-datore.ts` li ricava dal DM10 dell'F24 del mese con `splitEmployer` — **solo se l'aliquota che ne esce sta nella banda 24–36%**; altrimenti resta n/d con il motivo (il modello contiene altro: conguagli, sanzioni). Sul database vero maggio–ottobre 2026 tornano tutti: 29,36–29,62%, stabile. L'apprendista è l'aliquota di legge. Il dato nel database resta NULL: è una lettura, e la scheda risorsa lo dichiara («ricavato dall'F24»).
- *Fattura di un professionista non nel riepilogo risorse*: il pulsante «Aggiungi al riepilogo» (`app/actions/lab-hr-invoice-link.ts`) crea la riga `hr_invoices` **copiando** la fattura canonica e agganciandola con `invoice_id`, come tutte le righe già presenti (mese = mese della fattura). Niente importi digitati; pagamento «da pagare» finché la banca non dice altro. Rifiuta se la fattura non è ricevuta/in euro, se è già agganciata, o se il nome non corrisponde a un solo professionista.
