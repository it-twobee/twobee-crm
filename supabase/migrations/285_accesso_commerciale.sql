-- 285 — l'accesso «solo commerciale» (§505)
--
-- Un account `app_role = 'commerciale'` (anche fuori dal dominio) entra solo in
-- /vendite. Per la RLS è `guest`, ma «guest» non basta: fra le policy ce ne
-- sono che lasciano passare chiunque abbia una sessione. Quindi su ogni tabella
-- di `public` che non è commerciale si aggiunge una policy **restrittiva**, che
-- si somma in AND alle altre e per questo account dice sempre no. Per tutti gli
-- altri non cambia niente.
--
-- Una tabella creata dopo non ha la policy: si rilancia questa migration.
--
-- Prerequisiti: 077, 223, 264, 282. Rilanciabile.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_app_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_app_role_check CHECK (app_role IN (
  'super_admin','founder','admin','manager','senior','junior','stage','freelance',
  'partner','viewer','client','guest','commerciale'
));

ALTER TABLE public.invitations ADD COLUMN IF NOT EXISTS vede_tutti_lead boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.sales_access(p_actor uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN p.app_role IN ('super_admin','founder','admin') THEN 'admin'
    WHEN EXISTS (SELECT 1 FROM profile_permissions g WHERE g.profile_id=p.id AND g.permission='can_view_deals' AND g.granted)
      THEN CASE WHEN p.app_role='manager' THEN 'manager'
        WHEN p.app_role IN ('senior','junior','stage','freelance','partner','commerciale') THEN
          CASE WHEN EXISTS (SELECT 1 FROM profile_permissions a WHERE a.profile_id=p.id AND a.permission='can_view_all_deals' AND a.granted)
            THEN 'tutti' ELSE 'owner' END
        END
    END
  FROM profiles p WHERE p.id=p_actor AND p.is_active IS DISTINCT FROM false
$$;
REVOKE ALL ON FUNCTION public.sales_access(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sales_access(uuid) TO service_role;

-- i testi pronti del primo contatto: li legge e li scrive solo il server
CREATE TABLE IF NOT EXISTS public.sales_messaggi (
  chiave     text PRIMARY KEY CHECK (chiave IN ('email','whatsapp')),
  oggetto    text NOT NULL DEFAULT '' CHECK (char_length(oggetto) <= 200),
  testo      text NOT NULL CHECK (char_length(testo) BETWEEN 1 AND 1500),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.sales_messaggi ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sales_messaggi FROM anon, authenticated;
GRANT ALL ON public.sales_messaggi TO service_role;

CREATE OR REPLACE FUNCTION public.is_commerciale() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND app_role = 'commerciale')
$$;
REVOKE ALL ON FUNCTION public.is_commerciale() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_commerciale() TO authenticated, service_role;

DO $$
DECLARE t record;
BEGIN
  FOR t IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind IN ('r','p') AND c.relrowsecurity
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS commerciale_fuori ON public.%I', t.relname);
    -- le tabelle del commerciale tengono le loro regole di sempre
    CONTINUE WHEN t.relname IN ('profiles','profile_permissions','notifications','google_credentials',
      'deals','deal_owners','deal_activities') OR t.relname LIKE 'sales\_%';
    EXECUTE format('CREATE POLICY commerciale_fuori ON public.%I AS RESTRICTIVE FOR ALL TO authenticated '
      || 'USING (NOT (SELECT public.is_commerciale())) WITH CHECK (NOT (SELECT public.is_commerciale()))', t.relname);
  END LOOP;
END $$;

-- di sé stesso e basta
CREATE POLICY commerciale_fuori ON public.profiles AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT (SELECT public.is_commerciale()) OR id = auth.uid())
  WITH CHECK (NOT (SELECT public.is_commerciale()) OR id = auth.uid());
CREATE POLICY commerciale_fuori ON public.profile_permissions AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT (SELECT public.is_commerciale()) OR profile_id = auth.uid())
  WITH CHECK (NOT (SELECT public.is_commerciale()));
CREATE POLICY commerciale_fuori ON public.notifications AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT (SELECT public.is_commerciale()) OR user_id = auth.uid() OR profile_id = auth.uid())
  WITH CHECK (NOT (SELECT public.is_commerciale()) OR user_id = auth.uid() OR profile_id = auth.uid());

DROP POLICY IF EXISTS commerciale_fuori ON storage.objects;
CREATE POLICY commerciale_fuori ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT (SELECT public.is_commerciale())) WITH CHECK (NOT (SELECT public.is_commerciale()));

-- il promemoria porta nel portale di chi lo riceve (come la 264, con /vendite)
CREATE OR REPLACE FUNCTION public.sales_promemoria_followup()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_n integer;
BEGIN
  WITH dovuti AS (
    SELECT a.id, a.deal_id, a.created_by, a.occurred_at, a.content, d.company_name, p.app_role
      FROM public.deal_activities a
      JOIN public.deals d    ON d.id = a.deal_id
      JOIN public.profiles p ON p.id = a.created_by
     WHERE a.type = 'followup' AND a.stato = 'in_programma'
       AND a.google_event_id IS NULL
       AND a.occurred_at <= now() + interval '15 minutes'
       AND a.occurred_at >  now() - interval '1 hour'
       AND p.is_active IS DISTINCT FROM false
       AND NOT EXISTS (SELECT 1 FROM public.sales_promemoria s WHERE s.activity_id = a.id)
  ), segnati AS (
    INSERT INTO public.sales_promemoria (activity_id)
    SELECT id FROM dovuti
    ON CONFLICT (activity_id) DO NOTHING
    RETURNING activity_id
  )
  INSERT INTO public.notifications (user_id, profile_id, type, title, body, link)
  SELECT d.created_by, d.created_by, 'followup_reminder',
         'Follow-up alle ' || to_char(d.occurred_at AT TIME ZONE 'Europe/Rome', 'HH24:MI') || ' · ' || d.company_name,
         COALESCE(NULLIF(d.content, ''), 'Follow-up'),
         CASE WHEN d.app_role IN ('super_admin','founder','admin') THEN '/commerciale'
              WHEN d.app_role = 'commerciale' THEN '/vendite/pipeline'
              ELSE '/workspace/commerciale' END
           || '?lead=' || d.deal_id
    FROM dovuti d JOIN segnati s ON s.activity_id = d.id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $$;
REVOKE ALL ON FUNCTION public.sales_promemoria_followup() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sales_promemoria_followup() TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- verifica: la prima colonna dice quante tabelle sono chiuse; le due liste
-- devono essere vuote (la seconda: tabelle senza RLS, che la policy non copre)
SELECT
  (SELECT count(*) FROM pg_policies WHERE policyname = 'commerciale_fuori') AS chiuse,
  (SELECT pg_get_functiondef('public.sales_access(uuid)'::regprocedure) LIKE '%commerciale%') AS accesso,
  (SELECT string_agg(c.relname, ', ') FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind IN ('r','p') AND NOT c.relrowsecurity) AS senza_rls,
  (SELECT string_agg(c.relname, ', ') FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind IN ('v','m') AND has_table_privilege('authenticated', c.oid, 'SELECT')
      AND NOT COALESCE(c.reloptions::text ILIKE '%security_invoker=%t%' OR c.reloptions::text ILIKE '%security_invoker=on%', false)) AS viste_da_guardare;
