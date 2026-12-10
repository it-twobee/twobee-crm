-- 308 — Le proposte economiche in PDF sulla scheda del lead (§581).
-- Una riga per file allegato: il PDF sta su MinIO (`misc/vendite_<lead>/…`), qui restano
-- nome, dimensione e chi l'ha caricato. Il lead è la chiave esterna: eliminato il lead,
-- le righe vanno con lui (il file orfano su MinIO lo toglie `eliminaProposta`/l'eliminazione del lead).
--
-- Deny-all: RLS attiva e nessuna policy. Leggono e scrivono solo le azioni e la route
-- `/api/vendite/proposte/**`, col service role, **dopo** `requireDealAccess` — chi vede solo i
-- propri lead non apre le proposte degli altri (§430). Additiva e rilanciabile.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.sales_proposals (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id     uuid NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  file_key    text NOT NULL,
  file_name   text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 200),
  size_bytes  integer NOT NULL CHECK (size_bytes > 0),
  note        text CHECK (note IS NULL OR char_length(note) <= 500),
  uploaded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sales_proposals_deal_idx ON public.sales_proposals (deal_id, created_at DESC);

ALTER TABLE public.sales_proposals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sales_proposals FROM anon, authenticated;

COMMENT ON TABLE public.sales_proposals IS
  '§581 — proposte economiche PDF allegate a un lead. Deny-all: solo le azioni del server, dopo requireDealAccess.';

COMMIT;
