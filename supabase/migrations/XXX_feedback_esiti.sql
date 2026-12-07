-- XXX — Feedback: un percorso fino all'esito (§534)
--
-- Due stati nuovi — `chiarimento` (serve altro dall'autore) e `da_verificare`
-- (la soluzione è pronta: la guarda chi l'aveva chiesta) — e il legame con la
-- task che realizza il feedback. Chiudere (`realizzato`, `archiviato`) richiede
-- una spiegazione dell'esito: lo impone l'azione, non solo l'interfaccia.
--
-- Prerequisiti: 093. Rilanciabile.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.feedback DROP CONSTRAINT IF EXISTS feedback_status_check;
ALTER TABLE public.feedback ADD CONSTRAINT feedback_status_check CHECK (status IN
  ('nuovo','in_valutazione','chiarimento','pianificato','in_corso','da_verificare','realizzato','archiviato'));
ALTER TABLE public.feedback ADD COLUMN IF NOT EXISTS task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- verifica: stati nuovi true, colonna 1
SELECT
  (SELECT pg_get_constraintdef(oid) LIKE '%da_verificare%' FROM pg_constraint WHERE conname = 'feedback_status_check') AS stati,
  (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='feedback' AND column_name='task_id') AS colonna_task;
