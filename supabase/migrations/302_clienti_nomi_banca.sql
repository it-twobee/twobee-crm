-- 302 — Nomi con cui il cliente compare in banca (può differire dalla ragione sociale)
-- Additiva: una colonna con default vuoto. Senza, la scheda cliente funziona lo stesso
-- e il riconoscimento dei movimenti usa nome visualizzato e ragione sociale.
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS bank_aliases text[] NOT NULL DEFAULT '{}';
COMMENT ON COLUMN public.clients.bank_aliases IS 'Diciture con cui i bonifici del cliente compaiono in banca, oltre a display_name e legal_name.';
