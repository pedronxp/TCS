-- ============================================================
-- Cancelar convite da equipe pelo portal (pedido do Pedro, 15/12/2026).
--
-- A versão de 20260729150000 não existe em produção e checava papéis antigos
-- (owner/coordinator), por isso nunca funcionaria.
--
-- Regras:
--   * só master ou admin da própria organização;
--   * admin não cancela convite de admin (mesma hierarquia de quem convida);
--   * exige a senha confirmada nesta sessão (confirm_sensitive_action);
--   * só convite pendente; aceito, vencido ou já cancelado não muda;
--   * registra em subscription_audit_events, sem gravar e-mail nem token.
--
-- Depende de 20261212110000 (private.has_aal2 = senha confirmada).
-- ============================================================

DROP FUNCTION IF EXISTS public.portal_revoke_organization_invite(uuid);

CREATE FUNCTION public.portal_revoke_organization_invite(p_invite_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_org uuid;
  v_role text;
  v_invite public.organization_invites;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;
  v_org := private.current_organization_id(v_user);
  v_role := private.organization_role(v_org, v_user);
  -- coalesce: sem organização o papel é nulo, e NULL NOT IN (...) não barraria.
  IF coalesce(v_role, '') NOT IN ('master', 'admin') THEN
    RAISE EXCEPTION 'invite_revoke_not_allowed' USING ERRCODE = '42501';
  END IF;
  IF NOT private.has_aal2() THEN
    RAISE EXCEPTION 'password_confirmation_required' USING ERRCODE = '42501';
  END IF;

  -- O bloqueio da linha impede cancelar e aceitar ao mesmo tempo.
  SELECT * INTO v_invite
  FROM public.organization_invites
  WHERE id = p_invite_id AND organization_id = v_org
  FOR UPDATE;
  IF v_invite.id IS NULL THEN
    RAISE EXCEPTION 'invite_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT private.portal_invite_role_allowed(v_role, v_invite.role) THEN
    RAISE EXCEPTION 'invite_revoke_not_allowed' USING ERRCODE = '42501';
  END IF;

  IF v_invite.status <> 'pending' THEN
    RETURN jsonb_build_object('revoked', false, 'reason', v_invite.status);
  END IF;
  IF v_invite.expires_at <= now() THEN
    RETURN jsonb_build_object('revoked', false, 'reason', 'expired');
  END IF;

  UPDATE public.organization_invites SET status = 'revoked' WHERE id = v_invite.id;

  INSERT INTO public.subscription_audit_events(organization_id, actor_id, event_type, entity_type, entity_id, metadata)
  VALUES (v_org, v_user, 'portal_invite_revoked', 'organization_invite', v_invite.id::text,
    jsonb_build_object('role', v_invite.role));

  RETURN jsonb_build_object('revoked', true, 'invite_id', v_invite.id);
END;
$$;

REVOKE ALL ON FUNCTION public.portal_revoke_organization_invite(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal_revoke_organization_invite(uuid) TO authenticated;

COMMENT ON FUNCTION public.portal_revoke_organization_invite(uuid) IS
  'Cancela um convite pendente da própria organização. Só master/admin, com a senha confirmada na sessão.';

NOTIFY pgrst, 'reload schema';
