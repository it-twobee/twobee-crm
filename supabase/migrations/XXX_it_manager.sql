-- XXX — IT Manager: il permesso che riceve i feedback (§520)
--
-- Aggiunge `is_it_manager` ai permessi ammessi. Chi lo ha riceve in campanella i
-- feedback nuovi e crea le task per realizzarli; l'autore viene avvisato a ogni
-- cambio di stato. Nessuna colonna nuova: è una riga di `profile_permissions`.
--
-- Prerequisiti: 282. Rilanciabile.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.profile_permissions DROP CONSTRAINT IF EXISTS profile_permissions_permission_check;
ALTER TABLE public.profile_permissions ADD CONSTRAINT profile_permissions_permission_check CHECK (permission IN (
  'can_view_full_financials','can_view_macro_revenue','can_view_manager_economics',
  'can_view_deals','can_view_all_deals','can_view_team_data','can_view_strategy',
  'can_approve_hr','can_configure_workspace','can_manage_partners','is_it_manager'
));

NOTIFY pgrst, 'reload schema';
COMMIT;

-- verifica: deve dire true
SELECT pg_get_constraintdef(oid) LIKE '%is_it_manager%' AS vincolo
  FROM pg_constraint WHERE conname = 'profile_permissions_permission_check';
