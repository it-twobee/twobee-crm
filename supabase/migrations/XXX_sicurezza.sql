-- XXX — Sicurezza: a chi si chiede il codice a due passaggi (§525)
--
-- Una riga sola: la politica del codice di verifica (app di autenticazione).
-- `nessuno` = chi lo attiva da sé lo usa, nessuno è obbligato (default);
-- `admin` = obbligatorio per admin e super admin; `tutti` = per tutto lo staff.
-- Lo legge e lo scrive il server. Prerequisiti: nessuno. Rilanciabile.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.security_settings (
  id           boolean PRIMARY KEY DEFAULT true CHECK (id),
  mfa_required text NOT NULL DEFAULT 'nessuno' CHECK (mfa_required IN ('nessuno','admin','tutti')),
  updated_by   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at   timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.security_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.security_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.security_settings FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.security_settings TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- verifica: deve dire nessuno
SELECT mfa_required FROM public.security_settings;
