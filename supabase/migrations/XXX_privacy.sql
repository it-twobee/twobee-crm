-- XXX — Privacy: informativa, consensi e registro delle accettazioni (§524)
--
-- `privacy_versions`: ogni versione dell'informativa e dei consensi, scritta da
-- chi amministra e **pubblicata** quando è pronta. Pubblicare una versione nuova
-- chiede a tutti di accettarla di nuovo al prossimo accesso.
-- `privacy_consents`: chi ha accettato quale versione, quando, e quali consensi.
--
-- Tutto passa dal server: RLS accesa, nessuna policy, nessun permesso ad anon e
-- authenticated. Prerequisiti: nessuno. Rilanciabile.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.privacy_versions (
  version      integer PRIMARY KEY CHECK (version > 0),
  informativa  text NOT NULL CHECK (char_length(btrim(informativa)) BETWEEN 1 AND 40000),
  consensi     jsonb NOT NULL DEFAULT '[]'::jsonb,
  dati         jsonb NOT NULL DEFAULT '{}'::jsonb,
  published_at timestamptz,
  created_by   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.privacy_consents (
  profile_id  uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  version     integer NOT NULL REFERENCES public.privacy_versions(version) ON DELETE CASCADE,
  accepted    jsonb NOT NULL DEFAULT '[]'::jsonb,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (profile_id, version)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['privacy_versions','privacy_consents'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- verifica: 2 tabelle, 0 permessi agli autenticati
SELECT
  (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname IN ('privacy_versions','privacy_consents') AND c.relrowsecurity) AS tabelle,
  (SELECT count(*) FROM information_schema.role_table_grants
    WHERE table_schema='public' AND table_name IN ('privacy_versions','privacy_consents') AND grantee IN ('anon','authenticated')) AS permessi_aperti;
