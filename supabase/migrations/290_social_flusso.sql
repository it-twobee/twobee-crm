-- 290 — Social: flusso del PED, un solo file, feedback puntuale, calendario (§516)
--
--   · Brainstorming interno → Da consegnare → In verifica → Da revisionare → Approvato
--   · di un PED si conserva solo l'ultimo file: le versioni restano, senza byte
--   · il feedback è una riga per punto (post, titolo), con la risposta di chi lavora
--   · il calendario del mese si genera da sé: qui stanno solo le modifiche
--
-- Prerequisiti: 286, 287. Rilanciabile.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.social_peds DROP CONSTRAINT IF EXISTS social_peds_status_check;
ALTER TABLE public.social_peds ADD CONSTRAINT social_peds_status_check CHECK (status IN
  ('brainstorming','da_caricare','bozza','in_revisione','modifiche','approvato','cliente','approvato_cliente'));
ALTER TABLE public.social_peds ALTER COLUMN status SET DEFAULT 'brainstorming';

-- un file superato si toglie dallo storage; la versione resta
ALTER TABLE public.social_ped_versions ADD COLUMN IF NOT EXISTS removed_at timestamptz;
ALTER TABLE public.social_ped_versions DROP CONSTRAINT IF EXISTS social_ped_versions_source;
ALTER TABLE public.social_ped_versions ADD CONSTRAINT social_ped_versions_source CHECK (
  (kind = 'canva' AND canva_url ~ '^https://(www\.)?canva\.com/design/[^[:space:]]+$' AND storage_key IS NULL)
  OR (kind = 'pdf' AND canva_url IS NULL AND file_name IS NOT NULL AND size > 0 AND size <= 26214400 AND sha256 ~ '^[0-9a-f]{64}$'
      AND ((storage_key LIKE 'social/%' AND removed_at IS NULL) OR (storage_key IS NULL AND removed_at IS NOT NULL))));

ALTER TABLE public.social_ped_events DROP CONSTRAINT IF EXISTS social_ped_events_kind_check;
ALTER TABLE public.social_ped_events ADD CONSTRAINT social_ped_events_kind_check CHECK (kind IN
  ('brainstorming','bozza','consegna','invio','modifiche','approvazione','invio_cliente','approvazione_cliente','scadenza','risposta'));

CREATE TABLE IF NOT EXISTS public.social_ped_feedback (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ped_id      uuid NOT NULL REFERENCES public.social_peds(id) ON DELETE CASCADE,
  version     integer NOT NULL,
  post_number text NOT NULL DEFAULT '' CHECK (char_length(post_number) <= 40),
  post_title  text NOT NULL DEFAULT '' CHECK (char_length(post_title) <= 200),
  body        text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  status      text NOT NULL DEFAULT 'aperto' CHECK (status IN ('aperto','in_carico','risolto','rigettato')),
  reply       text CHECK (reply IS NULL OR char_length(reply) <= 2000),
  replied_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  replied_at  timestamptz,
  created_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  -- chi rigetta dice perché
  CONSTRAINT social_ped_feedback_rigetto CHECK (status <> 'rigettato' OR char_length(btrim(COALESCE(reply,''))) >= 3)
);
CREATE INDEX IF NOT EXISTS social_ped_feedback_ped ON public.social_ped_feedback(ped_id, created_at);

-- le date del calendario che qualcuno ha spostato, spuntato o annotato
CREATE TABLE IF NOT EXISTS public.social_calendar (
  period     date NOT NULL CHECK (extract(day FROM period) = 1),
  kind       text NOT NULL CHECK (kind IN ('pubblicazione','brainstorming','realizzazione','approvazione','shooting','editing')),
  subject_id uuid NOT NULL,
  day        date NOT NULL,
  done       boolean NOT NULL DEFAULT false,
  note       text NOT NULL DEFAULT '' CHECK (char_length(note) <= 1000),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (period, kind, subject_id)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['social_ped_feedback','social_calendar'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

-- brainstorming fatto: il PED passa a «da consegnare», con la sua scadenza
CREATE OR REPLACE FUNCTION public.social_ped_brainstorming(p_actor uuid, p_client uuid, p_period date, p_due date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v social_peds%ROWTYPE;
BEGIN
  IF COALESCE(public.social_ruolo(p_actor), '') NOT IN ('direzione','gestione') THEN
    RAISE EXCEPTION 'Il brainstorming lo chiudono admin e manager' USING ERRCODE = 'P0001';
  END IF;
  IF p_due IS NULL THEN RAISE EXCEPTION 'La scadenza di consegna è obbligatoria' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO social_peds (client_id, period, due_date, created_by) VALUES (p_client, p_period, p_due, p_actor)
    ON CONFLICT (client_id, period) DO NOTHING;
  SELECT * INTO v FROM social_peds WHERE client_id = p_client AND period = p_period FOR UPDATE;
  IF v.status <> 'brainstorming' THEN RAISE EXCEPTION 'Il brainstorming di questo PED è già chiuso: ricarica' USING ERRCODE = 'P0001'; END IF;
  UPDATE social_peds SET status = 'da_caricare', due_date = p_due, updated_at = now() WHERE id = v.id;
  INSERT INTO social_ped_events (ped_id, version, kind, note, actor_id) VALUES (v.id, v.current_version, 'brainstorming', p_due::text, p_actor);
END $$;

-- richiesta di modifiche a punti: stato, registro e righe in un colpo solo
CREATE OR REPLACE FUNCTION public.social_feedback_chiedi(p_actor uuid, p_ped uuid, p_attesa integer, p_punti jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_n integer;
BEGIN
  v_n := COALESCE(jsonb_array_length(p_punti), 0);
  IF v_n < 1 OR v_n > 50 THEN RAISE EXCEPTION 'Scrivi da 1 a 50 punti da correggere' USING ERRCODE = 'P0001'; END IF;
  -- controlla ruolo, stato e versione attesa, e blocca la riga
  PERFORM public.social_ped_decidi(p_actor, p_ped, 'modifiche', p_attesa, v_n || CASE WHEN v_n = 1 THEN ' punto da correggere' ELSE ' punti da correggere' END);
  INSERT INTO social_ped_feedback (ped_id, version, post_number, post_title, body, created_by)
    SELECT p_ped, p_attesa, COALESCE(x->>'numero',''), COALESCE(x->>'titolo',''), x->>'testo', p_actor
      FROM jsonb_array_elements(p_punti) x;
END $$;

CREATE OR REPLACE FUNCTION public.social_feedback_rispondi(p_actor uuid, p_id uuid, p_stato text, p_risposta text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v social_ped_feedback%ROWTYPE; v_client uuid; v_r text := NULLIF(btrim(COALESCE(p_risposta,'')),'');
BEGIN
  SELECT * INTO v FROM social_ped_feedback WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Questo feedback non c’è più' USING ERRCODE = 'P0001'; END IF;
  SELECT client_id INTO v_client FROM social_peds WHERE id = v.ped_id;
  PERFORM public.social_pretendi(p_actor, v_client);
  IF p_stato NOT IN ('aperto','in_carico','risolto','rigettato') THEN RAISE EXCEPTION 'Stato non valido' USING ERRCODE = 'P0001'; END IF;
  IF p_stato = 'rigettato' AND char_length(COALESCE(v_r,'')) < 3 THEN
    RAISE EXCEPTION 'Per rigettare un feedback spiega il motivo' USING ERRCODE = 'P0001';
  END IF;
  UPDATE social_ped_feedback SET status = p_stato, reply = COALESCE(v_r, CASE WHEN p_stato = 'rigettato' THEN reply END),
    replied_by = p_actor, replied_at = now() WHERE id = p_id;
  INSERT INTO social_ped_events (ped_id, version, kind, note, actor_id)
    VALUES (v.ped_id, v.version, 'risposta', concat_ws(': ', p_stato, v_r), p_actor);
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['social_ped_brainstorming(uuid,uuid,date,date)','social_feedback_chiedi(uuid,uuid,integer,jsonb)',
    'social_feedback_rispondi(uuid,uuid,text,text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- verifica: 2 tabelle, 3 funzioni, 0 aperte agli autenticati
SELECT
  (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relrowsecurity
    AND c.relname IN ('social_ped_feedback','social_calendar')) AS tabelle,
  (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public'
    AND p.proname IN ('social_ped_brainstorming','social_feedback_chiedi','social_feedback_rispondi')) AS funzioni,
  (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public'
    AND p.proname IN ('social_ped_brainstorming','social_feedback_chiedi','social_feedback_rispondi')
    AND has_function_privilege('authenticated', p.oid, 'EXECUTE')) AS aperte_agli_autenticati;
