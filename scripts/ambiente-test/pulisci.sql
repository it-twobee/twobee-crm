-- SOLO SUL DATABASE DI TEST. Disinnesca tutto ciò che, in una copia, agirebbe
-- verso l'esterno o farebbe entrare qualcuno. Cancella dati: mai in produzione.
--
-- Si ferma se non trova il contrassegno. Il contrassegno si crea a mano, una
-- volta, **solo nel progetto di test** (controlla il nome del progetto in alto):
--   CREATE TABLE public._ambiente_test (creato timestamptz DEFAULT now());
--   ALTER TABLE public._ambiente_test ENABLE ROW LEVEL SECURITY;
BEGIN;

DO $$
BEGIN
  IF to_regclass('public._ambiente_test') IS NULL THEN
    RAISE EXCEPTION 'Questo non è contrassegnato come database di test: non tocco niente';
  END IF;
END $$;

-- 1) nessun lavoro pianificato: ricorrenze, promemoria, pulizie
DO $$
DECLARE j record;
BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    FOR j IN SELECT jobid FROM cron.job LOOP PERFORM cron.unschedule(j.jobid); END LOOP;
  END IF;
END $$;

-- 2) nessun collegamento a servizi veri: il calendario di una persona non si tocca da qui
DELETE FROM public.google_credentials;

-- 3) segreti dei clienti: non servono per provare, e non devono stare in due posti
DELETE FROM public.client_platform_keys;
DELETE FROM public.client_logins;
DELETE FROM public.agency_platform_keys;

-- 4) nessun invito o promemoria in sospeso
DELETE FROM public.invitations WHERE accepted_at IS NULL;
DELETE FROM public.notifications;

-- 5) entra solo il super admin
UPDATE public.profiles SET is_active = false
 WHERE app_role IS DISTINCT FROM 'super_admin' AND email <> 'm.lucci@twobee.it';
DELETE FROM auth.sessions;

COMMIT;

SELECT
  (SELECT count(*) FROM public.profiles WHERE is_active) AS profili_attivi,
  (SELECT count(*) FROM public.google_credentials) AS google,
  (SELECT count(*) FROM public.client_logins) AS accessi_clienti;
