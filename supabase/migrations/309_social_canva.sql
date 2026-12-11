-- 309 — la cartella «Canva» di un cliente: link tipizzati (nessun file), per l'area Social (§583)
BEGIN;

CREATE TABLE IF NOT EXISTS public.social_canva_links (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id  uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('ped','template','brand_kit','altro')),
  title      text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  url        text NOT NULL CHECK (url ~ '^https?://[^[:space:]]+$' AND char_length(url) <= 2000),
  author_id  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS social_canva_links_client ON public.social_canva_links(client_id, created_at);

-- chiusa come le altre tabelle social: si legge e si scrive dal server, dopo aver controllato chi chiama
ALTER TABLE public.social_canva_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.social_canva_links FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.social_canva_links TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;

SELECT relrowsecurity AS rls, has_table_privilege('authenticated', 'public.social_canva_links', 'SELECT') AS aperta_agli_autenticati
FROM pg_class WHERE oid = 'public.social_canva_links'::regclass;
