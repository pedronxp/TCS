-- ============================================================
-- internal_reset_password: hoje suporte redefine a senha de qualquer conta,
-- inclusive a do owner, sem confirmar a própria senha.
--   - só owner e developer;
--   - conta de owner nunca é redefinida por aqui;
--   - developer não redefine conta da equipe TCS;
--   - exige senha confirmada (private.has_aal2) e justificativa, e audita.
--
-- DEPENDE de 20261212110000_password_step_up_replaces_mfa: antes dela
-- has_aal2() ainda é MFA, que ninguém tem. Publicar o console junto.
-- ============================================================

DO $$
BEGIN
  IF to_regclass('private.password_confirmations') IS NULL THEN
    RAISE EXCEPTION 'aplique antes 20261212110000_password_step_up_replaces_mfa';
  END IF;
END $$;

DROP FUNCTION IF EXISTS public.internal_reset_password(uuid, text);

CREATE OR REPLACE FUNCTION public.internal_reset_password(p_target_user_id uuid, p_new_password text, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_role text := private.current_internal_role(auth.uid());
  v_target_role text;
BEGIN
  IF v_actor IS NULL OR coalesce(v_role, '') NOT IN ('owner', 'developer') THEN
    RAISE EXCEPTION 'insufficient_permissions' USING ERRCODE = '42501';
  END IF;
  IF NOT private.has_aal2() THEN RAISE EXCEPTION 'aal2_required' USING ERRCODE = '42501'; END IF;
  IF p_target_user_id IS NULL THEN RAISE EXCEPTION 'target_user_id_required' USING ERRCODE = '22023'; END IF;
  IF p_new_password IS NULL OR length(p_new_password) < 8 THEN
    RAISE EXCEPTION 'password_too_short' USING ERRCODE = '22023';
  END IF;
  IF char_length(btrim(coalesce(p_reason, ''))) NOT BETWEEN 8 AND 500 THEN
    RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
  END IF;

  SELECT s.role INTO v_target_role FROM public.internal_staff s
   WHERE s.user_id = p_target_user_id AND s.status <> 'removed';
  IF EXISTS (SELECT 1 FROM public.owner_admins o WHERE o.user_id = p_target_user_id AND o.active) THEN
    v_target_role := 'owner';
  END IF;
  IF v_target_role = 'owner' OR (v_role = 'developer' AND v_target_role IS NOT NULL) THEN
    RAISE EXCEPTION 'target_not_allowed' USING ERRCODE = '42501';
  END IF;

  UPDATE auth.users
     SET encrypted_password = extensions.crypt(p_new_password, extensions.gen_salt('bf')), updated_at = now()
   WHERE id = p_target_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'target_user_not_found' USING ERRCODE = 'P0002'; END IF;

  INSERT INTO public.internal_access_events(actor_id, actor_role, action, target_type, target_id, result, reason, metadata)
  VALUES (v_actor, v_role, 'account.password_reset', 'user', p_target_user_id::text, 'allowed',
          btrim(p_reason), jsonb_build_object('target_internal_role', v_target_role));

  RETURN jsonb_build_object('success', true);
END $$;

REVOKE ALL ON FUNCTION public.internal_reset_password(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.internal_reset_password(uuid, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
