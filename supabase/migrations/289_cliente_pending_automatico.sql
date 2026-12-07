-- 289 — Il cliente passa a «in pending» quando non ha più progetti attivi (§176)
--
-- Regola: un cliente `stabile` o `in_bilico`, non interno, che ha almeno un progetto e nessuno
-- attivo o in avvio (`active`, `draft`) passa a `pending` e segna `paused_at`. Quando un progetto
-- diventa `active` e il cliente è `pending`, torna `stabile`. Un pending messo a mano su un cliente
-- con progetti attivi NON si tocca: la regola scatta solo quando cambia un progetto.
-- Non tocca lead, persi, partner né gli interni.
-- Additiva: una funzione e un trigger su `projects`. Non riallinea i clienti esistenti (vedi sotto).
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.client_pending_sync() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  cid uuid;
  lbl text;
  internal boolean;
  total int;
  vivi int;
BEGIN
  cid := COALESCE(NEW.client_id, OLD.client_id);
  IF cid IS NULL THEN RETURN COALESCE(NEW, OLD); END IF;
  SELECT client_label, COALESCE(is_internal, false) INTO lbl, internal FROM public.clients WHERE id = cid;
  IF NOT FOUND OR internal THEN RETURN COALESCE(NEW, OLD); END IF;

  SELECT count(*) FILTER (WHERE deleted_at IS NULL),
         count(*) FILTER (WHERE deleted_at IS NULL AND status IN ('active', 'draft'))
    INTO total, vivi FROM public.projects WHERE client_id = cid;

  IF lbl IN ('stabile', 'in_bilico') AND total > 0 AND vivi = 0 THEN
    UPDATE public.clients SET client_label = 'pending', paused_at = now() WHERE id = cid;
  ELSIF lbl = 'pending' AND TG_OP <> 'DELETE' AND NEW.status = 'active' AND NEW.deleted_at IS NULL THEN
    UPDATE public.clients SET client_label = 'stabile', paused_at = NULL WHERE id = cid;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

REVOKE ALL ON FUNCTION public.client_pending_sync() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS client_pending_sync ON public.projects;
CREATE TRIGGER client_pending_sync AFTER INSERT OR DELETE OR UPDATE OF status, deleted_at, client_id ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.client_pending_sync();

NOTIFY pgrst, 'reload schema';
COMMIT;

-- verifica: trigger 1; clienti che oggi la regola metterebbe in pending (non li tocca: serve un cambio su un progetto)
SELECT (SELECT count(*) FROM pg_trigger WHERE tgname = 'client_pending_sync') AS trigger_presente,
       (SELECT string_agg(coalesce(c.display_name, c.company_name), ', ') FROM public.clients c
         WHERE c.client_label IN ('stabile','in_bilico') AND NOT COALESCE(c.is_internal,false)
           AND EXISTS (SELECT 1 FROM public.projects p WHERE p.client_id = c.id AND p.deleted_at IS NULL)
           AND NOT EXISTS (SELECT 1 FROM public.projects p WHERE p.client_id = c.id AND p.deleted_at IS NULL AND p.status IN ('active','draft'))) AS da_mettere_in_pending;
