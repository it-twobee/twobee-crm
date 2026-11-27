-- 284 — La milestone segue le sue task (§503). Quando l'ultima task aperta di
-- una milestone di consegna si chiude, la milestone risulta completata; quando
-- una task ci rientra aperta — riaperta, aggiunta, spostata dentro, ripristinata
-- — la milestone completata torna «da fare».
--
-- Nel database e non in un'azione: una task si chiude da «Le mie attività»,
-- dalla corsia, dall'assistente, dal connettore di Claude e dall'import, e una
-- regola scritta in uno solo di quei posti non è una regola.
--
-- Fuori, di proposito:
--  · le milestone di sistema («Operatività continua»): non hanno data e non si
--    chiudono, e ricevono le serie ricorrenti — si chiuderebbero e riaprirebbero
--    a ogni occorrenza;
--  · una milestone senza task: non c'è niente da cui dedurre che sia finita;
--  · `in_approvazione` e `approval_required`: lì manca un'approvazione, non
--    lavoro, e la dà una persona.
--
-- Chi ha chiuso l'ultima task risulta anche autore della milestone completata:
-- `log_activity()` legge `x-actor-id` dalla stessa richiesta.
--
-- In fondo allinea una volta le milestone di consegna già tutte fatte e ancora
-- aperte (8 al 27 novembre 2026), che in cronologia risultano «Sistema». Le
-- milestone completate con task ancora aperte (7) non si riaprono in blocco.
-- Rilanciabile, non riscrive funzioni esistenti.
BEGIN;
SET LOCAL lock_timeout = '5s';

-- Una sola risposta a «questa milestone è finita?», per il trigger e per il
-- riallineamento qui sotto.
CREATE OR REPLACE FUNCTION public.milestone_segue_task(p_milestone uuid, p_riapri boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ms     public.milestones%ROWTYPE;
  v_totali integer;
  v_aperte integer;
BEGIN
  IF p_milestone IS NULL THEN RETURN; END IF;

  SELECT * INTO v_ms FROM public.milestones WHERE id = p_milestone FOR UPDATE;
  IF NOT FOUND OR v_ms.milestone_type <> 'delivery' THEN RETURN; END IF;

  SELECT count(*), count(*) FILTER (WHERE status <> 'completato')
    INTO v_totali, v_aperte
    FROM public.tasks
   WHERE milestone_id = p_milestone AND deleted_at IS NULL;

  IF v_totali > 0 AND v_aperte = 0
     AND v_ms.status IN ('da_fare', 'in_corso') AND NOT v_ms.approval_required THEN
    UPDATE public.milestones SET status = 'completata', completed_at = now() WHERE id = p_milestone;
  ELSIF p_riapri AND v_aperte > 0 AND v_ms.status = 'completata' THEN
    UPDATE public.milestones SET status = 'da_fare', completed_at = NULL WHERE id = p_milestone;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.tasks_milestone_segue()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_aperta_ora  boolean := false;
  v_aperta_gia  boolean := false;
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    v_aperta_ora := NEW.milestone_id IS NOT NULL AND NEW.deleted_at IS NULL AND NEW.status <> 'completato';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    -- un aggiornamento che non tocca stato, milestone o cestino non cambia la risposta
    IF OLD.status IS NOT DISTINCT FROM NEW.status
       AND OLD.milestone_id IS NOT DISTINCT FROM NEW.milestone_id
       AND OLD.deleted_at IS NOT DISTINCT FROM NEW.deleted_at THEN
      RETURN NULL;
    END IF;
    v_aperta_gia := OLD.milestone_id IS NOT DISTINCT FROM NEW.milestone_id
      AND OLD.deleted_at IS NULL AND OLD.status <> 'completato';
  END IF;

  -- La milestone in cui la task sta adesso. Riapre solo se la task ci **entra**
  -- aperta: una task già aperta che passa da «da fare» a «in corso» non riapre
  -- una milestone che qualcuno ha chiuso a mano.
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM public.milestone_segue_task(NEW.milestone_id, v_aperta_ora AND NOT v_aperta_gia);
  END IF;

  -- La milestone da cui la task è uscita (spostata o eliminata): può essere
  -- rimasta con sole task fatte.
  IF TG_OP = 'DELETE' THEN
    PERFORM public.milestone_segue_task(OLD.milestone_id, false);
  ELSIF TG_OP = 'UPDATE' AND OLD.milestone_id IS DISTINCT FROM NEW.milestone_id THEN
    PERFORM public.milestone_segue_task(OLD.milestone_id, false);
  END IF;

  RETURN NULL;
END $$;

-- Nessuna delle due si chiama da fuori: la usa il trigger, che gira come chi
-- ha creato la funzione.
REVOKE ALL ON FUNCTION public.milestone_segue_task(uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tasks_milestone_segue() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_tasks_milestone_segue ON public.tasks;
CREATE TRIGGER trg_tasks_milestone_segue
  AFTER INSERT OR DELETE OR UPDATE OF status, milestone_id, deleted_at ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.tasks_milestone_segue();

-- Riallineamento una tantum: le consegne già tutte fatte e ancora aperte.
SELECT public.milestone_segue_task(m.id, false)
  FROM public.milestones m
 WHERE m.milestone_type = 'delivery' AND m.status IN ('da_fare', 'in_corso');

COMMIT;
