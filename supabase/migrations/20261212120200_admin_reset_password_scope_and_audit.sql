-- S4: admin_reset_password limitava o admin só pelo texto do município, permitia
-- redefinir a senha da equipe TCS e não deixava registro.
--
-- ANTES DE APLICAR, conferir no banco:
--   SELECT pg_get_functiondef('public.admin_reset_password(uuid,text)'::regprocedure);
--   (se houver regra que só exista no banco, trazer para cá)
--   SELECT count(*) FROM public.users WHERE role IN ('admin','master_admin') AND organization_id IS NULL;
--   (admin sem organização continua limitado pelo município)

CREATE OR REPLACE FUNCTION public.admin_reset_password(p_uid uuid, p_new_password text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  caller public.users;
  target public.users;
BEGIN
  IF v_actor IS NULL OR p_uid IS NULL OR p_new_password IS NULL OR length(p_new_password) < 8 THEN
    RAISE EXCEPTION 'Dados inválidos para redefinição de senha.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO caller FROM public.users WHERE uid = v_actor AND "isApproved";
  SELECT * INTO target FROM public.users WHERE uid = p_uid;

  -- O owner da TCS vale como master_admin, com ou sem perfil em public.users.
  IF private.current_internal_role(v_actor) = 'owner' THEN caller.role := 'master_admin'; caller.uid := v_actor; END IF;

  IF caller.uid IS NULL OR target.uid IS NULL
     OR coalesce(caller.role, '') NOT IN ('admin', 'master_admin')
     -- contas da equipe TCS nunca são redefinidas por este caminho
     OR EXISTS (SELECT 1 FROM public.internal_staff s WHERE s.user_id = p_uid AND s.status <> 'removed')
     OR EXISTS (SELECT 1 FROM public.owner_admins o WHERE o.user_id = p_uid AND o.active)
     OR (caller.role = 'admin' AND (
           target.role = 'master_admin'
           OR CASE
                WHEN caller.organization_id IS NOT NULL AND target.organization_id IS NOT NULL
                  THEN caller.organization_id <> target.organization_id
                ELSE nullif(lower(btrim(caller.municipio)), '') IS DISTINCT FROM lower(btrim(target.municipio))
              END))
  THEN
    RAISE EXCEPTION 'Acesso negado para redefinir a senha deste usuário.' USING ERRCODE = '42501';
  END IF;

  UPDATE auth.users
     SET encrypted_password = extensions.crypt(p_new_password, extensions.gen_salt('bf')), updated_at = now()
   WHERE id = p_uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Usuário não encontrado.' USING ERRCODE = 'P0002'; END IF;

  INSERT INTO public.internal_access_events(actor_id, actor_role, action, target_type, target_id, result, metadata)
  VALUES (v_actor, caller.role, 'account.password_reset', 'user', p_uid::text, 'allowed',
          jsonb_build_object('organization_id', target.organization_id, 'municipio', target.municipio));
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reset_password(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reset_password(uuid, text) TO authenticated;
