-- XXX — Social: chi approva, cosa vuol dire «approvato», e il rigetto di un feedback (§530)
--
--  · nessuno approva un PED che ha caricato lui: la verifica è di un altro;
--  · «approvato internamente», «approvato dal cliente» e «pubblicato» sono tre
--    cose diverse: nasce lo stato `pubblicato`, che si registra dopo l'ok del cliente;
--  · il rigetto di un feedback da parte della SMM **non lo chiude**: resta da
--    decidere a chi ha chiesto la modifica, che lo accetta (`chiuso`) o lo riapre.
--
-- Prerequisiti: 286, XXX_social_flusso. Rilanciabile.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.social_peds DROP CONSTRAINT IF EXISTS social_peds_status_check;
ALTER TABLE public.social_peds ADD CONSTRAINT social_peds_status_check CHECK (status IN
  ('brainstorming','da_caricare','bozza','in_revisione','modifiche','approvato','cliente','approvato_cliente','pubblicato'));

ALTER TABLE public.social_ped_events DROP CONSTRAINT IF EXISTS social_ped_events_kind_check;
ALTER TABLE public.social_ped_events ADD CONSTRAINT social_ped_events_kind_check CHECK (kind IN
  ('brainstorming','bozza','consegna','invio','modifiche','approvazione','invio_cliente','approvazione_cliente','pubblicazione','scadenza','risposta'));

ALTER TABLE public.social_ped_feedback DROP CONSTRAINT IF EXISTS social_ped_feedback_status_check;
ALTER TABLE public.social_ped_feedback ADD CONSTRAINT social_ped_feedback_status_check CHECK (status IN ('aperto','in_carico','risolto','rigettato','chiuso'));

CREATE OR REPLACE FUNCTION public.social_ped_decidi(p_actor uuid, p_ped uuid, p_azione text, p_attesa integer, p_nota text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ped social_peds%ROWTYPE; v_ruolo text; v_nota text := NULLIF(btrim(COALESCE(p_nota,'')),''); v_stato text; v_kind text; v_autore uuid;
BEGIN
  SELECT * INTO v_ped FROM social_peds WHERE id = p_ped FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PED non disponibile' USING ERRCODE = 'P0001'; END IF;
  v_ruolo := public.social_pretendi(p_actor, v_ped.client_id);
  IF v_ped.current_version = 0 THEN RAISE EXCEPTION 'Prima carica il PDF o il link Canva' USING ERRCODE = 'P0001'; END IF;
  IF v_ped.current_version IS DISTINCT FROM p_attesa THEN
    RAISE EXCEPTION 'Il PED è cambiato: ricarica la versione corrente prima di decidere' USING ERRCODE = 'P0001';
  END IF;
  IF char_length(COALESCE(v_nota,'')) > 2000 THEN RAISE EXCEPTION 'Testo troppo lungo' USING ERRCODE = 'P0001'; END IF;
  IF p_azione = 'invia' THEN
    IF v_ped.status <> 'bozza' THEN
      RAISE EXCEPTION 'Si invia solo una bozza: dopo le modifiche carica una versione aggiornata' USING ERRCODE = 'P0001';
    END IF;
    v_stato := 'in_revisione'; v_kind := 'invio';
  ELSE
    IF v_ruolo = 'staff' THEN RAISE EXCEPTION 'La revisione è di admin e manager' USING ERRCODE = 'P0001'; END IF;
    IF p_azione = 'modifiche' THEN
      IF v_nota IS NULL THEN RAISE EXCEPTION 'Indica quali modifiche servono' USING ERRCODE = 'P0001'; END IF;
      v_stato := 'modifiche'; v_kind := 'modifiche';
    ELSIF p_azione = 'approva' AND v_ped.status = 'in_revisione' THEN
      -- §530 — la verifica è di un altro: chi ha caricato la versione non la approva
      SELECT author_id INTO v_autore FROM social_ped_versions WHERE ped_id = p_ped AND number = v_ped.current_version;
      IF v_autore IS NOT DISTINCT FROM p_actor THEN
        RAISE EXCEPTION 'Non puoi approvare un PED che hai caricato tu: serve la verifica di un altro' USING ERRCODE = 'P0001';
      END IF;
      v_stato := 'approvato'; v_kind := 'approvazione';
    ELSIF p_azione = 'invio_cliente' AND v_ped.status = 'approvato' THEN
      v_stato := 'cliente'; v_kind := 'invio_cliente';
    ELSIF p_azione = 'approva_cliente' AND v_ped.status = 'cliente' THEN
      IF v_nota IS NULL THEN RAISE EXCEPTION 'Serve il riferimento alla decisione del cliente' USING ERRCODE = 'P0001'; END IF;
      v_stato := 'approvato_cliente'; v_kind := 'approvazione_cliente';
    ELSIF p_azione = 'pubblica' AND v_ped.status = 'approvato_cliente' THEN
      v_stato := 'pubblicato'; v_kind := 'pubblicazione';
    ELSE
      RAISE EXCEPTION 'Azione non disponibile in questo stato: ricarica il PED' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  UPDATE social_peds SET status = v_stato, updated_at = now() WHERE id = p_ped;
  INSERT INTO social_ped_events (ped_id, version, kind, note, actor_id) VALUES (p_ped, v_ped.current_version, v_kind, v_nota, p_actor);
END $$;

-- chi ha chiesto la modifica decide sul rigetto: lo accetta (chiuso) o lo riapre
CREATE OR REPLACE FUNCTION public.social_feedback_decidi_rigetto(p_actor uuid, p_id uuid, p_accetta boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v social_ped_feedback%ROWTYPE; v_client uuid;
BEGIN
  IF COALESCE(public.social_ruolo(p_actor), '') NOT IN ('direzione','gestione') THEN
    RAISE EXCEPTION 'Il rigetto lo decidono admin e manager' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v FROM social_ped_feedback WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Questo feedback non c’è più' USING ERRCODE = 'P0001'; END IF;
  IF v.status <> 'rigettato' THEN RAISE EXCEPTION 'Non c’è un rigetto da decidere' USING ERRCODE = 'P0001'; END IF;
  SELECT client_id INTO v_client FROM social_peds WHERE id = v.ped_id;
  PERFORM public.social_pretendi(p_actor, v_client);
  UPDATE social_ped_feedback SET status = CASE WHEN p_accetta THEN 'chiuso' ELSE 'aperto' END WHERE id = p_id;
  INSERT INTO social_ped_events (ped_id, version, kind, note, actor_id)
    VALUES (v.ped_id, v.version, 'risposta', CASE WHEN p_accetta THEN 'rigetto accettato' ELSE 'rigetto respinto: riaperto' END, p_actor);
END $$;

DO $$
BEGIN
  REVOKE ALL ON FUNCTION public.social_feedback_decidi_rigetto(uuid,uuid,boolean) FROM PUBLIC, anon, authenticated;
  GRANT EXECUTE ON FUNCTION public.social_feedback_decidi_rigetto(uuid,uuid,boolean) TO service_role;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- verifica: tutte e tre devono dire true
SELECT
  (SELECT pg_get_constraintdef(oid) LIKE '%pubblicato%' FROM pg_constraint WHERE conname = 'social_peds_status_check') AS stato_pubblicato,
  (SELECT pg_get_functiondef('public.social_ped_decidi(uuid,uuid,text,integer,text)'::regprocedure) LIKE '%che hai caricato tu%') AS niente_autoapprovazione,
  (SELECT count(*) = 1 FROM pg_proc WHERE proname = 'social_feedback_decidi_rigetto') AS rigetto_deciso;
