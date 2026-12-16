-- Restaura a auditoria do app, a lista de dispositivos do portal e a correção de ciência.
--
-- Causa: funções SECURITY INVOKER chamavam o esquema private, ao qual o papel
-- authenticated não tem USAGE ("permission denied for schema private").
-- O acesso ao esquema private continua fechado de propósito: abri-lo reativaria
-- gravações diretas em outras tabelas. Nenhum dado existente é alterado.

CREATE OR REPLACE FUNCTION private.audit_logs_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_name text;
  v_role text;
  v_own_org uuid;
BEGIN
  -- Mesmo bloqueio de antes para a conta de teste local.
  IF private.is_local_test_account() THEN
    RAISE EXCEPTION 'local_test_account_write_blocked' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  -- Gravação feita por um usuário: autor e horário vêm do servidor, não do aparelho.
  IF TG_OP = 'INSERT' AND v_uid IS NOT NULL THEN
    SELECT u.name, u.role INTO v_name, v_role
    FROM public.users u
    WHERE u.uid = v_uid;

    NEW.ator_uid := v_uid;
    NEW.ator_nome := COALESCE(v_name, NEW.ator_nome);
    NEW.ator_role := v_role;
    NEW.criado_em := now();

    -- Ninguém registra em organização da qual não participa.
    IF v_role IS DISTINCT FROM 'master_admin' AND NOT EXISTS (
      SELECT 1 FROM public.organization_members m
      WHERE m.user_id = v_uid AND m.status = 'active'
        AND m.organization_id = NEW.organization_id
    ) THEN
      SELECT m.organization_id INTO v_own_org
      FROM public.organization_members m
      WHERE m.user_id = v_uid AND m.status = 'active'
      ORDER BY m.organization_id
      LIMIT 1;
      NEW.organization_id := v_own_org;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.audit_logs_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS block_local_test_audit_logs ON public.audit_logs;
DROP TRIGGER IF EXISTS block_local_test_all_writes ON public.audit_logs;
DROP TRIGGER IF EXISTS audit_logs_guard ON public.audit_logs;
CREATE TRIGGER audit_logs_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION private.audit_logs_guard();

-- Já filtra por auth.uid(); só devolve as sessões de quem chama.
ALTER FUNCTION public.portal_list_own_sessions() SECURITY DEFINER SET search_path = '';

-- A função private chamada aqui já confere login, papel e motivo.
ALTER FUNCTION public.append_document_acknowledgement_correction(uuid, text, text) SECURITY DEFINER;
