-- 287 — l'accesso «solo Social» (§509)
--
-- Un account `app_role = 'smm'` (anche fuori dal dominio) entra solo in /smm e
-- vede i clienti che gli vengono assegnati. Come per il commerciale (285): per
-- la RLS è `guest`, e in più una policy **restrittiva** su ogni tabella di
-- `public` gli dice no. I dati di Social li legge il server.
--
-- Una tabella creata dopo non ha la policy: si rilancia questa migration.
--
-- Prerequisiti: 285, 286. Rilanciabile. Riscrive solo `social_ruolo` (286).
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_app_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_app_role_check CHECK (app_role IN (
  'super_admin','founder','admin','manager','senior','junior','stage','freelance',
  'partner','viewer','client','guest','commerciale','smm'
));

CREATE OR REPLACE FUNCTION public.social_ruolo(p_actor uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN p.is_active IS FALSE OR p.app_role = 'viewer' THEN NULL
    -- «solo Social»: lavora i clienti assegnati, e non governa niente
    WHEN p.app_role = 'smm' THEN 'staff'
    WHEN p.role NOT IN ('admin','team') THEN NULL
    WHEN p.app_role IN ('super_admin','founder','admin') THEN 'direzione'
    WHEN p.role = 'admin' OR p.app_role = 'manager' THEN 'gestione'
    ELSE 'staff' END
  FROM profiles p WHERE p.id = p_actor
$$;
REVOKE ALL ON FUNCTION public.social_ruolo(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.social_ruolo(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.is_solo_social() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND app_role = 'smm')
$$;
REVOKE ALL ON FUNCTION public.is_solo_social() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_solo_social() TO authenticated, service_role;

DO $$
DECLARE t record;
BEGIN
  FOR t IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind IN ('r','p') AND c.relrowsecurity
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS smm_fuori ON public.%I', t.relname);
    CONTINUE WHEN t.relname IN ('profiles','profile_permissions','notifications');
    EXECUTE format('CREATE POLICY smm_fuori ON public.%I AS RESTRICTIVE FOR ALL TO authenticated '
      || 'USING (NOT (SELECT public.is_solo_social())) WITH CHECK (NOT (SELECT public.is_solo_social()))', t.relname);
  END LOOP;
END $$;

-- di sé stesso e basta
CREATE POLICY smm_fuori ON public.profiles AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT (SELECT public.is_solo_social()) OR id = auth.uid())
  WITH CHECK (NOT (SELECT public.is_solo_social()) OR id = auth.uid());
CREATE POLICY smm_fuori ON public.profile_permissions AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT (SELECT public.is_solo_social()) OR profile_id = auth.uid())
  WITH CHECK (NOT (SELECT public.is_solo_social()));
CREATE POLICY smm_fuori ON public.notifications AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT (SELECT public.is_solo_social()) OR user_id = auth.uid() OR profile_id = auth.uid())
  WITH CHECK (NOT (SELECT public.is_solo_social()) OR user_id = auth.uid() OR profile_id = auth.uid());

DROP POLICY IF EXISTS smm_fuori ON storage.objects;
CREATE POLICY smm_fuori ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT (SELECT public.is_solo_social())) WITH CHECK (NOT (SELECT public.is_solo_social()));

NOTIFY pgrst, 'reload schema';
COMMIT;

-- verifica: tabelle chiuse (un numero grande), ruolo riconosciuto, funzione ancora chiusa
SELECT
  (SELECT count(*) FROM pg_policies WHERE policyname = 'smm_fuori') AS chiuse,
  (SELECT pg_get_functiondef('public.social_ruolo(uuid)'::regprocedure) LIKE '%''smm''%') AS ruolo,
  has_function_privilege('authenticated', 'public.social_ruolo(uuid)', 'EXECUTE') AS aperta_agli_autenticati;
