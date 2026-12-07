-- 306 — L'account «solo Social» scrive nell'area file dei clienti assegnati (§536)
--
-- La rotta lo accettava già, il database no: `portal_assert_staff_actor` (251) e
-- `portal_material_actor` (254) ammettono solo il team interno, quindi caricare
-- e creare cartelle rispondeva «accesso non consentito».
--
-- Si apre SOLO per il cliente assegnato (`social_assignments`) e non nascosto, e
-- solo nello spazio del team. Che tocchi soltanto la roba propria lo decidono le
-- rotte `/api/area-cliente/**`, uniche a chiamare queste funzioni (service role).
BEGIN;
SET LOCAL lock_timeout = '5s';

-- se in produzione le due funzioni non sono quelle attese, ci si ferma
DO $$
BEGIN
  IF pg_get_functiondef('public.portal_assert_staff_actor(uuid)'::regprocedure) NOT LIKE '%Solo il team interno carica%'
    OR pg_get_functiondef('public.portal_material_actor(uuid)'::regprocedure) NOT LIKE '%Solo il team interno organizza%' THEN
    RAISE EXCEPTION 'Le funzioni dell’area file in produzione non sono quelle della 251/254: non si riscrivono';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.portal_smm_ha_cliente(p_actor uuid, p_client uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles p
    JOIN public.social_assignments s ON s.smm_id = p.id AND s.client_id = p_client
    JOIN public.clients c ON c.id = s.client_id AND c.workspace_hidden IS NOT TRUE
    WHERE p.id = p_actor AND p.app_role = 'smm' AND p.is_active IS DISTINCT FROM false)
$$;

CREATE OR REPLACE FUNCTION public.portal_assert_staff_actor(p_actor uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_actor
    AND p.is_active IS DISTINCT FROM false
    AND (p.app_role IN ('super_admin','founder','admin','manager','senior','junior','stage','smm') OR p.role = 'admin')) THEN
    RAISE EXCEPTION 'Solo il team interno carica nell’area di un cliente' USING ERRCODE = '42501';
  END IF;
END;
$$;

-- il confine per azienda del «solo Social»: la funzione sopra non sa di che cliente si tratta
CREATE OR REPLACE FUNCTION public.portal_guard_material_social()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = NEW.uploaded_by AND p.app_role = 'smm')
    AND (NEW.source <> 'team' OR NOT public.portal_smm_ha_cliente(NEW.uploaded_by, NEW.client_id)) THEN
    RAISE EXCEPTION 'Cliente non assegnato' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS portal_guard_material_social ON public.portal_materials;
CREATE TRIGGER portal_guard_material_social BEFORE INSERT ON public.portal_materials
  FOR EACH ROW EXECUTE FUNCTION public.portal_guard_material_social();

CREATE OR REPLACE FUNCTION public.portal_material_actor(p_client uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE actor uuid; admin boolean;
BEGIN
  actor := nullif(nullif(current_setting('request.headers', true), '')::jsonb->>'x-actor-id', '')::uuid;
  IF public.portal_smm_ha_cliente(actor, p_client) THEN RETURN actor; END IF;
  SELECT p.role = 'admin' INTO admin FROM public.profiles p WHERE p.id = actor
    AND p.is_active IS DISTINCT FROM false
    AND (p.app_role IN ('super_admin','founder','admin','manager','senior','junior','stage') OR p.role = 'admin');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Solo il team interno organizza l’area di un cliente' USING ERRCODE = '42501';
  END IF;
  IF NOT admin AND EXISTS (SELECT 1 FROM public.clients c WHERE c.id = p_client AND c.workspace_hidden IS TRUE) THEN
    RAISE EXCEPTION 'Azienda non disponibile' USING ERRCODE = '42501';
  END IF;
  RETURN actor;
END;
$$;

REVOKE ALL ON FUNCTION public.portal_smm_ha_cliente(uuid,uuid), public.portal_assert_staff_actor(uuid),
  public.portal_guard_material_social(), public.portal_material_actor(uuid) FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- verifica: devono essere true, true, 0
SELECT
  pg_get_functiondef('public.portal_assert_staff_actor(uuid)'::regprocedure) LIKE '%''smm''%' AS carica,
  EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'portal_guard_material_social') AS confine,
  (SELECT count(*) FROM (VALUES ('anon'), ('authenticated')) r(n)
    WHERE has_function_privilege(r.n, 'public.portal_material_actor(uuid)', 'EXECUTE')) AS aperte;
