-- 303 — Conto crediti d'imposta: cessioni ricevute, fatture che chiudono, utilizzi in F24
--
-- Un cliente salda una fattura cedendo un credito d'imposta: in banca non entra niente, ma
-- l'azienda ha un credito da compensare negli F24. Qui è un conto a sé: le entrate sono le
-- cessioni (ognuna chiude le fatture emesse che indica), le uscite sono le compensazioni.
-- Saldo = cessioni − utilizzi (a mano o con un F24 pagato con i crediti).
--
-- Tabelle chiuse (deny-all): le scrivono e le leggono solo le rotte del Laboratorio col service role.
-- Prerequisiti: 215 (f24_documents) e `invoice_bank_marks`. Rilanciabile.
BEGIN;
CREATE TABLE IF NOT EXISTS public.tax_credits (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assigned_on date NOT NULL,
  grantor     text NOT NULL CHECK (char_length(grantor) BETWEEN 1 AND 120),
  kind        text NOT NULL DEFAULT '' CHECK (char_length(kind) <= 120),
  amount      numeric(14,2) NOT NULL CHECK (amount > 0),
  -- null = nessuna scadenza di utilizzo; dove c'è (rate annuali) il saldo la separa
  expires_on  date,
  note        text NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
  created_by  uuid,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.tax_credit_invoices (
  credit_id  uuid NOT NULL REFERENCES public.tax_credits(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  amount     numeric(14,2) NOT NULL CHECK (amount > 0),
  PRIMARY KEY (credit_id, invoice_id)
);
-- una fattura si chiude con una cessione sola
CREATE UNIQUE INDEX IF NOT EXISTS tax_credit_invoices_invoice_uq ON public.tax_credit_invoices(invoice_id);
CREATE TABLE IF NOT EXISTS public.tax_credit_uses (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  credit_id uuid REFERENCES public.tax_credits(id) ON DELETE SET NULL,
  used_on   date NOT NULL,
  amount    numeric(14,2) NOT NULL CHECK (amount > 0),
  note      text NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
  f24_id    uuid REFERENCES public.f24_documents(id) ON DELETE SET NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- come si è pagato un F24: il conto in banca (default) o i crediti d'imposta
ALTER TABLE public.f24_documents ADD COLUMN IF NOT EXISTS paid_via text NOT NULL DEFAULT 'banca'
  CHECK (paid_via IN ('banca','crediti'));
ALTER TABLE public.tax_credits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_credit_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_credit_uses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tax_credits, public.tax_credit_invoices, public.tax_credit_uses FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tax_credits, public.tax_credit_invoices, public.tax_credit_uses TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;

SELECT (SELECT count(*) FROM information_schema.tables WHERE table_name IN ('tax_credits','tax_credit_invoices','tax_credit_uses')) AS tabelle,
       (SELECT count(*) FROM information_schema.columns WHERE table_name = 'f24_documents' AND column_name = 'paid_via') AS colonna;
