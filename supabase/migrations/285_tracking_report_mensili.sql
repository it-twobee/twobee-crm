-- 285 — Report mensili caricati a mano nel tab Report del tracking (§505, docs/tracking.md).
-- Il report non si genera più da GA4, Meta e Klaviyo: lo prepara Claude Code
-- (HTML o PDF) e si carica mese per mese. Il file sta su MinIO
-- (`tracking-report/<cliente>/<mese>/…`), la riga tiene il blocco dati letto
-- dall'HTML, da cui si fa il confronto col mese precedente.
--
-- Una riga per cliente e mese: ricaricare lo stesso mese la sostituisce, e
-- l'action lo fa solo dopo una conferma esplicita. Stessa regola delle altre
-- tabelle tracking non segrete (217): RLS `is_staff()`; le action scrivono col
-- service role dopo `requireStaff()`.
--
-- Prerequisiti: 217 (tracking). Additiva, rilanciabile, non riscrive funzioni.
-- La pulizia di chiavi, report API e Klaviyo è a parte: 286_tracking_pulizia.sql.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.tracking_monthly_reports (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id   UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  month       TEXT NOT NULL CHECK (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  kind        TEXT NOT NULL CHECK (kind IN ('html','pdf')),
  filename    TEXT NOT NULL CHECK (char_length(filename) BETWEEN 1 AND 200),
  size        INTEGER NOT NULL CHECK (size > 0),
  object_key  TEXT NOT NULL UNIQUE CHECK (object_key ~ '^tracking-report/'),
  -- blocco dati del report HTML; null per un PDF o un HTML senza blocco
  data        JSONB,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  UNIQUE (client_id, month)
);

CREATE INDEX IF NOT EXISTS idx_tracking_monthly_reports_client ON public.tracking_monthly_reports (client_id, month DESC);

ALTER TABLE public.tracking_monthly_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tracking_monthly_reports_staff ON public.tracking_monthly_reports;
CREATE POLICY tracking_monthly_reports_staff ON public.tracking_monthly_reports
  FOR ALL TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());

COMMIT;

-- verifica
SELECT tablename, rowsecurity FROM pg_tables
WHERE schemaname = 'public' AND tablename = 'tracking_monthly_reports';
