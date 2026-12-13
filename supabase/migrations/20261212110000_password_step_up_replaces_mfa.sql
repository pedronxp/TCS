-- ============================================================
-- Fim do segundo fator nas ações sensíveis (decisão do Pedro, 12/12/2026):
-- no lugar do AAL2, confirmação da SENHA da própria conta, para qualquer usuário
-- autenticado (admin municipal, master_admin, suporte e internos incluídos).
-- Ela substitui o segundo fator e NÃO amplia permissão: cada RPC continua
-- conferindo o papel, e o que era só de owner/developer continua sendo.
--
-- Como funciona: confirm_sensitive_action(senha) confere o hash em auth.users no
-- servidor e libera ESTA sessão (claim session_id do JWT) por 5 minutos.
-- private.has_aal2() — que todas as RPCs sensíveis já chamam — passa a olhar essa
-- liberação. O nome foi mantido para não reescrever ~35 funções.
--
-- CONFERIR NO BANCO REAL ANTES DE APLICAR:
--   1. Toda função que exige AAL2 usa private.has_aal2()? (algo criado fora das
--      migrations pode olhar o JWT direto e continuar pedindo autenticador)
--        SELECT p.oid::regprocedure FROM pg_proc p
--        WHERE p.prosrc ILIKE '%aal%' AND p.pronamespace::regnamespace::text IN ('public','private');
--        SELECT schemaname, tablename, policyname FROM pg_policies
--        WHERE coalesce(qual,'') || coalesce(with_check,'') ILIKE '%aal%';
--   2. Extensão pgcrypto no schema extensions.
--   3. Quem usa ação sensível tem SENHA (conta só-Google não consegue confirmar):
--        SELECT u.email, u.encrypted_password <> '' AS tem_senha, s.role
--        FROM public.internal_staff s JOIN auth.users u ON u.id = s.user_id
--        WHERE s.status = 'active' AND s.role IN ('owner','developer');
--   4. get_internal_staff_profile é embrulhada (corpo atual preservado).
-- Aplique ANTES de publicar o app/site novos (eles chamam confirm_sensitive_action).
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE SCHEMA IF NOT EXISTS private;

CREATE TABLE IF NOT EXISTS private.password_confirmations (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id uuid NOT NULL,
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, session_id)
);
CREATE TABLE IF NOT EXISTS private.password_confirmation_attempts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id uuid NOT NULL,
  succeeded boolean NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS password_confirmation_attempts_user_idx
  ON private.password_confirmation_attempts (user_id, attempted_at DESC);
REVOKE ALL ON TABLE private.password_confirmations, private.password_confirmation_attempts
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.is_owner_or_developer(p_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.internal_staff
    WHERE user_id = p_user_id AND status = 'active' AND role IN ('owner', 'developer')
  ) OR EXISTS (
    SELECT 1 FROM public.owner_admins WHERE user_id = p_user_id AND active
  )
$$;
REVOKE ALL ON FUNCTION private.is_owner_or_developer(uuid) FROM PUBLIC, anon, authenticated;

-- Retorna em vez de lançar erro: a tentativa falha precisa ficar gravada.
CREATE OR REPLACE FUNCTION public.confirm_sensitive_action(p_password text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_session uuid := nullif(auth.jwt()->>'session_id', '')::uuid;
  v_hash text;
  v_failures integer;
  v_expires timestamptz := now() + interval '5 minutes';
BEGIN
  IF v_user IS NULL OR v_session IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('confirm_sensitive_action:' || v_user::text, 0));

  SELECT count(*) INTO v_failures FROM private.password_confirmation_attempts
    WHERE user_id = v_user AND NOT succeeded AND attempted_at > now() - interval '15 minutes';
  IF v_failures >= 5 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'too_many_attempts');
  END IF;

  SELECT encrypted_password INTO v_hash FROM auth.users WHERE id = v_user;
  IF v_hash IS NULL OR v_hash = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'password_not_set');
  END IF;

  IF p_password IS NULL OR extensions.crypt(p_password, v_hash) <> v_hash THEN
    INSERT INTO private.password_confirmation_attempts (user_id, session_id, succeeded)
    VALUES (v_user, v_session, false);
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_password');
  END IF;

  INSERT INTO private.password_confirmation_attempts (user_id, session_id, succeeded)
  VALUES (v_user, v_session, true);
  DELETE FROM private.password_confirmations WHERE user_id = v_user AND expires_at <= now();
  INSERT INTO private.password_confirmations (user_id, session_id, confirmed_at, expires_at)
  VALUES (v_user, v_session, now(), v_expires)
  ON CONFLICT (user_id, session_id)
  DO UPDATE SET confirmed_at = now(), expires_at = EXCLUDED.expires_at;

  RETURN jsonb_build_object('ok', true, 'expires_at', v_expires);
END $$;
REVOKE ALL ON FUNCTION public.confirm_sensitive_action(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_sensitive_action(text) TO authenticated;

CREATE OR REPLACE FUNCTION private.has_aal2()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM private.password_confirmations c
    WHERE c.user_id = auth.uid()
      AND c.session_id = nullif(auth.jwt()->>'session_id', '')::uuid
      AND c.expires_at > now()
  )
$$;
REVOKE ALL ON FUNCTION private.has_aal2() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.has_aal2() TO authenticated;
COMMENT ON FUNCTION private.has_aal2() IS
  'Não é mais MFA: verdadeiro quando o usuário confirmou a própria senha nesta sessão há menos de 5 minutos. Não concede permissão.';

-- As Edge Functions (trigger-build, provision-*) leem assurance_level daqui,
-- então continuam funcionando sem nova publicação.
DO $$
BEGIN
  IF to_regprocedure('public.get_internal_staff_profile()') IS NOT NULL
     AND to_regprocedure('private.internal_staff_profile_base()') IS NULL THEN
    ALTER FUNCTION public.get_internal_staff_profile() RENAME TO internal_staff_profile_base;
    ALTER FUNCTION public.internal_staff_profile_base() SET SCHEMA private;
    REVOKE ALL ON FUNCTION private.internal_staff_profile_base() FROM PUBLIC, anon, authenticated;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.get_internal_staff_profile()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_profile jsonb;
BEGIN
  v_profile := private.internal_staff_profile_base();
  IF v_profile IS NULL THEN RETURN NULL; END IF;
  RETURN v_profile || jsonb_build_object(
    'assurance_level', CASE WHEN private.has_aal2() THEN 'aal2' ELSE 'aal1' END
  );
END $$;
REVOKE ALL ON FUNCTION public.get_internal_staff_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_internal_staff_profile() TO authenticated;

NOTIFY pgrst, 'reload schema';
