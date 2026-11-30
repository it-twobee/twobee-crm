-- 288 — Social: reference, ciclo del mese e richieste ADV (§515)
--
-- Chiuse al browser come le tabelle della 286: RLS senza policy, nessun
-- permesso ad anon e authenticated. Legge e scrive il server, che controlla
-- ruolo e assegnazione. Additiva: non tocca niente di esistente.
--
-- Prerequisiti: 286. Rilanciabile.
BEGIN;
SET LOCAL lock_timeout = '5s';

-- i link di ispirazione di un brand (il progetto social)
CREATE TABLE IF NOT EXISTS public.social_references (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  url        text NOT NULL CHECK (url ~ '^https?://[^[:space:]]+$' AND char_length(url) <= 2000),
  title      text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  note       text NOT NULL DEFAULT '' CHECK (char_length(note) <= 1000),
  author_id  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS social_references_brand ON public.social_references(project_id, created_at);

-- il periodo «dal… al…» del ciclo di un cliente
CREATE TABLE IF NOT EXISTS public.social_cycles (
  client_id  uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  period     date NOT NULL CHECK (extract(day FROM period) = 1),
  start_date date,
  end_date   date,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (client_id, period),
  CONSTRAINT social_cycles_range CHECK ((start_date IS NULL) = (end_date IS NULL) AND (end_date IS NULL OR end_date >= start_date))
);

-- i passaggi che si scrivono a mano; il PED discende dal PED e qui non c'è
CREATE TABLE IF NOT EXISTS public.social_cycle_checks (
  client_id     uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  period        date NOT NULL CHECK (extract(day FROM period) = 1),
  step          text NOT NULL CHECK (step IN ('script','shooting','pubblicazione')),
  status        text NOT NULL CHECK (status IN ('da_fare','attesa','confermato')),
  day           date,
  note          text NOT NULL DEFAULT '' CHECK (char_length(note) <= 1000),
  waiting_since timestamptz,
  updated_by    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (client_id, period, step)
);

-- chi ha registrato che cosa, e quando
CREATE TABLE IF NOT EXISTS public.social_cycle_log (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id  uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  period     date NOT NULL,
  testo      text NOT NULL CHECK (char_length(testo) <= 2000),
  actor_id   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- le richieste di video ADV: le chiede chi coordina, le lavora la SMM
CREATE TABLE IF NOT EXISTS public.social_adv (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id    uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  period       date NOT NULL CHECK (extract(day FROM period) = 1),
  hook         text NOT NULL CHECK (char_length(btrim(hook)) BETWEEN 3 AND 1000),
  promo        text NOT NULL CHECK (char_length(btrim(promo)) BETWEEN 3 AND 2000),
  cta          text NOT NULL CHECK (char_length(btrim(cta)) BETWEEN 3 AND 500),
  note         text NOT NULL DEFAULT '' CHECK (char_length(note) <= 2000),
  due_date     date,
  status       text NOT NULL DEFAULT 'richiesta' CHECK (status IN ('richiesta','in_lavorazione','consegnata','annullata')),
  requested_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS social_adv_client ON public.social_adv(client_id, period);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['social_references','social_cycles','social_cycle_checks','social_cycle_log','social_adv']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- verifica: 5 tabelle con la RLS, 0 permessi agli autenticati
SELECT
  (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relrowsecurity
    AND c.relname IN ('social_references','social_cycles','social_cycle_checks','social_cycle_log','social_adv')) AS tabelle,
  (SELECT count(*) FROM unnest(ARRAY['social_references','social_cycles','social_cycle_checks','social_cycle_log','social_adv']) t
    WHERE has_table_privilege('authenticated', 'public.' || t, 'SELECT')) AS aperte_agli_autenticati;
