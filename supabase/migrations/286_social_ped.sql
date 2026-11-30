-- 286 — Social: il PED mensile per cliente (§508)
--
-- Sostituisce l'unità di lavoro del §467 (il singolo post) con il **piano
-- editoriale del mese**: una riga per cliente e mese, versioni che si
-- aggiungono, decisioni su una versione precisa. Le tabelle `social_content*`
-- **non si toccano**: restano in sola lettura come archivio.
--
-- Tutto passa dal server: le tabelle hanno la RLS accesa e nessuna policy, e
-- anon e authenticated non hanno permessi. Le scritture che cambiano stato sono
-- funzioni chiamabili solo dal service role, che **rileggono** chi è l'attore e
-- cosa può: la riga si blocca, la versione attesa si confronta.
--
-- Prerequisiti: 270. Rilanciabile. Additiva: non riscrive funzioni esistenti.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.social_assignments (
  client_id  uuid PRIMARY KEY REFERENCES public.clients(id) ON DELETE CASCADE,
  smm_id     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.social_assignment_history (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id  uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  from_id    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  to_id      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  changed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.social_peds (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id       uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  period          date NOT NULL CHECK (extract(day FROM period) = 1),
  due_date        date,
  status          text NOT NULL DEFAULT 'da_caricare' CHECK (status IN
    ('da_caricare','bozza','in_revisione','modifiche','approvato','cliente','approvato_cliente')),
  current_version integer NOT NULL DEFAULT 0 CHECK (current_version >= 0),
  created_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (client_id, period)
);
CREATE TABLE IF NOT EXISTS public.social_ped_versions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ped_id          uuid NOT NULL REFERENCES public.social_peds(id) ON DELETE CASCADE,
  number          integer NOT NULL CHECK (number > 0),
  kind            text NOT NULL CHECK (kind IN ('pdf','canva')),
  canva_url       text,
  storage_key     text,
  file_name       text,
  size            bigint,
  sha256          text,
  brands          text[] NOT NULL DEFAULT '{}',
  notes           text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  author_id       uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  idempotency_key uuid NOT NULL UNIQUE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ped_id, number),
  CONSTRAINT social_ped_versions_source CHECK (
    (kind = 'canva' AND canva_url ~ '^https://(www\.)?canva\.com/design/[^[:space:]]+$' AND storage_key IS NULL)
    OR (kind = 'pdf' AND canva_url IS NULL AND storage_key LIKE 'social/%' AND file_name IS NOT NULL
        AND size > 0 AND size <= 26214400 AND sha256 ~ '^[0-9a-f]{64}$'))
);
-- il registro del PED: feedback e decisioni, ognuno sulla sua versione. Si aggiunge e basta
CREATE TABLE IF NOT EXISTS public.social_ped_events (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ped_id     uuid NOT NULL REFERENCES public.social_peds(id) ON DELETE CASCADE,
  version    integer NOT NULL,
  kind       text NOT NULL CHECK (kind IN ('bozza','consegna','invio','modifiche','approvazione','invio_cliente','approvazione_cliente','scadenza')),
  note       text,
  actor_id   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS social_ped_events_ped ON public.social_ped_events(ped_id, created_at);
-- brief per brand (il progetto social), una riga per versione
CREATE TABLE IF NOT EXISTS public.social_briefs (
  project_id  uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  version     integer NOT NULL CHECK (version > 0),
  fields      jsonb NOT NULL,
  author_id   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at timestamptz,
  PRIMARY KEY (project_id, version)
);
CREATE TABLE IF NOT EXISTS public.social_signals (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id  uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  text        text NOT NULL CHECK (char_length(btrim(text)) BETWEEN 1 AND 2000),
  source      text NOT NULL CHECK (char_length(btrim(source)) BETWEEN 1 AND 500),
  author_id   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  verified_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at timestamptz
);
-- stime di carico: disponibilità per persona e ipotesi del mese. Vuoto = non si sa
CREATE TABLE IF NOT EXISTS public.social_capacity (
  period     date NOT NULL CHECK (extract(day FROM period) = 1),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  hours      numeric(6,2) NOT NULL CHECK (hours BETWEEN 0 AND 744),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (period, profile_id)
);
CREATE TABLE IF NOT EXISTS public.social_capacity_assumptions (
  period       date PRIMARY KEY CHECK (extract(day FROM period) = 1),
  ore_organico numeric(6,2) CHECK (ore_organico BETWEEN 0 AND 744),
  ore_ads_2    numeric(6,2) CHECK (ore_ads_2 BETWEEN 0 AND 744),
  ore_ads_3    numeric(6,2) CHECK (ore_ads_3 BETWEEN 0 AND 744),
  updated_by   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.social_cycle_steps (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period     date NOT NULL CHECK (extract(day FROM period) = 1),
  day        date NOT NULL,
  title      text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  detail     text NOT NULL DEFAULT '' CHECK (char_length(detail) <= 1000),
  owner      text NOT NULL DEFAULT '' CHECK (char_length(owner) <= 120),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['social_assignments','social_assignment_history','social_peds','social_ped_versions',
    'social_ped_events','social_briefs','social_signals','social_capacity','social_capacity_assumptions','social_cycle_steps']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

-- ── Chi è l'attore ─────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.social_ruolo(p_actor uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN p.is_active IS FALSE OR p.role NOT IN ('admin','team') OR p.app_role = 'viewer' THEN NULL
    WHEN p.app_role IN ('super_admin','founder','admin') THEN 'direzione'
    WHEN p.role = 'admin' OR p.app_role = 'manager' THEN 'gestione'
    ELSE 'staff' END
  FROM profiles p WHERE p.id = p_actor
$$;

CREATE OR REPLACE FUNCTION public.social_pretendi(p_actor uuid, p_client uuid) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r text := public.social_ruolo(p_actor);
BEGIN
  IF r IS NULL OR (r = 'staff' AND NOT EXISTS (
      SELECT 1 FROM social_assignments a WHERE a.client_id = p_client AND a.smm_id = p_actor)) THEN
    RAISE EXCEPTION 'Il cliente non è assegnato a te' USING ERRCODE = 'P0001';
  END IF;
  RETURN r;
END $$;

-- ── Assegnazione ───────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.social_assegna(p_actor uuid, p_client uuid, p_smm uuid, p_attuale uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ora uuid;
BEGIN
  IF COALESCE(public.social_ruolo(p_actor), '') NOT IN ('direzione','gestione') THEN
    RAISE EXCEPTION 'Le assegnazioni sono di admin e manager' USING ERRCODE = 'P0001';
  END IF;
  IF p_smm IS NOT NULL AND public.social_ruolo(p_smm) IS NULL THEN
    RAISE EXCEPTION 'Si assegna solo a una persona attiva del team' USING ERRCODE = 'P0001';
  END IF;
  PERFORM 1 FROM clients WHERE id = p_client FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cliente non disponibile' USING ERRCODE = 'P0001'; END IF;
  SELECT smm_id INTO v_ora FROM social_assignments WHERE client_id = p_client;
  IF v_ora IS DISTINCT FROM p_attuale THEN
    RAISE EXCEPTION 'L’assegnazione è cambiata nel frattempo: ricarica' USING ERRCODE = 'P0001';
  END IF;
  IF v_ora IS NOT DISTINCT FROM p_smm THEN RETURN; END IF;
  INSERT INTO social_assignments (client_id, smm_id, updated_by) VALUES (p_client, p_smm, p_actor)
    ON CONFLICT (client_id) DO UPDATE SET smm_id = excluded.smm_id, updated_by = excluded.updated_by, updated_at = now();
  INSERT INTO social_assignment_history (client_id, from_id, to_id, changed_by) VALUES (p_client, v_ora, p_smm, p_actor);
END $$;

-- ── Consegna di una versione ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.social_ped_consegna(
  p_actor uuid, p_client uuid, p_period date, p_due date, p_kind text, p_canva text, p_key text,
  p_name text, p_size bigint, p_sha text, p_notes text, p_brands text[], p_invia boolean,
  p_attesa integer, p_idem uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ped social_peds%ROWTYPE; v_n integer; v_gia uuid;
BEGIN
  PERFORM public.social_pretendi(p_actor, p_client);
  IF p_due IS NULL THEN RAISE EXCEPTION 'Indica la scadenza della consegna' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO social_peds (client_id, period, due_date, created_by) VALUES (p_client, p_period, p_due, p_actor)
    ON CONFLICT (client_id, period) DO NOTHING;
  SELECT * INTO v_ped FROM social_peds WHERE client_id = p_client AND period = p_period FOR UPDATE;
  -- lo stesso invio ripetuto non fa una versione in più
  SELECT ped_id INTO v_gia FROM social_ped_versions WHERE idempotency_key = p_idem;
  IF v_gia IS NOT NULL THEN
    IF v_gia <> v_ped.id THEN RAISE EXCEPTION 'Richiesta non valida' USING ERRCODE = 'P0001'; END IF;
    RETURN v_gia;
  END IF;
  IF v_ped.current_version <> p_attesa THEN
    RAISE EXCEPTION 'Il PED è cambiato: ricarica la versione corrente prima di caricare' USING ERRCODE = 'P0001';
  END IF;
  v_n := v_ped.current_version + 1;
  INSERT INTO social_ped_versions (ped_id, number, kind, canva_url, storage_key, file_name, size, sha256, brands, notes, author_id, idempotency_key)
    VALUES (v_ped.id, v_n, p_kind, p_canva, p_key, p_name, p_size, p_sha, COALESCE(p_brands,'{}'), COALESCE(p_notes,''), p_actor, p_idem);
  UPDATE social_peds SET current_version = v_n, due_date = p_due, updated_at = now(),
    status = CASE WHEN p_invia THEN 'in_revisione' ELSE 'bozza' END WHERE id = v_ped.id;
  INSERT INTO social_ped_events (ped_id, version, kind, actor_id)
    VALUES (v_ped.id, v_n, CASE WHEN p_invia THEN 'consegna' ELSE 'bozza' END, p_actor);
  RETURN v_ped.id;
END $$;

-- ── Le decisioni ───────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.social_ped_decidi(p_actor uuid, p_ped uuid, p_azione text, p_attesa integer, p_nota text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ped social_peds%ROWTYPE; v_ruolo text; v_nota text := NULLIF(btrim(COALESCE(p_nota,'')),''); v_stato text; v_kind text;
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
      v_stato := 'approvato'; v_kind := 'approvazione';
    ELSIF p_azione = 'invio_cliente' AND v_ped.status = 'approvato' THEN
      v_stato := 'cliente'; v_kind := 'invio_cliente';
    ELSIF p_azione = 'approva_cliente' AND v_ped.status = 'cliente' THEN
      IF v_nota IS NULL THEN RAISE EXCEPTION 'Serve il riferimento alla decisione del cliente' USING ERRCODE = 'P0001'; END IF;
      v_stato := 'approvato_cliente'; v_kind := 'approvazione_cliente';
    ELSE
      RAISE EXCEPTION 'Azione non disponibile in questo stato: ricarica il PED' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  UPDATE social_peds SET status = v_stato, updated_at = now() WHERE id = p_ped;
  INSERT INTO social_ped_events (ped_id, version, kind, note, actor_id) VALUES (p_ped, v_ped.current_version, v_kind, v_nota, p_actor);
END $$;

CREATE OR REPLACE FUNCTION public.social_ped_scadenza(p_actor uuid, p_client uuid, p_period date, p_due date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid; v_n integer;
BEGIN
  IF COALESCE(public.social_ruolo(p_actor), '') NOT IN ('direzione','gestione') THEN
    RAISE EXCEPTION 'La scadenza la fissano admin e manager' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO social_peds (client_id, period, due_date, created_by) VALUES (p_client, p_period, p_due, p_actor)
    ON CONFLICT (client_id, period) DO UPDATE SET due_date = excluded.due_date, updated_at = now()
    RETURNING id, current_version INTO v_id, v_n;
  INSERT INTO social_ped_events (ped_id, version, kind, note, actor_id) VALUES (v_id, v_n, 'scadenza', p_due::text, p_actor);
END $$;

CREATE OR REPLACE FUNCTION public.social_brief_salva(p_actor uuid, p_project uuid, p_attesa integer, p_fields jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_n integer; v_campi jsonb;
BEGIN
  IF COALESCE(public.social_ruolo(p_actor), '') NOT IN ('direzione','gestione') THEN
    RAISE EXCEPTION 'Il brief lo scrivono admin e manager' USING ERRCODE = 'P0001';
  END IF;
  PERFORM 1 FROM projects WHERE id = p_project AND service_type = 'social_media_management' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Brand non disponibile' USING ERRCODE = 'P0001'; END IF;
  SELECT version, fields INTO v_n, v_campi FROM social_briefs WHERE project_id = p_project ORDER BY version DESC LIMIT 1;
  IF COALESCE(v_n,0) <> p_attesa THEN RAISE EXCEPTION 'Il brief è cambiato: ricarica' USING ERRCODE = 'P0001'; END IF;
  IF v_campi = p_fields THEN RETURN; END IF;
  INSERT INTO social_briefs (project_id, version, fields, author_id) VALUES (p_project, COALESCE(v_n,0)+1, p_fields, p_actor);
END $$;

CREATE OR REPLACE FUNCTION public.social_brief_approva(p_actor uuid, p_project uuid, p_attesa integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v social_briefs%ROWTYPE; k text;
BEGIN
  IF COALESCE(public.social_ruolo(p_actor), '') <> 'direzione' THEN
    RAISE EXCEPTION 'La direzione strategica la approvano gli admin' USING ERRCODE = 'P0001';
  END IF;
  PERFORM 1 FROM projects WHERE id = p_project FOR UPDATE;
  SELECT * INTO v FROM social_briefs WHERE project_id = p_project ORDER BY version DESC LIMIT 1;
  IF NOT FOUND OR v.version <> p_attesa THEN RAISE EXCEPTION 'Il brief è cambiato: ricarica' USING ERRCODE = 'P0001'; END IF;
  FOREACH k IN ARRAY ARRAY['obiettivo','pubblico','messaggio','prove','cta'] LOOP
    IF char_length(btrim(COALESCE(v.fields->>k,''))) <= 8 THEN
      RAISE EXCEPTION 'Completa il campo «%» prima di approvare', k USING ERRCODE = 'P0001';
    END IF;
  END LOOP;
  UPDATE social_briefs SET approved_by = p_actor, approved_at = now()
    WHERE project_id = p_project AND version = v.version AND approved_at IS NULL;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['social_ruolo(uuid)','social_pretendi(uuid,uuid)','social_assegna(uuid,uuid,uuid,uuid)',
    'social_ped_consegna(uuid,uuid,date,date,text,text,text,text,bigint,text,text,text[],boolean,integer,uuid)',
    'social_ped_decidi(uuid,uuid,text,integer,text)','social_ped_scadenza(uuid,uuid,date,date)',
    'social_brief_salva(uuid,uuid,integer,jsonb)','social_brief_approva(uuid,uuid,integer)']
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- verifica: 10 tabelle chiuse, 8 funzioni, nessuna eseguibile da authenticated
SELECT
  (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relrowsecurity
    AND c.relname IN ('social_assignments','social_assignment_history','social_peds','social_ped_versions','social_ped_events',
    'social_briefs','social_signals','social_capacity','social_capacity_assumptions','social_cycle_steps')) AS tabelle,
  (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public'
    AND p.proname IN ('social_ruolo','social_pretendi','social_assegna','social_ped_consegna','social_ped_decidi',
    'social_ped_scadenza','social_brief_salva','social_brief_approva')) AS funzioni,
  (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public'
    AND p.proname LIKE 'social\_%' AND p.proname NOT LIKE 'social\_guard%' AND p.proname <> 'social_staff_can_read'
    AND has_function_privilege('authenticated', p.oid, 'EXECUTE')) AS aperte_agli_autenticati;
