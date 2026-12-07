-- 298 — Ripartizione degli accordi: una tabella sola, quella del ponte (§531)
--
-- La 188 aveva già `revenue_stream_projects` con `share_pct` (quota di ogni
-- progetto, in frazioni di 1; NULL = parti uguali). La tabella
-- `revenue_stream_allocations` creata con la migration degli accordi la
-- duplicava: si toglie, e le quote stanno dove le legge il motore. In più un
-- trigger impedisce che le quote di un accordo superino il 100%.
--
-- Prerequisiti: 188, 296_fatturazione_accordi. Rilanciabile.
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP TRIGGER IF EXISTS revenue_allocations_somma ON public.revenue_stream_allocations;
DROP TABLE IF EXISTS public.revenue_stream_allocations;
DROP FUNCTION IF EXISTS public.revenue_allocations_somma();

CREATE OR REPLACE FUNCTION public.rsp_somma_quote() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.share_pct IS NOT NULL AND (
       SELECT COALESCE(sum(share_pct), 0) FROM public.revenue_stream_projects
        WHERE stream_id = NEW.stream_id AND project_id <> NEW.project_id
     ) + NEW.share_pct > 1.0001 THEN
    RAISE EXCEPTION 'Le quote di un accordo non possono superare il 100%%' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS rsp_somma_quote ON public.revenue_stream_projects;
CREATE TRIGGER rsp_somma_quote BEFORE INSERT OR UPDATE ON public.revenue_stream_projects
  FOR EACH ROW EXECUTE FUNCTION public.rsp_somma_quote();

REVOKE ALL ON public.revenue_stream_projects FROM anon;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- verifica: tabella vecchia 0, trigger 1
SELECT
  (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname='revenue_stream_allocations') AS tabella_vecchia,
  (SELECT count(*) FROM pg_trigger WHERE tgname='rsp_somma_quote') AS trigger_quote;
