-- Excluir conta pelo console (só o dono), com senha, justificativa e auditoria.
--
-- A função antiga master_delete_user exige users.role = 'master_admin', e o dono do
-- console nem sempre tem esse papel. Esta confere o papel interno.
-- As vistorias NÃO são apagadas: ficam no histórico com o nome do agente.
-- Conta com documento emitido, ciência ou protocolo individual não pode ser apagada
-- (as chaves estrangeiras impedem): o erro orienta a bloquear.
-- Reversão: DROP FUNCTION public.internal_delete_account(uuid, text);
CREATE OR REPLACE FUNCTION public.internal_delete_account(p_user_id uuid, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_role text := private.current_internal_role(auth.uid());
  v_target public.users;
  v_inspections integer;
BEGIN
  IF v_actor IS NULL OR v_role IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'account_delete_not_allowed' USING ERRCODE = '42501';
  END IF;
  IF NOT private.has_aal2() THEN RAISE EXCEPTION 'aal2_required' USING ERRCODE = '42501'; END IF;
  IF char_length(btrim(coalesce(p_reason, ''))) NOT BETWEEN 8 AND 500 THEN
    RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
  END IF;
  IF p_user_id = v_actor THEN RAISE EXCEPTION 'cannot_delete_own_account' USING ERRCODE = '42501'; END IF;

  PERFORM 1 FROM auth.users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'account_not_found' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO v_target FROM public.users WHERE uid = p_user_id;
  IF v_target.role = 'master_admin'
     OR EXISTS (SELECT 1 FROM public.internal_staff s WHERE s.user_id = p_user_id AND s.status <> 'removed')
     OR EXISTS (SELECT 1 FROM public.owner_admins o WHERE o.user_id = p_user_id AND o.active) THEN
    RAISE EXCEPTION 'internal_staff_protected' USING ERRCODE = '42501';
  END IF;
  SELECT count(*) INTO v_inspections FROM public.vistorias WHERE "agenteUid" = p_user_id::text;

  BEGIN
    DELETE FROM public.atribuicoes
     WHERE supervisor_uid = p_user_id::text OR agente_uid = p_user_id::text;
    UPDATE public.agendamentos SET criado_por_uid = NULL WHERE criado_por_uid = p_user_id;
    UPDATE public.agendamentos SET agente_uid = NULL WHERE agente_uid = p_user_id;
    UPDATE public.invite_tokens SET "usadoPorUid" = NULL WHERE "usadoPorUid" = p_user_id;
    -- Só registra quem encerrou a sessão de outra pessoa; a sessão em si continua.
    UPDATE public.active_sessions SET ended_by = NULL WHERE ended_by = p_user_id;
    DELETE FROM public.users WHERE uid = p_user_id;
    DELETE FROM auth.users WHERE id = p_user_id;
  EXCEPTION WHEN foreign_key_violation OR restrict_violation THEN
    -- O bloco desfaz tudo o que fez acima.
    RAISE EXCEPTION 'account_has_linked_records' USING ERRCODE = '23503';
  END;

  INSERT INTO public.internal_access_events(actor_id, actor_role, action, target_type, target_id, result, reason, metadata)
  VALUES (v_actor, v_role, 'account.delete', 'user', p_user_id::text, 'allowed', btrim(p_reason),
          jsonb_build_object('name', v_target.name, 'role', v_target.role, 'inspections_kept', v_inspections));
  RETURN jsonb_build_object('ok', true, 'user_id', p_user_id, 'inspections_kept', v_inspections);
END $$;
REVOKE ALL ON FUNCTION public.internal_delete_account(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.internal_delete_account(uuid, text) TO authenticated;
