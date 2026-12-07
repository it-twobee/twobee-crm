-- Dopo la copia: gira in PRODUZIONE e in TEST, e le due righe devono coincidere.
-- (I lavori pianificati no: in test sono zero dopo la pulizia.)
SELECT
  (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_ambiente_test') AS tabelle,
  (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public') AS funzioni,
  (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename <> '_ambiente_test') AS policy_public,
  (SELECT count(*) FROM pg_policies WHERE schemaname = 'storage') AS policy_storage,
  (SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'auth' AND NOT t.tgisinternal) AS trigger_auth,
  (SELECT count(*) FROM storage.buckets) AS bucket,
  (SELECT count(*) FROM auth.users) AS utenti,
  (SELECT count(*) FROM information_schema.role_table_grants WHERE table_schema = 'public' AND grantee = 'anon' AND table_name <> '_ambiente_test') AS permessi_anon,
  (SELECT count(*) FROM information_schema.role_table_grants WHERE table_schema = 'public' AND grantee = 'authenticated' AND table_name <> '_ambiente_test') AS permessi_autenticati,
  (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'
    AND has_function_privilege('authenticated', p.oid, 'EXECUTE')) AS funzioni_aperte;
