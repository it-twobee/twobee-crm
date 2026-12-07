# Economics — IVA, fiscale, fatturazione, provenienza

## Raccordi in popup e registro — 17 novembre 2026

Nuovo mandato: salvare, modificare, verificare e rimuovere i raccordi con conferma esplicita. [Implementazione, controlli e attivazione database](raccordi-popup-2026-11-17.md). Supera la sola anteprima per questa capacità; Economics non viene sostituito. Schema nuovo ancora da attivare in produzione.

**Un numero si scrive in un modo solo** (§231, `lib/money.ts`). L'helper `eur`
esisteva in **nove copie**, e ognuna sbagliava a modo suo: chi metteva l'euro
davanti (`€2.673`) e chi dietro, chi raggruppava le migliaia e chi no. Il
motivo non era distrazione: l'italiano di CLDR ha `minimumGroupingDigits: 2` e
**non raggruppa i numeri di quattro cifre**, quindi 2673 restava «2673» accanto
a «12.673» nella stessa colonna. Adesso c'è un modulo solo, il punto si mette a
mano — `Intl` dipende dai dati ICU con cui è compilato Node, e un motore puro
che scrive un messaggio diverso fra il gate e la pagina non è verificabile — e
l'euro sta sempre dopo.

**Struttura e subappalti non si sommano** (§188): `costs.structural` sono i costi
interni, `costs.external` i subappalti. Il **target del 35% riguarda solo la
struttura** — un subappalto è già stato tolto dal margine del suo progetto, e
contarlo anche nello scostamento lo farebbe pagare due volte alla cassa.
`costs.actual` resta il totale uscito, che è un'altra domanda.

**Partite di giro** (§188): un anticipo che torna al cliente — il budget
pubblicitario che Two Bee spende per lui — si marca `pass_through`. Entra nel
fatturato e nell'IVA (è fatturato) e in nient'altro: provvigione ed erogato su
un anticipo si prenderebbero da una tasca che non esiste.

**Un accordo, N progetti** (§188): `revenue_stream_projects` dice quali progetti
copre un contratto. Con un solo progetto vale `revenue_streams.project_id`, come
prima. Le righe di un contratto multi-progetto **non** portano un progetto: dei
3.600 di iCura non si sa quanto sia lead generation e quanto sito web, e
attribuirlo a uno dei tre falserebbe i margini.

**Piani di pagamento** (`buildSchedule` in `lib/revenue.ts`, UI in
`components/economics/CustomPlan.tsx`): acconto % + N rate, rate uguali, o
tranche a percentuali libere, con cadenza in mesi. Un solo posto che fa i conti,
usato sia sul contratto col cliente sia sul subappalto — l'ultima rata assorbe
sempre l'arrotondamento. I preset sono suggerimenti, non vincoli: dopo la
generazione ogni rata resta spostabile e se ne aggiungono a mano.

**Fiscale** (`/economics/fiscale`, `lib/tax.ts`): scadenzario SRL con anno
solare (liquidazioni IVA, LIPE, acconto IVA 27/12, saldo+1º acconto 30/06, 2º
acconto 30/11, dichiarazioni), stima IRES/IRAP proiettata sui mesi registrati,
accantonamenti effettivi contro quelli necessari, il pannello **Agevolazioni e
regimi** (§184: cosa è in vigore, cosa è scaduto, quanto vale con i numeri che il
tool ha già), e `taxInsights` — regole, non consigli fiscali. **Ogni stima dichiara la sua assunzione**: se i costi
effettivi non sono registrati la previsione è gonfiata e va detto prima del
numero, non in nota.

**Due trimestri, due domande** (§238). «Quanto sta maturando il trimestre di
questo mese» e «quanto esce alla prossima scadenza» non sono la stessa cosa: ad
agosto 2026 sono il 3º (9.250 €, 16 novembre) e il 2º (8.400 €, 20 agosto). Il
riquadro IVA mostrava il primo col titolo «IVA da mettere da parte» e la Tenuta
di cassa toglieva il secondo, mezzo schermo più su: due numeri diversi sotto la
stessa parola, e non si crede più a nessuno dei due. Adesso il riquadro li porta
entrambi con un selettore, si apre sulla **scadenza** — la domanda di cassa, la
stessa della sezione sopra — e scrive perché sono diversi. La diagnosi e la barra
in cima leggono la scadenza.

**Il modello F24 batte la stima** (§242, `vat_settlements`, migration 206).
`lib/vat.ts` stima l'IVA dalle righe registrate — debito meno credito, più l'1%
dell'opzione trimestrale — ed è la stima giusta per sapere quanto mettere da
parte. Sarà **sempre** diversa dal modello: il registro IVA del commercialista
contiene fatture che il conto economico non ha ancora. Sul 2º trimestre 2026 il
tool dice 8.399,87 e il modello del 20 agosto chiede **9.669,33** (cod. 6032).

- **Quando il documento arriva, vince il documento**, come per i cedolini (§182).
- **La differenza resta scritta**, e non è rumore: il 22% dei ricavi registrati è
  un numero esatto (9.108,00 di debito), quindi lo scarto di 1.269,46 è
  **fatturato del trimestre che il conto economico non ha**. È l'unico posto in
  cui quel buco si vede senza andarlo a cercare.
- **Il riporto al trimestre dopo nasce dal saldo calcolato**: sostituirlo con un
  numero che il modello non contiene sposterebbe l'errore avanti invece di
  mostrarlo. Debito, credito e riporto restano quelli del motore; cambia solo
  quello che si versa.
- Lo leggono **tutte e due** le sezioni — Fiscale e il conto economico — o
  tornerebbero a dire due numeri diversi con lo stesso nome (§238). Nello stesso
  F24 ci sono anche ritenute, crediti e INPS: quelli sono costo del lavoro e
  stanno in `hr_f24`, non qui. Sommarli farebbe costare diecimila euro un mese di
  stipendi.

**Il fatturato nel tempo** (§278, `billingSeries` in `lib/invoices.ts`,
`components/charts/BillingChart.tsx`, in cima a Fatturazione). Emesso, rientrato,
in attesa e previsionale erano quattro numeri in quattro riquadri, e la domanda
«come andiamo» bisognava comporla a mente. Una forma sola, due letture — barre
per «quanto in ciascun mese», linea per «come si sta muovendo» — e il selettore
cambia la **forma, mai i numeri**: un grafico che cambia i totali quando cambi
vista è un grafico di cui non ci si fida più.

- **La barra è una divisa in parti**, non tre barre da sommare: pieno =
  rientrato, smorzato = credito aperto, grigio = stornato. Stessa convenzione
  delle altre barre dell'economics.
- **§279 — una nota di credito non è credito in attesa.** Scalava l'emesso —
  giusto in dichiarazione — ma produceva un «in attesa» negativo: una fattura
  stornata non è un incasso che deve ancora arrivare, è un incasso che **non
  arriverà mai**, e le due cose chiedono due azioni diverse (telefonare, o non
  fare niente). `credited` è una grandezza sua e `pending` non scende mai sotto
  zero. Sui dati di allora: 98.550 € emessi lordi, di cui **10.500 stornati**
  (7.200 a maggio, 3.300 ad agosto). **La ripartizione per mese è superata da
  §323**: quei 3.300 sono note del 3 agosto che annullano due fatture di
  **giugno**, e adesso pesano lì.
- **§280 — nel grafico stanno solo tre cose: netto, rientrato, in attesa.**
  L'altezza della barra è il **fatturato netto**, e lo stornato non è una terza
  parte — disegnarlo alzerebbe una barra che il fatturato non ha. Resta scritto
  nel riquadro del mese, dove spiega perché il netto è più basso dell'emesso.
- **§281 — una fattura può non essere né incassata né da incassare**
  (`invoices.excluded_reason`, migration **210**). L'archivio conosceva due
  stati; sui dati veri ne servivano tre, e il terzo vale **nove documenti su
  trentanove**: le ISF duplicate con le loro note di credito, la Gli Artigiani
  stornata, la Tailors emessa due volte. Non sono crediti — nessuno telefonerà
  mai per averli — e fra gli «in attesa» gonfiavano lo scaduto. **§323 le ha
  portate a zero**: otto delle nove le spiegava già una nota di credito, e
  tenere a mano una sola riga della coppia sottraeva l'importo due volte o
  nessuna. L'esclusione a mano resta per quello che nessun documento spiega.
  Non si cancellano: esistono, sono passate dallo SDI. Si dichiarano fuori **col
  perché accanto**, perché un'esclusione senza ragione fra sei mesi non si
  distingue da una dimenticanza — per questo la colonna è di testo e non un
  booleano. Escono dal netto e dall'atteso come le note di credito; restano nel
  conteggio dei documenti, che è un'altra domanda. Lo stato vero dell'archivio
  lo scrive `supabase/FIX_INVOICES_STATE.sql`, e **le date vengono
  dall'estratto conto**: dove il movimento non è unico la fattura resta in
  attesa, che è meglio di una data inventata.
- **Sotto il grafico, le fatture che devono rientrare** (§280,
  `PendingInvoices`): un totale non si insegue, si insegue una fattura con un
  nome. In ordine di **ritardo** — 14 aperte per 47.732,50 €, la più vecchia da
  86 giorni — e con le due strade che sono due fatti diversi: **il movimento
  c'è già** (candidati da `txCandidates`, un clic e la data è quella del
  movimento) oppure **deve ancora arrivare**, e allora l'unica cosa vera da
  scrivere è **quando** (`setInvoiceDue`). Senza una data una fattura non è né
  scaduta né attesa: sparisce dalle telefonate da fare. La terza strada —
  «segnala incassata» — resta per il contante, e dichiara di essere una spunta
  che nessun movimento dimostra (§226).
- **Il previsionale ha un'altra forma**, tratteggiata, e viene dai contratti
  firmati (`linesForMonth`, §176): 76.850 € da settembre a dicembre. Disegnarlo
  pieno accanto allo storico lo farebbe leggere come un fatto.
- **Il pallino porta il numero**: il riquadro sul mese dà i quattro valori e la
  quota rientrata, e l'asse resta pulito. Dal grafico si prende la direzione,
  dal numero la decisione.

**§323 — la nota di credito dice quale fattura storna, e per otto mesi nessuno
l'ha letta** (`invoice_related`, `invoices.rectifies_id`, migration **219**).
`DatiFattureCollegate` sta nel tracciato FatturaPA ed è compilato su **tutte**
le TD04 di questo archivio: la FPR 56/26 del 9 settembre dichiara di stornare la
FPR 41/26 del 3 luglio, numero e data. Finché quel campo restava nell'XML e non
in tabella, il legame lo ricostruiva una persona scrivendo a mano una ragione di
esclusione (§281) su **una** delle due righe della coppia — e una regola tenuta
a mano in due posti è andata come vanno sempre:

- **Tailors**: FPR 51/26 esclusa, la sua nota FPR 52/26 no. La nota toglieva
  2.440 € da un mese da cui la fattura era già uscita. Fatturato **sotto** di
  2.440.
- **Affinity**: FPR 45/26 (la nota) esclusa, la FPR 31/26 che annulla no, e
  accanto la nota di debito FPR 47/26 che rifattura lo stesso servizio. Giugno
  contava 4.392 dove i documenti dicono 2.196. Fatturato **sopra** di 2.196.

Due errori di segno opposto, nati dallo stesso gesto, che quasi si
compensavano — cioè il caso peggiore: il totale generale restava plausibile.
Adesso il legame è **derivato** (`link_invoice_rectifications()`), e una fattura
stornata smette di essere un credito senza che nessuno lo dica. L'esclusione a
mano resta per quello che nessun documento spiega: la ISF FPR 9/26 duplicata e
mai stornata, un giro fra società collegate.

- **`isOpen` è la sola porta del «da incassare»**, e ha tre modi di dire no:
  incassata, esclusa a mano, stornata. Prima ne conosceva due, e nello
  scadenzario (`aging`) nemmeno quelli — c'era un secondo `!paidOn` scritto a
  mano, quindi i riquadri e la tabella sotto dicevano numeri diversi.
- **Lo storno pesa nel mese della fattura annullata, non in quello della nota.**
  La FPR 56/26 è di settembre e cancella luglio: luglio non ha mai incassato quei
  1.830 €, settembre non ha perso niente. Con lo storno nel proprio mese erano
  **due** mesi sbagliati per un documento solo. La dichiarazione è un'altra
  domanda e la risponde `vatByQuarter`, che tiene ogni documento nel suo
  trimestre.
- **Una nota di debito non storna: integra.** Ha lo stesso segno di una fattura e
  non è una fattura, ed è il motivo per cui i due generi vanno distinti e non
  solo tradotti: se la TD05 entrasse nello storno, la fattura che rettifica
  risulterebbe annullata due volte.
- **Le note che non dichiarano niente restano dove sono.** Le TD05 di questo
  archivio non hanno `DatiFattureCollegate`, e spostarne lo storno «da qualche
  parte» sarebbe inventare il legame che manca: si collegano a mano dalla scheda
  del documento, e finché non lo sono la riconciliazione le elenca.

**§323 — emessa non è inviata.** Un XML che torna dallo SdI **è** la prova di
essere transitato: `invoices.from_sdi` è generata dal fatto — c'è il file o non
c'è — perché uno stato che si può digitare è uno stato di cui fidarsi a metà. La
**data** dell'invio nell'XML non c'è e non si inventa: `sent_on` resta NULL sui
documenti dello SdI ed esiste per le fatture scritte a mano (§247), dove l'unico
che sa quando è uscita è chi l'ha mandata. Sulle **ricevute** il viaggio non è
una domanda — non le abbiamo mandate noi — e uno stato che non si applica non si
mostra spento: si toglie.

Gli stati stanno in `invoiceStatus()`, uno solo: `non gestita` · `pagata` ·
`stornata` · `scaduta` · `attesa` · `senza data`, in quest'ordine, e ognuno porta
il **perché** accanto. «Scaduta» senza «attesa il 15 luglio» è un'accusa che chi
legge va a verificare a mano, ed è la stessa regola della provenienza dei numeri
(`lib/economics-source.ts`). In elenco c'è la parola, nella scheda la ragione.

**§324 — un debito si paga per fornitore, non per documento** (`payables` e
`outflow` in `lib/invoices.ts`). Il credito e il debito avevano la stessa forma
— una lista piatta ordinata per ritardo — e non sono la stessa domanda. Un
credito si insegue **una fattura alla volta**: si telefona per la FPR 41/26, non
«per Petito». Un debito si paga **un fornitore alla volta**: chi ha due fatture
Affinity aperte fa un bonifico, non due, e una lista piatta gliele mette in due
punti diversi dello schermo. L'ordine è l'urgenza del fornitore — **prima chi è
più in ritardo**, non chi costa di più: un fornitore piccolo scaduto da due mesi
smette di lavorare prima di uno grande che scade domani.

- **Lo scadenzario guarda indietro, la cassa guarda avanti.** `aging` dice da
  quanto aspetta chi aspetta; `outflow` dice quanto esce entro 7 e entro 30
  giorni, ed è la domanda che parla con la tenuta di cassa. Non si sostituiscono:
  vanno lette insieme. Al 9 settembre: **6.031,73 € verso 4 fornitori**, di cui
  **3.034,13 già scaduti** e **2.997,60 senza una data**.
- **«Senza data» è una fascia sua**, non un residuo in fondo. Sono i soldi che
  usciranno in un momento che il tool non sa, e nasconderli in un totale li fa
  mancare proprio il giorno in cui il fornitore chiama (§280).
- **Le nostre senza scadenza scadono per regola** (§443, `withDueRule`). Per le
  fatture che emettiamo la regola c'è ed è nostra (§177): valgono quindici
  giorni dall'emissione — la stessa aritmetica di `dueOf`, che parte dal 1° del
  mese (`dueFromIssue`). La scadenza si dice «per regola» in elenco e nel
  perché, non si scrive sul documento, e il campo per fissarne una vera resta
  vuoto. Vale in Fatturazione e nella colonna Pagamenti dei clienti. Le note di
  credito non si incassano e restano senza. Al 25 settembre 2026 nessuna
  emessa aperta era senza scadenza: la regola copre le prossime.
- **Oltre la scadenza ci sono tre parole, le stesse della cassa** (§443,
  `bandOf` in `lib/cash-calendar.ts`): «in ritardo» dal giorno dopo, «scaduta»
  oltre quindici giorni, «da recuperare» oltre quarantacinque. Prima bastava un
  giorno per dire «scaduta», e la stessa fattura era «in ritardo» nella tenuta
  di cassa. Lo scaduto dei totali non cambia — sono soldi dovuti dal giorno dopo
  — cambia la parola. Al 25 settembre: 5 in ritardo, 1 scaduta, 1 da recuperare,
  24.918,50 € in tutto.
- **Il grafico ha due letture** (§443, `billingCashSeries`): «Emesso», per
  competenza, com'era, e «Incassato e da incassare», per mese di cassa con le
  regole di `statusOf` — l'incasso nel mese del movimento, lo scoperto nel mese
  della scadenza o in questo se è passata, e nei mesi futuri le fatture che
  scadono lì più i contratti firmati. Imponibile in tutte e due, perché si
  confrontano.
- **La scadenza che il documento non dichiara, la dice il fornitore stesso**
  (`supplierTerm`, `suggestedDue`). Metà delle fatture ricevute non porta
  `DataScadenzaPagamento` — il tracciato non la pretende — e inventare trenta
  giorni sarebbe la cosa peggiore: un numero plausibile che nessuno verifica. Ma
  Saraiello lo ha già scritto **cinque volte**, ed è sempre 31 giorni; Affinity
  emette a zero, pagamento immediato. È una mediana sui documenti veri di quel
  fornitore, **col campione accanto** — sotto i due precedenti non è
  un'abitudine, è un caso, e allora la pagina dice che non lo sa invece di
  riempire il buco.

**§324 — la cassa previdenziale si somma, non si sottrae.** Il controllo di
coerenza faceva `righe − imponibile − cassa`, e il 4% del professionista è
**imponibile**: la 3PR di Spaduzzi è 1.440 + 57,60 = 1.497,60, torna al
centesimo, e il tool la dichiarava incoerente. Una sola nell'archivio di oggi, ma
ogni parcella con la cassa avrebbe preso lo stesso avviso — ed è il difetto già
visto sul bollo (§211): un avviso che sbaglia sui documenti corretti insegna a
ignorarli tutti. Adesso l'avviso, quando è vero, **nomina la cassa**, o chi legge
rifà la sottrazione a mano per capire da dove esce la differenza.

**§324 — un movimento non paga una fattura che a quella data non esisteva.**
Tre agganci su cinquantanove, tutti con la stessa forma: il bonifico del mese
prima attaccato alla fattura del mese dopo. `txCandidates` li proponeva —
importo esatto (55) più controparte (20) fanno 75, e la penalità di 20 lasciava
esattamente 55, cioè la soglia — e qualcuno ha cliccato.

- **La sola distanza non li riconosce.** Un anticipo di pochi giorni è
  legittimo: con la fatturazione differita si paga a maggio quello che viene
  fatturato il 29, e sui dati veri sono GIALEDA a dieci giorni e Talenti a uno.
  Escluderli perderebbe agganci veri. Oltre **45 giorni** — il termine della
  differita — non è più un ritardo di emissione: è un'altra fattura.
- **La firma netta è un'altra: due fatture che si dichiarano pagate dallo stesso
  movimento.** Una lo tiene agganciato, l'altra ne porta la data in `paid_on`.
  Non ha bisogno di soglie, e prende i due casi che la distanza si lasciava
  scappare (14 e 19 giorni). È anche ciò che rende sicura la riparazione: la
  fattura giusta **portava già** la data giusta, quindi spostare il legame non
  muove un euro. `scripts/fix-invoice-links.ts`.
- **Quello che resta ambiguo non si scrive.** La 5/2026 di Saraiello risulta
  pagata 19 giorni prima di essere emessa, e più vecchie ce ne sono due ancora
  aperte: che la data sia sbagliata è quasi certo, **quale sia la fattura giusta
  non lo è**. Imputare al più vecchio scoperto è una regola di imputazione, non
  un fatto del documento — lo script la stampa e la lascia decidere.

**§325 — l'IVA ha tre letture, e stavano in tre posti diversi.** La sezione
Fiscale la calcolava **solo dalle righe** del conto economico (22% dei ricavi
registrati); l'archivio delle fatture — il registro vero, quello che l'erario
vede — la calcolava per conto suo in un'altra pagina; il modello F24 arrivava
mesi dopo. Tre numeri sotto la stessa parola, e nessuna schermata che li
mettesse in fila. Adesso `vatByQuarter` prende anche i documenti (`VatDocs`) e
la pagina mostra le tre colonne accanto.

**Sul 2º trimestre 2026 la misura è netta.** Il modello ha chiesto **9.669,33**:

| lettura | saldo | sbaglia di |
|---|---|---|
| righe del conto economico | 8.451,96 | **+1.132,85** |
| documenti dello SdI | 9.804,96 | **−135,63** |
| modello F24 | 9.669,33 | — |

I documenti hanno sbagliato **otto volte meno**. Non è una sorpresa ed è il
motivo per cui la colonna serve: la stima è esatta *sul registrato*, e sbaglia
di tutto quello che il mese non ha.

**Ma non vale sempre, e dirlo è metà del lavoro.** Sul 3º trimestre in corso il
segno si ribalta: righe 15.476,54 contro documenti 11.059,67, **−4.416,87**. Non
è un errore dell'una o dell'altra — sono due domande:

- sul **venduto** le righe hanno 2.816 € di imposta in più, perché settembre è
  competenza maturata e le fatture escono a fine mese;
- sul **comprato** i documenti hanno 1.600 € di credito in più, perché sono
  arrivate fatture di fornitori che le uscite non hanno ancora registrato.

Per questo lo scarto si attribuisce **al lato che lo produce**: a metà trimestre
il conto economico corre avanti, a trimestre chiuso è il registro ad avere più
documenti, e una spiegazione sola sbaglierebbe una volta su due.

**I documenti non toccano quello che esce.** Il versamento resta quello di §242
— il modello quando c'è, la stima quando non c'è — e la lettura dai documenti
sta accanto come controllo. Spostare la liquidazione su una terza fonte
cambierebbe la cassa senza che nessuno l'abbia deciso, ed è la decisione di una
persona, non di un refactoring.

**Il 2º trimestre è versato per intero** (20 agosto 2026, cod. 6032): **9.669,33**
di IVA dentro un F24 da **10.547,24** — il resto sono ritenute 239,48, INPS
856,00 e crediti 217,57, che stanno in `hr_f24` perché sono costo del lavoro
(§242). Il **riporto al 3º trimestre è zero**: non è rimasto niente né a debito
né a credito, ed è quello che l'engine mostra.

**§325 — e la somma era scritta tre volte.** Da righe di conto economico a IVA
del mese: nella pagina **Fiscale**, che applicava la detraibilità parziale
(§191 — su un pranzo l'IVA a credito è zero, sul carburante a uso promiscuo il
40%), nel **prospetto** e nel **piano di cassa**, che la ignoravano. I tre numeri
coincidono oggi *per caso*: nessuna riga ha una percentuale sotto il 100%, e
alla prima che arriva le tre pagine direbbero tre liquidazioni diverse senza che
nessuna si accorga delle altre. Adesso è `monthsVat`, una sola, e accetta le
righe nelle due forme in cui il repo le ha (`month_id` e `month`) perché sono la
stessa riga.

Resta un **limite dichiarato**: le righe che arrivano da `lib/pl-rows.ts` non
portano `vat_deductible_pct` — portano `deductible_pct`, che è la deducibilità
delle imposte sul reddito, un'altra cosa — quindi il piano di cassa legge l'IVA
a credito piena. Finché nessun costo ha una detraibilità parziale è lo stesso
numero; quando ne arriverà uno, il commento nel codice dice dove guardare.

**IVA** (`lib/vat.ts`): l'IVA incassata non è cassa disponibile. Liquidazione
trimestrale, scadenze ordinarie 16/05 · **20/08** · 16/11 · 16/03 (il quarto con
la dichiarazione annuale), 1% di interessi sui primi tre. Il credito di un
trimestre si riporta sul successivo — per questo il conto economico carica
**tutto l'anno** e non solo il trimestre.

**Durata del rapporto e rinnovo** (§179, `relationship()` in
`lib/client-economics.ts`): dal **primo contratto venduto**, non da
`clients.contract_start`. Il rinnovo è l'ultimo contratto a scadere, e se un
canone è a tempo indeterminato non c'è nessun rinnovo da aspettare. Senza
contratti l'indicatore dice perché, invece di mostrare mesi inventati.

**Provenienza obbligatoria**: ogni punto del tool che mostra un valore
economico passa da `lib/economics-source.ts` (`mrrOrigin`, `CONTRACT_PERIOD_HINT`,
`PAYMENT_STATUS_HINT`, `economicsHref`). Un numero senza «da N contratti» / «da
anagrafica» accanto è un numero di cui nessuno si fida: non aggiungerne.
Nessun campo economico è editabile fuori da Economics — niente inline edit
dell'MRR in intestazione o in lista.

Le server action in `app/actions/revenue.ts` prendono un `RevCtx`
(`{ projectId, clientId }`): serve a revalidare tutte le viste che mostrano lo
stesso contratto. Passalo sempre completo.



## Contrattualizzato, fatturato, incassato — §532

Nella scheda Economics di un cliente il riquadro «Contrattualizzato · fatturato ·
incassato» (`lib/client-grandezze.ts`) affianca tre grandezze che **non si sommano**:

| Grandezza | Fonte | Significato |
|---|---|---|
| Contrattualizzato | accordi e scadenze (`linesForMonth`) | impegni economici maturati, mese per mese |
| Fatturato | fatture emesse e note di credito (`billingSeries`) | vendite documentate, nel mese dell'emissione |
| Incassato | le stesse fatture, nel mese della data di pagamento | denaro arrivato — la data viene dal movimento riconciliato in banca |

Una fattura e il suo bonifico sono la stessa vendita vista due volte. **Senza fatture
in archivio fatturato e incassato sono n/d**, non zero. «Da fatturare» e «da incassare»
si calcolano solo dal mese del primo documento in poi: prima l'archivio non c'era, e
confrontare tutto lo storico farebbe sembrare «da fatturare» ciò che l'archivio non ha
mai visto. La frequenza di fatturazione dell'accordo (§528) governa il «Manca il
riscontro», non questo confronto. Gate: `npx tsx lib/client-grandezze.check.ts`.
