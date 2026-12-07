# Ambiente di TEST — copia separata di TwoBee OS

Stesso codice, **database e archivio file separati**. Entra solo il super admin
(`lib/ambiente.ts`), con il cartello «Ambiente di test» su ogni pagina. Ciò che
si fa là non tocca la produzione.

| | Produzione | Test |
|---|---|---|
| Indirizzo | os.twobee.it | test.os.twobee.it |
| Ramo Git | `main` | `test` |
| Database | progetto Supabase attuale | secondo progetto Supabase |
| File | bucket `twobee-crm` | bucket `twobee-test` |

## In locale (scelta del 1° dicembre 2026)
Per ora la copia gira sul Mac: codice sul ramo `test`, database di test
(`ljvimcoqsticqfnvolzb`), nessun sito pubblicato.

1. `bash scripts/ambiente-test/copia.sh` — lo lancia il titolare: chiede le due
   stringhe «Session pooler» e le password, copia produzione → test, verifica e
   ripulisce. Rifiuta di partire se le stringhe sono scambiate o se il test non
   è vuoto. Serve `brew install libpq`.
2. In `.env.test-db.local` (fuori dal repository) incollare la chiave **secret**
   del progetto di test.
3. `bash scripts/ambiente-test/avvia.sh` → http://localhost:3001. Si entra con la
   propria password di sempre.

`npm run dev` continua a usare la **produzione**: le prove si fanno solo con
`avvia.sh`. In test non ci sono i file (nessuno storage configurato).

## Pubblicarlo come secondo sito (rimandato)


### 1. Secondo progetto Supabase
Dalla dashboard: nuovo progetto, stessa regione. Poi copia il database.
- **Se il piano lo offre**, la via più semplice è *Database → Backups → Restore
  to a new project* dal progetto di produzione.
- **Altrimenti** con la CLI (le stringhe di connessione stanno in *Connect*; le
  password le inserisci tu, non vanno scritte in file del repository):
  ```sh
  supabase db dump --db-url "$PROD" -f roles.sql --role-only
  supabase db dump --db-url "$PROD" -f schema.sql
  supabase db dump --db-url "$PROD" -f data.sql --use-copy --data-only
  psql --single-transaction --variable ON_ERROR_STOP=1 \
    --file roles.sql --file schema.sql \
    --command 'SET session_replication_role = replica' --file data.sql --dbname "$TEST"
  ```
  Questa via **può non copiare** i trigger sullo schema `auth`
  (`handle_new_user`) e le policy di `storage`: lo dice la verifica del punto 3.
  I tre file contengono dati reali: cancellali appena finito.

### 2. Pulizia (subito, prima di accendere il sito)
Nel SQL Editor del **progetto di test**:
1. crea il contrassegno scritto in testa a `scripts/ambiente-test/pulisci.sql`;
2. esegui lo script. Deve restare **1** profilo attivo e 0 collegamenti.

### 3. Verifica
`scripts/ambiente-test/verifica.sql` in produzione e in test: i numeri devono
coincidere. Se non coincidono, fermati e confrontali prima di andare avanti.

### 4. Archivio file
Su MinIO crea il bucket `twobee-test` con chiavi **sue**, che non possano
scrivere su `twobee-crm`. Senza questa separazione un file cancellato in test
sparirebbe anche in produzione. Copiare i file è facoltativo: senza, in test gli
allegati risultano mancanti.

### 5. Seconda applicazione su Coolify
Stesso repository, ramo `test`, dominio `test.os.twobee.it` (con il record DNS).

**Da impostare** — build: `NEXT_PUBLIC_AMBIENTE=test`,
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY` (tutti **del progetto di test**),
`NEXT_PUBLIC_APP_URL=https://test.os.twobee.it`,
`NEXT_PUBLIC_SITE_URL` uguale. Runtime: `S3_*` del bucket di test, `VAULT_KEY`
**nuova**, `GROQ_API_KEY`.

**Da lasciare vuote**: `SALES_SHEET_CSV_URL`, `SALES_SYNC_SECRET`,
`GOOGLE_SHEETS_SA_JSON`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
`ASANA_PAT`, `*_CRON_SECRET`. Nessun task pianificato.

### 6. Supabase Auth del progetto di test
*URL Configuration*: Site URL e redirect `https://test.os.twobee.it/**`.
La tua password resta quella copiata; se non entra, usa il recupero password.

## Come si lavora
Gli interventi vanno sul ramo `test`; le migration si applicano **prima al
database di test**. Quando un blocco è approvato passa su `main`, e la stessa
migration si applica in produzione. Il ramo `test` si riallinea spesso a `main`.
Per provare i permessi di altri ruoli servirà consentire account di prova: oggi
entra solo il super admin.
