-- B15: vistoria devolvida pelo QE não tinha como voltar para a fila.
--
-- Só abre um novo ciclo de revisão (o agente corrige fotos por
-- update_inspection_media e reenvia). NÃO altera respostas, cálculo, risco,
-- protocolo, laudo nem ciência: isso depende de decisão do Pedro.
--
-- ANTES DE APLICAR, conferir no banco:
--   SELECT status, count(*) FROM public.revisoes_qe GROUP BY 1;
--   SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'public.revisoes_qe'::regclass;
--   A tabela public.internal_access_events precisa existir (auditoria).

CREATE OR REPLACE FUNCTION public.qe_reenviar_vistoria(p_inspection_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v public.vistorias%ROWTYPE;
  v_last public.revisoes_qe%ROWTYPE;
  v_review_id uuid;
BEGIN
  SELECT * INTO v FROM public.vistorias WHERE id = p_inspection_id FOR UPDATE;
  IF v_actor IS NULL OR v.id IS NULL OR v."agenteUid"::text IS DISTINCT FROM v_actor::text OR v.owner_archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_last FROM public.revisoes_qe WHERE vistoria_id = v.id ORDER BY ciclo DESC LIMIT 1;
  -- Repetição do mesmo pedido (rede instável) devolve o ciclo já aberto.
  IF v_last.status = 'pendente' AND v_last.ciclo > 1 THEN RETURN v_last.ciclo; END IF;
  IF v_last.status IS DISTINCT FROM 'devolvida' THEN
    RAISE EXCEPTION 'inspection_not_returned' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.revisoes_qe (vistoria_id, organization_id, municipio, ciclo, status)
  VALUES (v.id, v.organization_id, v.municipio, v_last.ciclo + 1, 'pendente')
  RETURNING id INTO v_review_id;

  INSERT INTO public.internal_access_events(actor_id, actor_role, action, target_type, target_id, result, metadata)
  VALUES (v_actor, 'agent', 'quality.inspection_resubmitted', 'inspection', v.id::text, 'allowed',
          jsonb_build_object('review_id', v_review_id, 'cycle', v_last.ciclo + 1));

  PERFORM private.emit_inbox_event(
    'qe.review_pending', 'qe',
    CASE WHEN v.organization_id IS NULL THEN 'individual' ELSE 'organization' END,
    CASE WHEN v.organization_id IS NULL THEN 'individual' ELSE 'organization' END,
    v_actor, v.organization_id, NULL, 'qe_review', v_review_id::text, 'info',
    'Vistoria corrigida na fila de qualidade',
    coalesce(nullif(btrim(v."agenteNome"), ''), 'Um agente') || ' reenviou a vistoria em '
      || coalesce(nullif(btrim(v.endereco), ''), 'endereço não informado') || '.',
    'qe',
    jsonb_build_object('vistoria_id', v.id, 'revisao_id', v_review_id, 'ciclo', v_last.ciclo + 1),
    'qe_review_pending:' || v_review_id::text,
    'qe:' || v.id::text,
    ARRAY(SELECT u.uid FROM public.users u
      WHERE u.role IN ('supervisor', 'admin') AND coalesce(u."isApproved", false) AND u.uid <> v_actor
        AND CASE WHEN v.organization_id IS NULL THEN u.municipio = v.municipio
                 ELSE EXISTS (SELECT 1 FROM public.organization_members om
                   WHERE om.organization_id = v.organization_id AND om.user_id = u.uid AND om.status = 'active') END)
  );

  RETURN v_last.ciclo + 1;
END;
$$;
REVOKE ALL ON FUNCTION public.qe_reenviar_vistoria(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.qe_reenviar_vistoria(uuid) TO authenticated;
