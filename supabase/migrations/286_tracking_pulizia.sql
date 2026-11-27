-- 286 — Tracking senza connessioni API e senza Klaviyo: pulizia (§505, docs/tracking.md).
-- DISTRUTTIVA E IRREVERSIBILE. Cancella dati che il codice non legge più:
--
--   - `tracking_report_runs` / `tracking_report_rows`: i report generati da
--     GA4, Klaviyo e Meta. Il tab Report ora carica il file del mese
--     (285_tracking_report_mensili.sql);
--   - `client_platform_keys` (tab Chiavi) e `agency_platform_keys` (pagina
--     «Chiavi tracking»): chiavi API cifrate, service account GA4, token Meta.
--     Le due pagine non esistono più; `client_logins` (tab Accessi) resta;
--   - `client_tracking.status_klaviyo`, `tracking_checks.klaviyo` e le quattro
--     voci `kl-*` della checklist e-commerce: Klaviyo non è più un canale;
--   - `client_tracking.ga4_property_id` e `lead_event`: servivano solo alla
--     Data API. `ga4_measurement_id` (267) resta, lo usa la verifica del sito.
--
-- Il codice di questo rilascio funziona anche **prima** di questa migration
-- (non legge né scrive niente di ciò che toglie): si applica quando si è
-- sicuri di non rivolere quei dati. Prima, se servono, esportali.
-- Prerequisiti: 217, 267. Non riscrive funzioni.
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP TABLE IF EXISTS public.tracking_report_rows;
DROP TABLE IF EXISTS public.tracking_report_runs;
DROP TABLE IF EXISTS public.client_platform_keys;
DROP TABLE IF EXISTS public.agency_platform_keys;

DELETE FROM public.tracking_checklist_state
 WHERE item_id IN ('kl-onsite', 'kl-viewed-product', 'kl-added-to-cart', 'kl-identify');

ALTER TABLE public.client_tracking DROP COLUMN IF EXISTS status_klaviyo;
ALTER TABLE public.client_tracking DROP COLUMN IF EXISTS ga4_property_id;
ALTER TABLE public.client_tracking DROP COLUMN IF EXISTS lead_event;
ALTER TABLE public.tracking_checks DROP COLUMN IF EXISTS klaviyo;

COMMIT;

-- verifica: nessuna riga attesa
SELECT table_name, column_name FROM information_schema.columns
WHERE table_schema = 'public'
  AND ((table_name = 'client_tracking' AND column_name IN ('status_klaviyo', 'ga4_property_id', 'lead_event'))
    OR (table_name = 'tracking_checks' AND column_name = 'klaviyo'));
