# Dal ramo `test` alla produzione — piano del passaggio

2 dicembre 2026. Il lavoro del rassettaggio vive **non committato** sul ramo `test`
(base `0542c44`, 184 file, 10 bozze di migration). `main` ha un commit in più, il
2d4370a (§536: l'account solo Social in Documenti, aziende nascoste fuori).
Regola da qui in poi: **ogni modifica che va in produzione si porta anche su `test`**
(`git merge origin/main`), finché non si passa.

## Stato dei fatti
- Backup locale fatto il 2 dicembre: `~/TwoBee_backup_test_2026-12-02.tar.gz` (i file) e
  `.diff` (tutte le modifiche). Niente `.env`.
- File toccati da tutti e due i lati (da unire a mano): `middleware.ts`,
  `app/(smm)/smm/layout.tsx`, `app/(dashboard)/documenti/page.tsx`.
- Il database di test è una copia della produzione di fine novembre: **non si
  sostituisce il database**. Quello che passa è il codice, più le migration, applicate
  a quello vero.

## Ordine
1. **Fermare le novità** su `test`: da qui solo correzioni.
2. **Committare `test` a pezzi** (un commit per blocco: Social, navigazione, clienti
   e progetti, Economics, HR e organigramma, Impostazioni e privacy, Feedback), poi
   `git merge origin/main` e risolvere i tre file.
3. **Controllare la produzione, non il registro** (`docs/migrations.md`): quali
   migration sono davvero applicate, e per le funzioni che le bozze riscrivono
   (`sales_access`, `social_ped_decidi`, `social_feedback_*`, `social_ped_brainstorming`,
   `revenue_allocations_somma`, `rsp_somma_quote`) il confronto con `pg_get_functiondef`.
4. **Prova generale**: ricopiare la produzione di adesso nella copia di test
   (`scripts/ambiente-test`), applicare le bozze **nell'ordine sotto**, e riprovare le
   schermate. Dimostra che le migration reggono i dati veri di oggi.
5. **Numerare** al momento del commit finale: `npm run paragrafo`, `npm run migrazione`
   (dalla 289 in su), aggiornare «La prossima libera» e il registro.
6. **Backup della produzione** (Supabase) e un tag sul commit attuale di `main`.
7. **Migration in produzione, poi il codice**: le nuove pagine leggono colonne nuove
   (es. `feedback.task_id`) e senza migration non si aprono.
8. **Push su `main`**, attendere `/api/version`, verifiche (sotto).

## Ordine delle migration
`it_manager` → `manager_vendite` · `social_flusso` → `social_regole` ·
`fatturazione_accordi` → `ripartizione_ponte` · indipendenti: `organigramma_nodi`,
`privacy`, `sicurezza`, `feedback_esiti`.

**Attenzione**: `social_flusso` e `social_regole` cambiano gli stati e le regole del
PED. Il codice di oggi in produzione usa quelli vecchi: vanno applicate subito prima
del deploy, in un momento in cui nessuno lavora sui PED (finestra di pochi minuti).
Le altre sono additive.

## Cosa non deve cambiare in produzione
- `NEXT_PUBLIC_AMBIENTE` vuota: niente blocco «solo super admin». Verificare che
  Coolify non l'abbia impostata.
- Le voci «Sperimentale» le vede solo il super admin (icona 🧪).
- Tolti dal menu: Asana, Catalogo, Chiavi tracking, Fasi. Le pagine Asana sono
  cancellate dal codice: avvisare chi le usava.

## Se qualcosa va storto
- Codice: redeploy del commit precedente da Coolify (tag preso al punto 6).
- Database: le migration sono rilanciabili e additive, tranne le due Social; per quelle
  si tiene pronto il testo delle funzioni vecchie (`pg_get_functiondef` del punto 3).

## Verifiche dopo il passaggio
Accesso con codice a due passaggi · Clienti → scheda cliente (Economics, Task,
Progetti) · Progetti senza «workstream» · Social (PED, calendario) · Documenti
(aziende nascoste fuori, account solo Social) · HR (il manager vede i riporti, non le
buste) · Feedback (task, IT Manager) · Impostazioni (Capacità, Privacy, Sicurezza).
