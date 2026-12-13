-- S11: qe_status_vistoria não autorizava ninguém; um papel de revisor numa
-- organização valia em outra onde a pessoa é só agente; e dava para revisar a
-- própria vistoria.
--
-- ANTES DE APLICAR, conferir no banco:
--   SELECT pg_get_functiondef('public.qe_revisar(uuid,integer,jsonb,text,boolean)'::regprocedure);
--   Há equipes com um único revisor que também faz vistorias? Elas passam a
--   depender de outra pessoa para revisar as dele.

CREATE OR REPLACE FUNCTION private.can_review_organization(p_organization_id uuid, p_user_id uuid DEFAULT auth.uid())
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p_organization_id IS NULL
    OR coalesce(private.current_internal_role(p_user_id) = 'owner', false)
    OR EXISTS (SELECT 1 FROM public.users u WHERE u.uid = p_user_id
                AND (u.role = 'master_admin' OR u.organization_id = p_organization_id))
    OR coalesce(private.organization_role(p_organization_id, p_user_id) <> 'agent', false);
$$;
REVOKE ALL ON FUNCTION private.can_review_organization(uuid, uuid) FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF to_regprocedure('private.qe_revisar_unchecked(uuid,integer,jsonb,text,boolean)') IS NULL THEN
    ALTER FUNCTION public.qe_revisar(uuid, integer, jsonb, text, boolean) SET SCHEMA private;
    ALTER FUNCTION private.qe_revisar(uuid, integer, jsonb, text, boolean) RENAME TO qe_revisar_unchecked;
  END IF;
  IF to_regprocedure('private.qe_fila_unchecked()') IS NULL THEN
    ALTER FUNCTION public.qe_fila() SET SCHEMA private;
    ALTER FUNCTION private.qe_fila() RENAME TO qe_fila_unchecked;
    EXECUTE format(
      'CREATE FUNCTION public.qe_fila() RETURNS %s LANGUAGE sql STABLE SECURITY DEFINER SET search_path = %L AS $body$
         SELECT q.* FROM private.qe_fila_unchecked() q
         WHERE EXISTS (SELECT 1 FROM public.revisoes_qe r
           WHERE r.id = q.%I AND private.can_review_organization(r.organization_id)) $body$',
      pg_get_function_result('private.qe_fila_unchecked()'::regprocedure), '',
      (SELECT proargnames[1] FROM pg_proc WHERE oid = 'private.qe_fila_unchecked()'::regprocedure));
  END IF;
END $$;
REVOKE ALL ON FUNCTION private.qe_revisar_unchecked(uuid, integer, jsonb, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.qe_fila_unchecked() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.qe_fila() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.qe_fila() TO authenticated;

CREATE OR REPLACE FUNCTION public.qe_revisar(p_revisao_id uuid, p_nota integer, p_checklist jsonb, p_parecer text, p_aprovado boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_org uuid; v_agent text;
BEGIN
  SELECT r.organization_id, v."agenteUid"::text INTO v_org, v_agent
  FROM public.revisoes_qe r JOIN public.vistorias v ON v.id = r.vistoria_id
  WHERE r.id = p_revisao_id;
  IF v_agent = auth.uid()::text THEN
    RAISE EXCEPTION 'self_review_not_allowed' USING ERRCODE = '42501';
  END IF;
  IF NOT private.can_review_organization(v_org) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  PERFORM private.qe_revisar_unchecked(p_revisao_id, p_nota, p_checklist, p_parecer, p_aprovado);
END;
$$;
REVOKE ALL ON FUNCTION public.qe_revisar(uuid, integer, jsonb, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.qe_revisar(uuid, integer, jsonb, text, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.qe_status_vistoria(p_vistoria_id uuid)
RETURNS TABLE (status text, ciclo integer, nota integer, parecer text, respondida_em timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.vistorias v WHERE v.id = p_vistoria_id
      AND private.can_access_document_scope(v.organization_id, nullif(v."agenteUid"::text, '')::uuid)) THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT r.status, r.ciclo, r.nota, r.parecer, r.respondida_em
  FROM public.revisoes_qe r
  WHERE r.vistoria_id = p_vistoria_id
  ORDER BY r.ciclo DESC LIMIT 1;
END;
$$;
REVOKE ALL ON FUNCTION public.qe_status_vistoria(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.qe_status_vistoria(uuid) TO authenticated;
