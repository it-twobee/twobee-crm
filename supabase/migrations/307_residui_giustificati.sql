-- 307 — Il residuo di un movimento si può giustificare con una nota (§568)
--
-- Un movimento coperto in parte restava «da lavorare» anche quando il resto era
-- spiegato (IVA rimborsata, quota di una distinta). La nota vale per quella
-- cifra: se il residuo cambia, il movimento torna in lista. Non tocca importi.
-- La scrive solo il server (service role): nessuna policy.
CREATE TABLE IF NOT EXISTS public.bank_residual_notes (
  tx_id      uuid PRIMARY KEY REFERENCES public.bank_transactions(id) ON DELETE CASCADE,
  amount     numeric(12,2) NOT NULL CHECK (amount > 0),
  note       text NOT NULL CHECK (length(btrim(note)) BETWEEN 3 AND 500),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.bank_residual_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bank_residual_notes FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.bank_residual_notes TO service_role;
NOTIFY pgrst, 'reload schema';

-- verifica: true, 0, 0
SELECT c.relrowsecurity AS rls,
  (SELECT count(*) FROM pg_policies WHERE tablename = 'bank_residual_notes') AS policy,
  (SELECT count(*) FROM (VALUES ('anon'), ('authenticated')) r(n) WHERE has_table_privilege(r.n, c.oid, 'SELECT')) AS aperte
FROM pg_class c WHERE c.oid = 'public.bank_residual_notes'::regclass;
