-- 293 — Manager vendite: governa le vendite e nient'altro (§523)
--
-- Non è un ruolo nuovo: è un permesso (`is_sales_manager`) su un account
-- «commerciale». Chi lo ha vede tutta la pipeline, assegna gli owner, passa alla
-- delivery e invita altri commerciali — dentro /vendite, senza uscirne. Lo
-- nominano solo admin e super admin.
--
-- Prerequisiti: 285, 291_it_manager (il vincolo dei permessi). Rilanciabile.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.profile_permissions DROP CONSTRAINT IF EXISTS profile_permissions_permission_check;
ALTER TABLE public.profile_permissions ADD CONSTRAINT profile_permissions_permission_check CHECK (permission IN (
  'can_view_full_financials','can_view_macro_revenue','can_view_manager_economics',
  'can_view_deals','can_view_all_deals','can_view_team_data','can_view_strategy',
  'can_approve_hr','can_configure_workspace','can_manage_partners','is_it_manager','is_sales_manager'
));

CREATE OR REPLACE FUNCTION public.sales_access(p_actor uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN p.app_role IN ('super_admin','founder','admin') THEN 'admin'
    WHEN p.app_role = 'commerciale' AND EXISTS (SELECT 1 FROM profile_permissions m WHERE m.profile_id=p.id AND m.permission='is_sales_manager' AND m.granted)
      THEN 'manager'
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

NOTIFY pgrst, 'reload schema';
COMMIT;

-- verifica: tutte e due devono dire true
SELECT
  (SELECT pg_get_constraintdef(oid) LIKE '%is_sales_manager%' FROM pg_constraint WHERE conname = 'profile_permissions_permission_check') AS vincolo,
  (SELECT pg_get_functiondef('public.sales_access(uuid)'::regprocedure) LIKE '%is_sales_manager%') AS funzione;
