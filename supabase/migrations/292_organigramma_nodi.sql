-- 292 — Organigramma a nodi: chi dipende da chi, e dove sta il nodo (§521)
--
-- Le unità diventano nodi di un grafico: `parent_id` dice da quale unità
-- dipendono (nessuna = in cima), `pos_x`/`pos_y` dove l'ha messa chi l'ha
-- spostata (vuote = le dispone il disegno). Nessun dato esistente cambia.
--
-- Prerequisiti: 061. Rilanciabile.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.org_units ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES public.org_units(id) ON DELETE SET NULL;
ALTER TABLE public.org_units ADD COLUMN IF NOT EXISTS pos_x integer;
ALTER TABLE public.org_units ADD COLUMN IF NOT EXISTS pos_y integer;
ALTER TABLE public.org_units DROP CONSTRAINT IF EXISTS org_units_no_self_parent;
ALTER TABLE public.org_units ADD CONSTRAINT org_units_no_self_parent CHECK (parent_id IS NULL OR parent_id <> id);
CREATE INDEX IF NOT EXISTS idx_org_units_parent ON public.org_units(parent_id);

NOTIFY pgrst, 'reload schema';
COMMIT;

-- verifica: 3 colonne
SELECT count(*) AS colonne FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'org_units' AND column_name IN ('parent_id','pos_x','pos_y');
