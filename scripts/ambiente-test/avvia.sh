#!/bin/bash
# Il gestionale in locale sul database di TEST, su http://localhost:3001.
# Le variabili di questo file vincono su `.env.local`, che resta com'è.
set -euo pipefail
cd "$(dirname "$0")/../.."
F=".env.test-db.local"
[ -f "$F" ] || { echo "Manca $F (vedi docs/ambiente-test.md)"; exit 1; }
grep -q '^SUPABASE_SERVICE_ROLE_KEY=.\+' "$F" || { echo "In $F manca la chiave secret del progetto di test"; exit 1; }
set -a; . "./$F"; set +a
PROD_REF="$(sed -n 's#^NEXT_PUBLIC_SUPABASE_URL=.*https://\([a-z0-9]*\)\.supabase\.co.*#\1#p' .env.local)"
case "$NEXT_PUBLIC_SUPABASE_URL" in *"$PROD_REF"*) echo "$F punta alla PRODUZIONE: mi fermo."; exit 1;; esac
[ "${NEXT_PUBLIC_AMBIENTE:-}" = "test" ] || { echo "$F deve avere NEXT_PUBLIC_AMBIENTE=test"; exit 1; }
if lsof -iTCP:3000 -sTCP:LISTEN >/dev/null 2>&1; then echo "Ferma prima il dev sulla porta 3000: condividono .next"; exit 1; fi
rm -rf .next
exec npx next dev -p 3001
