-- S2: password_recovery_requests não tinha RLS nem REVOKE (e-mails e IPs legíveis
-- e apagáveis pela API).
--
-- ANTES DE APLICAR, conferir no banco:
--   1. A Edge Function publicada password-recovery-request usa
--      consume_password_recovery_quota com service_role (versão do repositório).
--      Se a versão publicada ainda chamar check_/record_ com a chave anon,
--      publique a nova antes.
--   SELECT relrowsecurity FROM pg_class WHERE oid = 'public.password_recovery_requests'::regclass;

ALTER TABLE IF EXISTS public.password_recovery_requests ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE f regprocedure;
BEGIN
  IF to_regclass('public.password_recovery_requests') IS NOT NULL THEN
    REVOKE ALL ON public.password_recovery_requests FROM PUBLIC, anon, authenticated;
  END IF;
  FOR f IN
    SELECT p.oid::regprocedure FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('check_password_recovery_rate_limit', 'record_password_recovery_request', 'cleanup_password_recovery_requests')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $$;
