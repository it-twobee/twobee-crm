-- 311 — «Cliente» sopra i brand: tappa 1, i dati (§586)
-- Il Cliente è la ragione sociale (anagrafica fiscale); l'attuale `clients` è il **brand**: un Cliente ha uno o più
-- brand, ogni brand ha i suoi progetti. Accordi e fatture restano agganciati a un brand come oggi (nessuna
-- query esistente cambia); il Cliente dice **quali brand condividono la stessa anagrafica**, e un accordo può
-- coprire i progetti di tutti i brand dello stesso Cliente. I campi fiscali di `clients` restano, tenuti
-- allineati dal Cliente: chi li legge oggi (riconoscimento di fatture e bonifici) non se ne accorge.
-- Sostituisce la 310 (`fiscal_parent_id`): se la 310 era stata applicata ne ripiega i dati e la toglie.
BEGIN;

CREATE TABLE IF NOT EXISTS public.accounts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  legal_name  text,
  piva        text,
  fiscal_code text,
  address     text,
  city        text,
  cap         text,
  country     text,
  sdi_code    text,
  pec         text,
  email_pec   text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- chiusa come il dominio economico: si legge e si scrive dal server, dopo il controllo di ruolo
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.accounts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.accounts TO service_role;

ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS account_id uuid REFERENCES public.accounts(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS clients_account_idx ON public.clients(account_id);

-- ── backfill: un Cliente per ogni brand di oggi (1:1), poi i collegamenti della 310 ──────────────
INSERT INTO public.accounts (name, legal_name, piva, fiscal_code, address, city, cap, country, sdi_code, pec, email_pec)
SELECT COALESCE(NULLIF(btrim(c.legal_name), ''), NULLIF(btrim(c.display_name), ''), c.company_name),
       c.legal_name, c.piva, c.fiscal_code, c.address, c.city, c.cap, c.country, c.sdi_code, c.pec, c.email_pec
FROM public.clients c WHERE c.account_id IS NULL ORDER BY c.created_at, c.id;
-- ^ ordine arbitrario sulle righe nuove: l'aggancio si fa sotto per corrispondenza, non per posizione

DO $$
DECLARE r record; a uuid;
BEGIN
  FOR r IN SELECT id, legal_name, display_name, company_name FROM public.clients WHERE account_id IS NULL LOOP
    -- l'aggancio avviene riga per riga e solo sulle anagrafiche appena create e non ancora usate
    SELECT acc.id INTO a FROM public.accounts acc
    WHERE NOT EXISTS (SELECT 1 FROM public.clients x WHERE x.account_id = acc.id)
      AND acc.name = COALESCE(NULLIF(btrim(r.legal_name), ''), NULLIF(btrim(r.display_name), ''), r.company_name)
    ORDER BY acc.created_at LIMIT 1;
    IF a IS NOT NULL THEN UPDATE public.clients SET account_id = a WHERE id = r.id; END IF;
  END LOOP;
END $$;

-- se la 310 era stata applicata: il collegato entra nel Cliente del capofila, e la colonna sparisce
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='clients' AND column_name='fiscal_parent_id') THEN
    UPDATE public.clients f SET account_id = p.account_id
    FROM public.clients p WHERE f.fiscal_parent_id = p.id AND p.account_id IS NOT NULL;
    DROP TRIGGER IF EXISTS trg_clients_fiscal_parent_guard ON public.clients;
    DROP FUNCTION IF EXISTS public.clients_fiscal_parent_guard();
    ALTER TABLE public.clients DROP CONSTRAINT IF EXISTS clients_fiscal_parent_not_self;
    DROP INDEX IF EXISTS public.clients_fiscal_parent_idx;
    ALTER TABLE public.clients DROP COLUMN fiscal_parent_id;
  END IF;
END $$;

-- i Clienti rimasti senza brand (per il collegamento sopra) non servono
DELETE FROM public.accounts a WHERE NOT EXISTS (SELECT 1 FROM public.clients c WHERE c.account_id = a.id);

ALTER TABLE public.clients ALTER COLUMN account_id SET NOT NULL;

-- ── ogni brand nuovo ha un Cliente: se non gli se ne dà uno, nasce con i suoi dati fiscali ─────────
CREATE OR REPLACE FUNCTION public.clients_ensure_account() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.account_id IS NULL THEN
    INSERT INTO public.accounts (name, legal_name, piva, fiscal_code, address, city, cap, country, sdi_code, pec, email_pec)
    VALUES (COALESCE(NULLIF(btrim(NEW.legal_name), ''), NULLIF(btrim(NEW.display_name), ''), NEW.company_name),
            NEW.legal_name, NEW.piva, NEW.fiscal_code, NEW.address, NEW.city, NEW.cap, NEW.country, NEW.sdi_code, NEW.pec, NEW.email_pec)
    RETURNING id INTO NEW.account_id;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.clients_ensure_account() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_clients_ensure_account ON public.clients;
CREATE TRIGGER trg_clients_ensure_account BEFORE INSERT ON public.clients
  FOR EACH ROW EXECUTE FUNCTION public.clients_ensure_account();

-- ── i dati fiscali vivono nel Cliente e si riflettono sui suoi brand ────────────────────────────────
-- modificarli da un brand li scrive sul Cliente; modificarli sul Cliente li porta a tutti i brand.
-- Ogni passaggio scrive solo se il valore cambia (IS DISTINCT FROM): i due trigger non si rincorrono.
CREATE OR REPLACE FUNCTION public.clients_fiscal_to_account() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.accounts a SET
    legal_name = NEW.legal_name, piva = NEW.piva, fiscal_code = NEW.fiscal_code, address = NEW.address, city = NEW.city,
    cap = NEW.cap, country = NEW.country, sdi_code = NEW.sdi_code, pec = NEW.pec, email_pec = NEW.email_pec
  WHERE a.id = NEW.account_id AND (
    a.legal_name IS DISTINCT FROM NEW.legal_name OR a.piva IS DISTINCT FROM NEW.piva OR a.fiscal_code IS DISTINCT FROM NEW.fiscal_code
    OR a.address IS DISTINCT FROM NEW.address OR a.city IS DISTINCT FROM NEW.city OR a.cap IS DISTINCT FROM NEW.cap
    OR a.country IS DISTINCT FROM NEW.country OR a.sdi_code IS DISTINCT FROM NEW.sdi_code OR a.pec IS DISTINCT FROM NEW.pec
    OR a.email_pec IS DISTINCT FROM NEW.email_pec);
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.clients_fiscal_to_account() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_clients_fiscal_to_account ON public.clients;
CREATE TRIGGER trg_clients_fiscal_to_account AFTER UPDATE OF legal_name, piva, fiscal_code, address, city, cap, country, sdi_code, pec, email_pec
  ON public.clients FOR EACH ROW EXECUTE FUNCTION public.clients_fiscal_to_account();

CREATE OR REPLACE FUNCTION public.accounts_fiscal_to_clients() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.clients c SET
    legal_name = NEW.legal_name, piva = NEW.piva, fiscal_code = NEW.fiscal_code, address = NEW.address, city = NEW.city,
    cap = NEW.cap, country = NEW.country, sdi_code = NEW.sdi_code, pec = NEW.pec, email_pec = NEW.email_pec
  WHERE c.account_id = NEW.id AND (
    c.legal_name IS DISTINCT FROM NEW.legal_name OR c.piva IS DISTINCT FROM NEW.piva OR c.fiscal_code IS DISTINCT FROM NEW.fiscal_code
    OR c.address IS DISTINCT FROM NEW.address OR c.city IS DISTINCT FROM NEW.city OR c.cap IS DISTINCT FROM NEW.cap
    OR c.country IS DISTINCT FROM NEW.country OR c.sdi_code IS DISTINCT FROM NEW.sdi_code OR c.pec IS DISTINCT FROM NEW.pec
    OR c.email_pec IS DISTINCT FROM NEW.email_pec);
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.accounts_fiscal_to_clients() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_accounts_fiscal_to_clients ON public.accounts;
CREATE TRIGGER trg_accounts_fiscal_to_clients AFTER UPDATE OF legal_name, piva, fiscal_code, address, city, cap, country, sdi_code, pec, email_pec
  ON public.accounts FOR EACH ROW EXECUTE FUNCTION public.accounts_fiscal_to_clients();

-- eliminato l'ultimo brand, il Cliente non ha più niente da tenere insieme
CREATE OR REPLACE FUNCTION public.clients_drop_empty_account() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.accounts a WHERE a.id = OLD.account_id AND NOT EXISTS (SELECT 1 FROM public.clients c WHERE c.account_id = a.id);
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.clients_drop_empty_account() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_clients_drop_empty_account ON public.clients;
CREATE TRIGGER trg_clients_drop_empty_account AFTER DELETE ON public.clients
  FOR EACH ROW EXECUTE FUNCTION public.clients_drop_empty_account();

NOTIFY pgrst, 'reload schema';
COMMIT;

-- verifica: ogni brand ha un Cliente, nessun Cliente è vuoto, tabella chiusa agli utenti
SELECT
  (SELECT count(*) FROM public.clients WHERE account_id IS NULL) AS brand_senza_cliente,
  (SELECT count(*) FROM public.accounts a WHERE NOT EXISTS (SELECT 1 FROM public.clients c WHERE c.account_id = a.id)) AS clienti_senza_brand,
  (SELECT count(*) FROM public.accounts) AS clienti,
  (SELECT count(*) FROM public.clients) AS brand,
  has_table_privilege('authenticated', 'public.accounts', 'SELECT') AS aperta_agli_autenticati;
