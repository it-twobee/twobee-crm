-- 301 — Fatture senza movimento in banca: pagata da fonte esterna, o in attesa (§538)
--
-- Una fattura che non trova riscontro nei movimenti BPM e Vivid può avere due
-- ragioni oneste: è stata pagata da un'altra fonte (contanti, carta di un socio,
-- compensazione) oppure aspetta ancora il pagamento. Prima restava «senza
-- riscontro» per sempre. Qui lo stato si scrive, con chi l'ha deciso e perché.
-- Lo stato vale solo finché in banca non c'è un raccordo: se arriva, vince la banca.
--
-- Tabella chiusa (deny-all), la leggono e la scrivono le rotte del Laboratorio col
-- service role. Prerequisiti: nessuno. Rilanciabile.
BEGIN;
CREATE TABLE IF NOT EXISTS public.invoice_bank_marks (
  invoice_id uuid PRIMARY KEY REFERENCES public.invoices(id) ON DELETE CASCADE,
  status     text NOT NULL CHECK (status IN ('pagata_esterna','in_attesa')),
  source     text NOT NULL DEFAULT '' CHECK (char_length(source) <= 80),
  note       text NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
  marked_by  uuid,
  marked_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.invoice_bank_marks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.invoice_bank_marks FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.invoice_bank_marks TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;

SELECT (SELECT count(*) FROM information_schema.tables WHERE table_name = 'invoice_bank_marks') AS tabella,
       (SELECT relrowsecurity FROM pg_class WHERE relname = 'invoice_bank_marks') AS rls,
       has_table_privilege('authenticated', 'public.invoice_bank_marks', 'SELECT') AS aperta_agli_autenticati;
