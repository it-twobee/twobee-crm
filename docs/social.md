# Social — il PED mensile per cliente (§508)

`/social` (admin) e `/workspace/social` (workspace). Codice: `lib/social-ped.ts`
(regole pure, con il suo check), `lib/social-ped-server.ts` (permessi e
lettura), `app/actions/social-ped.ts`, `app/api/social/ped/**` (consegna e PDF),
`app/api/social/export`, `components/social/ped/**`. Migration `social_ped`.

## L'unità è il PED del mese (sostituisce il §467)
Una scheda per **cliente e mese**: PDF (max 25 MB) o link Canva. Ogni consegna è
una **versione** nuova; feedback e decisioni puntano alla versione esaminata.
Nasce da un incarico del committente del 30 novembre 2026 con un riferimento
approvato (pacchetto «TwoBee Social», commit sorgente `157e9d7`).

- `da_caricare` → `bozza` / `in_revisione` → `modifiche` o `approvato` →
  `cliente` → `approvato_cliente`.
- Una nuova versione annulla le approvazioni precedenti.
- Dopo «modifiche» non si reinvia lo stesso documento: serve una versione nuova.
- Si decide con la **versione attesa**: se nel frattempo ne è arrivata un'altra,
  l'azione rifiuta.
- L'invio e l'approvazione del cliente si **registrano** (con un riferimento): il
  tool non invia email e non pubblica.
- Il link Canva resta modificabile fuori da qui: non è una copia congelata.
- La scadenza è esplicita, senza valori di default: «Da indicare».

## Chi può
| | |
|---|---|
| vede cliente, brief, PED, feedback, file | la SMM assegnata; admin e manager tutti |
| consegna versioni | SMM assegnata, admin, manager |
| assegna, revisiona, registra il cliente, scadenze, brief, verifica segnali, calendario | admin e manager (`canGovernProjects`) |
| **approva il brief** | direzione: super admin, founder, admin |
| niente | viewer (sola lettura), portale cliente, account commerciali |

Si assegna solo alle **risorse Social** (`isRisorsaSocial`): gli account «solo
Social» e gli interni con «social» nella qualifica. Il filtro è nell'elenco e
nelle azioni.

L'assegnazione è **per cliente** (`social_assignments`), con storico. Riassegnare
revoca subito, anche sui PDF: si scaricano solo dalla rotta, mai con URL firmati.

Barriere: le tabelle sono chiuse al browser (RLS senza policy, nessun permesso ad
anon e authenticated); il server legge col service role e taglia il perimetro in
`caricaSocial`; le scritture di stato sono funzioni SQL del solo service role che
rileggono ruolo e assegnazione e bloccano la riga.

## L'accesso «solo Social» — §509
Per le SMM con un'email di fuori (o del dominio) che non devono vedere altro.
`app_role = 'smm'`, `role = 'guest'`. Si invita da Social → Clienti, **solo
admin, founder e super admin**; il link vale 7 giorni e si manda a mano. Entra in
`/smm`: le stesse viste di una SMM, sui clienti assegnati. Da lì si disattiva e
si riattiva. Non ha l'archivio del §467, né task, né il resto del gestionale.
Barriere: middleware (`/smm` e `/api/social/`), layout degli altri portali,
`chiSocial`, funzioni SQL, policy restrittiva `smm_fuori` (**una tabella nuova
non ce l'ha**: si rilancia la migration).

## Dati
- **Cliente** = `clients`. **Brand** = i suoi progetti `social_media_management`
  (non cancellati né annullati), col nome ricavato da `nomeBrand`. Nessuna
  anagrafica nuova. Il gruppo «Costruisci & Arreda» in OS è fatto di clienti e
  progetti separati: non è stato accorpato.
- Ogni versione ricorda i brand coperti quando è stata consegnata.
- La vista **Capacità** è stata tolta il 30 novembre 2026 su richiesta del
  committente (voci C01–C02 del riferimento). Le tabelle `social_capacity*`
  restano nel database, non lette e non scritte.
- La cronologia generale (`activity_log`) non copre queste tabelle: il registro
  è `social_ped_events` più lo storico delle assegnazioni.

## Differenze dal riferimento
- «Verifica Sabrina» è diventata «In verifica»: i permessi non dipendono dai nomi.
- Niente blocco di consegna se il brief non è approvato (non c'è nemmeno nel
  riferimento).
- La navigazione laterale e mobile è quella di TwoBee OS; le viste stanno in una
  barra dentro la pagina.
- Per consegnare serve un cliente assegnato o il ruolo di gestione.

## Lo storico del §467
`social_contents`, `_links`, `_media` **restano** e si leggono in
`/social/archivio` (con la RLS di allora, sul perimetro di oggi). Non si
scrivono più dall'app. Il 30 novembre 2026 erano **0 contenuti**: niente da
convertire, e nessun contenuto diventa un PED. La tab Social della scheda cliente
porta alla scheda del cliente in Social.

## Rilascio e ritorno
1. Applicare la migration (il codice senza dice «da attivare»).
2. Assegnare i clienti.
Ritorno: `git revert` del commit; le tabelle nuove e i PDF restano. Non si fa
`DROP`.

Eliminare un cliente porta via a cascata le righe dei PED; i PDF restano sullo
storage.

## Brief e contributi — §510
`components/social/ped/Direzione.tsx`. Brand a schede con anello di
completamento e contributi da verificare. Il brief è una tela a sette schede,
compilate una alla volta; la bozza resta in `sessionStorage` finché non si salva
una versione, e se nel frattempo il brief è cambiato lo dice. Chi governa può
«portare nel brief» un contributo: si accoda alla scheda come bozza, e diventa
brief solo salvando. Regole e permessi non cambiano.

## Assegnazioni in blocco — §511
Si cambiano più righe (o si selezionano e si assegnano insieme) e si salva una
volta, con il riepilogo. `assegnaClienti` chiama `social_assegna` riga per riga:
una riga cambiata nel frattempo si ferma e si dice quale, le altre passano.

## Le mie attività — §512, §514, poi la sezione Lavori è stata tolta
**Social → Le mie attività** (`components/social/ped/Lavori.tsx`, `LeMieAttivita`),
uguale per team e SMM: le task dei **soli progetti social** in carico a chi
guarda, per scadenza. Stato e data si cambiano dalla riga, il resto dalla
scheda. La vista «Lavori» (progetti per cliente, carico per persona) è stata
eliminata: `?vista=lavori` apre Le mie attività. Le azioni sono in
`app/actions/social-lavori.ts`.

## Reference, ciclo del mese e richieste ADV — §515
Nati da un riscontro del team. Migration `social_ciclo` (5 tabelle chiuse al
browser); senza, il resto di Social funziona e queste parti dicono «da attivare».
- **Reference** (Direzione): link per brand con titolo e nota. Solo http(s),
  nessuna anteprima scaricata dal server. Le aggiunge chi vede il brand, le
  toglie l'autore o chi coordina.
- **Ciclo** (nuova vista): per cliente e mese, periodo «dal… al…» (vuoto finché
  non si indica) e i passaggi Script → Shooting → PED → Pubblicazione, uguali
  per tutti. Le conferme del cliente le registriamo noi (SMM assegnata, admin,
  manager). **Il passaggio PED discende dal PED** e non si scrive. Un'attesa di
  3 giorni o più è «ferma»; si conta da quando è cominciata.
- **Video ADV**: richiesta con hook, idea promo e CTA obbligatori, note e data.
  La aprono e la correggono admin e manager; la SMM del cliente la riceve in
  campanella e ne cambia lo stato.
- Il registro sta in `social_cycle_log`.
- Le idee mensili generate dall'AI sono rimandate a quando brief e reference
  sono compilati.

## Flusso, feedback a punti, calendario — §516

Sviluppato nella copia di test (`docs/ambiente-test.md`). Dove contraddice i
paragrafi sopra, vale questo.

- **Stati.** Brainstorming interno → Da consegnare → In verifica → Da revisionare
  → Approvato (`PED_FLUSSO`). Un mese senza riga è in brainstorming; lo chiudono
  admin e manager con la **scadenza di consegna obbligatoria**. «Approvato» è
  l'ok interno: invio e ok del cliente sono due registrazioni nella stessa colonna.
- **Un file solo.** A ogni consegna i PDF superati si eliminano dallo storage; la
  versione resta con `removed_at`. Prima si cancellano i byte, poi si segna la
  riga: se lo storage non risponde si ritenta alla consegna dopo. Supera il §508.
- **Feedback** (`social_ped_feedback`): un punto per post (numero, titolo, cosa
  correggere). La SMM prende in carico, segna fatto o **rigetta con motivo**;
  admin e manager riaprono. Chiedere modifiche e scrivere i punti è una funzione
  sola (`social_feedback_chiedi`).
- **Sperimentali** (`capacita.sperimentale`, solo super admin): Ciclo — richieste
  ADV comprese — e Calendario. Il gate è nelle action
  (`requireSocialSperimentale`), non solo nel menu.
- **Calendario** (`lib/social-calendario.ts`): le date si generano per ogni mese
  dalla regola delle quattro settimane, contate dal primo lunedì; i festivi
  scivolano avanti. In `social_calendar` si salva solo ciò che si sposta, si
  spunta o si annota.
- **Viste.** PED subito dopo Panoramica; «Lavori» per le SMM è «Le mie attività»;
  Clienti solo admin e manager, solo con un progetto social attivo e col
  collegamento al progetto; Scadenze e Metodo tolte.
- **Per l'AI** (`lib/social-contesto-ai.ts`): contesto, memoria `.md` e prompt dal
  brief, dalle reference e dai contributi verificati. Si copia o si scarica: il
  gestionale non invia niente a servizi esterni.

## §583 — dalla riunione del 9 dicembre 2026
- **Progetti** (`ProgettiSocial.tsx`): la vista Progetti di OS filtrata sui soli progetti social, in sola lettura (calendario milestone per progetto + scheda con avanzamento). I dati sono quelli già tagliati dal server da `caricaLavori`, che ora porta anche `milestone_type`.
- **Nuova task** (`NuovaTask` in `Lavori.tsx`): si sceglie il progetto e il cliente **non si sceglie** — lo decide il progetto, lato server in `creaLavoro`. Era la causa delle task sul cliente sbagliato.
- **Shooting = evento, non task.** Il modulo evento ha il selettore cliente (`clientiPerEvento`: l'SMM vede i suoi, manager/admin i visibili al team) e gli inviti a email esterne, riservati a SMM, manager e admin (`puoInvitareEsterni`). Il controllo vive in `/api/google/events` (`controllaEvento`), non solo nel modulo (§329). Il cliente è salvato anche su Google (`extendedProperties.private.twobeeClientId`).
- **PED approvato → «Fissa lo shooting sul calendario»**: apre `/calendario?nuovo=1&titolo=…&cliente=…`, modulo già compilato; data e ora le sceglie chi conferma, nessun evento nasce da solo.
- **Canva** (`CanvaCliente.tsx`, `social_canva_links`): cartella per cliente con link tipizzati (PED, template, brand kit, altro), nessun file. Tabella chiusa, accesso solo da `app/actions/social-canva.ts` dopo `requireCliente`. Richiede la migration `309_social_canva.sql`.
- Documenti dell'SMM: verificato, **non è un problema di permessi** — i file di «VIDEO ADV» sono nel cestino e Twobee non ha un'assegnazione social.

## §584 — le task dell'SMM: niente milestone, modifica, cestino (riunione con Annalisa, 11 dicembre 2026)
- **Una task social non chiede la milestone.** Il database vuole progetto, sottoprogetto e milestone su ogni task di progetto (vincolo 147), quindi `creaLavoro({ progettoId, … })` la mette nella milestone di sistema «Operatività continua» del progetto (`milestoneDiSistema`), che ogni sottoprogetto ha dalla nascita. Il cliente lo rilegge dal progetto, mai da chi scrive. «Progetti» non conta quella milestone fra i traguardi.
- **Modifica**: `modificaLavoro` cambia titolo e progetto; cambiando progetto si riallinea anche cliente, sottoprogetto e milestone — il rimedio alla task finita sul cliente sbagliato. Passa da `puoLavorareTask`: la modifica chi l'ha in carico, un admin o un manager.
- **Elimina e cestino**: `eliminaLavoro` mette `deleted_at`/`deleted_by` (soft delete, come in tutto il tool); `cestinoLavori` elenca gli ultimi 30 giorni dei progetti visibili (chi non governa vede solo le proprie), `ripristinaLavoro` le riporta. Nessuna migration.
