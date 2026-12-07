-- XXX — Un progetto può rientrare in un accordo senza quota del prezzo (incluso nel pacchetto)
--
-- `share_pct` ammetteva solo valori > 0. Un progetto già consegnato e incluso nel
-- canone di un altro (es. il sito web dentro il canone growth) deve restare
-- collegato all'accordo con quota 0: non divide il prezzo, ma i suoi costi e il
-- suo stato continuano a leggere l'accordo.
--
-- Prerequisiti: 188. Rilanciabile.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.revenue_stream_projects DROP CONSTRAINT IF EXISTS revenue_stream_projects_share_pct_check;
ALTER TABLE public.revenue_stream_projects ADD CONSTRAINT revenue_stream_projects_share_pct_check
  CHECK (share_pct IS NULL OR (share_pct >= 0 AND share_pct <= 1));
NOTIFY pgrst, 'reload schema';
COMMIT;

SELECT pg_get_constraintdef(oid) AS vincolo FROM pg_constraint WHERE conname = 'revenue_stream_projects_share_pct_check';
