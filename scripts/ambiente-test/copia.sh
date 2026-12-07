#!/bin/bash
# Copia il database di PRODUZIONE nel progetto Supabase di TEST, e poi lo
# disinnesca. Dalla produzione legge soltanto. Le password si digitano qui nel
# terminale: non finiscono in file, argomenti o cronologia.
#
#   bash scripts/ambiente-test/copia.sh
#
# Servono le due stringhe «Session pooler» di Connect, senza password.
set -euo pipefail
cd "$(dirname "$0")/../.."
TEST_REF="ljvimcoqsticqfnvolzb"
PROD_REF="$(sed -n 's#^NEXT_PUBLIC_SUPABASE_URL=.*https://\([a-z0-9]*\)\.supabase\.co.*#\1#p' .env.local)"
BIN="$(brew --prefix libpq 2>/dev/null)/bin"
[ -x "$BIN/pg_dump" ] || { echo "Manca pg_dump: brew install libpq"; exit 1; }
[ -n "$PROD_REF" ] && [ "$PROD_REF" != "$TEST_REF" ] || { echo "Non riconosco il progetto di produzione in .env.local"; exit 1; }

pulita() { # toglie dalla stringa un'eventuale password o segnaposto
  printf '%s' "$1" | sed -E 's#^(postgres(ql)?://[^:@/]+):[^@]*@#\1@#'
}
echo "Progetto di produzione: $PROD_REF · progetto di test: $TEST_REF"
read -r -p "Stringa Session pooler di PRODUZIONE: " PROD_URL; PROD_URL="$(pulita "$PROD_URL")"
read -r -p "Stringa Session pooler di TEST: " TEST_URL; TEST_URL="$(pulita "$TEST_URL")"
# le due non si possono scambiare: ognuna deve nominare il suo progetto, e solo quello
case "$PROD_URL" in *"$TEST_REF"*) echo "La stringa di produzione nomina il progetto di test: mi fermo."; exit 1;; *"$PROD_REF"*) ;; *) echo "La stringa di produzione non è del progetto $PROD_REF."; exit 1;; esac
case "$TEST_URL" in *"$PROD_REF"*) echo "La stringa di test nomina la PRODUZIONE: mi fermo."; exit 1;; *"$TEST_REF"*) ;; *) echo "La stringa di test non è del progetto $TEST_REF."; exit 1;; esac
read -r -s -p "Password del database di PRODUZIONE: " PW_P; echo
read -r -s -p "Password del database di TEST: " PW_T; echo

prod() { PGPASSWORD="$PW_P" "$BIN/$1" "${@:2}" -d "$PROD_URL"; }
test_() { PGPASSWORD="$PW_T" "$BIN/psql" -X -q -v ON_ERROR_STOP=1 "${@}" -d "$TEST_URL"; }
chiedi_prod() { PGPASSWORD="$PW_P" "$BIN/psql" -X -q -At -v ON_ERROR_STOP=1 -c "$1" -d "$PROD_URL"; }

umask 077
D="$(mktemp -d)"
trap 'rm -rf "$D"' EXIT   # i file contengono dati veri: spariscono comunque vada

echo "1/7 controllo i due database…"
chiedi_prod "SELECT 1" >/dev/null
N="$(test_ -At -c "SELECT count(*) FROM pg_tables WHERE schemaname='public'")"
[ "$N" = "0" ] || { echo "Il database di test ha già $N tabelle. Per ricopiare, crea un progetto vuoto."; exit 1; }

echo "2/7 leggo la produzione (sola lettura)…"
chiedi_prod "SELECT format('CREATE EXTENSION IF NOT EXISTS %I WITH SCHEMA %I;', e.extname, n.nspname)
  FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace
  WHERE e.extname NOT IN ('plpgsql','pg_cron','pg_net','supabase_vault','pg_graphql','pgsodium')" > "$D/estensioni.sql"
prod pg_dump --data-only --no-owner --table=auth.users --table=auth.identities --table=auth.mfa_factors -f "$D/auth.sql"
prod pg_dump --schema=public --no-owner -f "$D/public.sql"
prod pg_dump --data-only --no-owner --table=storage.buckets -f "$D/bucket.sql"
chiedi_prod "SELECT pg_get_triggerdef(t.oid) || ';' FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
  JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='auth' AND NOT t.tgisinternal" > "$D/trigger_auth.sql"
chiedi_prod "SELECT format('CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s%s%s;', policyname, schemaname, tablename, permissive, cmd,
    (SELECT string_agg(quote_ident(r), ', ') FROM unnest(roles) r),
    CASE WHEN qual IS NULL THEN '' ELSE ' USING (' || qual || ')' END,
    CASE WHEN with_check IS NULL THEN '' ELSE ' WITH CHECK (' || with_check || ')' END)
  FROM pg_policies WHERE schemaname='storage'" > "$D/policy_storage.sql"
chiedi_prod "SELECT format('ALTER PUBLICATION supabase_realtime ADD TABLE %I.%I;', schemaname, tablename)
  FROM pg_publication_tables WHERE pubname='supabase_realtime'" > "$D/realtime.sql"
# lo schema public esiste già nel progetto nuovo, e i privilegi di default dei
# ruoli interni di Supabase non si possono riscrivere
sed -E '/^CREATE SCHEMA public;/d; /^COMMENT ON SCHEMA public/d; /^ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin/d' "$D/public.sql" > "$D/public.pulito.sql"

# il pg_dump installato può essere più nuovo del server: via le impostazioni
# di sessione che un server più vecchio non conosce
for f in "$D/auth.sql" "$D/public.pulito.sql" "$D/bucket.sql"; do sed -i '' -E '/^SET transaction_timeout/d' "$f"; done
echo "3/7 estensioni e utenti…"
test_ -f "$D/estensioni.sql"
test_ --single-transaction -c "SET session_replication_role = replica" -f "$D/auth.sql"
echo "4/7 tabelle, dati, funzioni e permessi (può durare qualche minuto)…"
# un progetto nuovo concede da sé tutto ad anon e authenticated su ciò che si
# crea, e pg_dump non lo toglie: prima si spegne, poi i permessi arrivano uguali
# a quelli di produzione (altrimenti le tabelle chiuse in produzione qui sarebbero aperte)
test_ -c "ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
  ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
  ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;"
test_ --single-transaction -f "$D/public.pulito.sql" >/dev/null
echo "5/7 trigger di accesso, archivio file e tempo reale…"
test_ --single-transaction -c "SET search_path = public, extensions" -f "$D/trigger_auth.sql"
test_ --single-transaction -c "SET session_replication_role = replica" -f "$D/bucket.sql"
test_ --single-transaction -c "SET search_path = public, extensions" -f "$D/policy_storage.sql"
test_ -f "$D/realtime.sql" || echo "   (tempo reale non allineato: non blocca)"

echo "6/7 verifica: la prima riga è la produzione, la seconda il test. Devono coincidere."
PGPASSWORD="$PW_P" "$BIN/psql" -X -P pager=off -f scripts/ambiente-test/verifica.sql -d "$PROD_URL"
PGPASSWORD="$PW_T" "$BIN/psql" -X -P pager=off -f scripts/ambiente-test/verifica.sql -d "$TEST_URL"

echo "7/7 disinnesco la copia (solo test)…"
test_ -c "CREATE TABLE public._ambiente_test (creato timestamptz DEFAULT now()); ALTER TABLE public._ambiente_test ENABLE ROW LEVEL SECURITY; REVOKE ALL ON public._ambiente_test FROM anon, authenticated;"
test_ -f scripts/ambiente-test/pulisci.sql
test_ -c "NOTIFY pgrst, 'reload schema'"
echo "Fatto. Deve risultare 1 profilo attivo, 0 collegamenti Google, 0 accessi clienti."
