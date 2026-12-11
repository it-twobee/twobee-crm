-- 310 — due clienti, una sola anagrafica fiscale (§585, superata dalla 311)
-- Sartoria Condotti e Condotti & Co sono due clienti (brand, progetti, SMM, PED) ma una sola ragione sociale:
-- la fattura è una, l'accordo è uno. `fiscal_parent_id` dice chi è il capofila: la fatturazione e l'accordo
-- stanno lì, l'altro cliente porta il suo lavoro e legge i dati fiscali. Additiva, non riscrive funzioni.
BEGIN;

ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS fiscal_parent_id uuid REFERENCES public.clients(id) ON DELETE SET NULL;
ALTER TABLE public.clients DROP CONSTRAINT IF EXISTS clients_fiscal_parent_not_self;
ALTER TABLE public.clients ADD CONSTRAINT clients_fiscal_parent_not_self CHECK (fiscal_parent_id IS NULL OR fiscal_parent_id <> id);
CREATE INDEX IF NOT EXISTS clients_fiscal_parent_idx ON public.clients(fiscal_parent_id) WHERE fiscal_parent_id IS NOT NULL;

-- un solo livello: il capofila non ha a sua volta un capofila, e chi ha dei collegati non può averne uno
CREATE OR REPLACE FUNCTION public.clients_fiscal_parent_guard() RETURNS trigger AS $$
BEGIN
  IF NEW.fiscal_parent_id IS NULL THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM public.clients p WHERE p.id = NEW.fiscal_parent_id AND p.fiscal_parent_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Il capofila non può essere collegato a sua volta a un altro cliente';
  END IF;
  IF EXISTS (SELECT 1 FROM public.clients c WHERE c.fiscal_parent_id = NEW.id) THEN
    RAISE EXCEPTION 'Questo cliente è già capofila di altri: non può essere collegato a un altro';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
REVOKE EXECUTE ON FUNCTION public.clients_fiscal_parent_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_clients_fiscal_parent_guard ON public.clients;
CREATE TRIGGER trg_clients_fiscal_parent_guard
  BEFORE INSERT OR UPDATE OF fiscal_parent_id ON public.clients
  FOR EACH ROW EXECUTE FUNCTION public.clients_fiscal_parent_guard();

NOTIFY pgrst, 'reload schema';
COMMIT;

-- verifica: colonna e trigger presenti
SELECT
  (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='clients' AND column_name='fiscal_parent_id') AS colonna,
  (SELECT count(*) FROM pg_trigger WHERE tgname='trg_clients_fiscal_parent_guard') AS trigger_guardia;
