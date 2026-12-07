-- XXX — Accordi: ogni quanto si fattura, e come si ripartisce su più progetti (§528)
--
--  · `invoice_every`: ogni quanti mesi si emette la fattura di un canone. Il
--    lavoro resta mensile: un servizio può prevedere attività ogni mese e una
--    fattura a trimestre. Prima il sistema aspettava una fattura ogni mese e
--    accusava un errore dove non c'era.
--  · `revenue_stream_allocations`: se un accordo copre più progetti, la quota di
--    ognuno in percentuale; la somma non supera 100. Nessuna quota = l'accordo
--    sta tutto sul suo progetto, come prima.
--
-- Prerequisiti: nessuno. Rilanciabile.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.revenue_streams ADD COLUMN IF NOT EXISTS invoice_every smallint NOT NULL DEFAULT 1;
ALTER TABLE public.revenue_streams DROP CONSTRAINT IF EXISTS revenue_streams_invoice_every_check;
ALTER TABLE public.revenue_streams ADD CONSTRAINT revenue_streams_invoice_every_check CHECK (invoice_every IN (1, 2, 3, 6, 12));

CREATE TABLE IF NOT EXISTS public.revenue_stream_allocations (
  stream_id  uuid NOT NULL REFERENCES public.revenue_streams(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  percent    numeric(5,2) NOT NULL CHECK (percent > 0 AND percent <= 100),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (stream_id, project_id)
);

-- la somma delle quote di un accordo non supera 100
CREATE OR REPLACE FUNCTION public.revenue_allocations_somma() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT COALESCE(sum(percent), 0) FROM public.revenue_stream_allocations
       WHERE stream_id = NEW.stream_id AND project_id <> NEW.project_id) + NEW.percent > 100.001 THEN
    RAISE EXCEPTION 'Le quote di un accordo non possono superare il 100%%' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS revenue_allocations_somma ON public.revenue_stream_allocations;
CREATE TRIGGER revenue_allocations_somma BEFORE INSERT OR UPDATE ON public.revenue_stream_allocations
  FOR EACH ROW EXECUTE FUNCTION public.revenue_allocations_somma();

ALTER TABLE public.revenue_stream_allocations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.revenue_stream_allocations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.revenue_stream_allocations TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- verifica: colonna 1, tabella 1, trigger 1
SELECT
  (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='revenue_streams' AND column_name='invoice_every') AS colonna,
  (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname='revenue_stream_allocations' AND c.relrowsecurity) AS tabella,
  (SELECT count(*) FROM pg_trigger WHERE tgname='revenue_allocations_somma') AS trigger;
