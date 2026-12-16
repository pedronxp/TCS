-- Reverte 20261217100000_inspection_trash.sql. NÃO é migração: rodar à mão, só com
-- autorização. Restaura funções, política, GRANT DELETE e gatilhos ao estado anterior.
--
-- Ficam de propósito (dados e numeração): as colunas deleted_*, private.inspection_tombstones,
-- os registros em audit_logs e a versão nova de private.protocol_code_max_seq, para um
-- protocolo já excluído nunca ser emitido de novo.
BEGIN;
SET LOCAL check_function_bodies = off;

-- Com a lixeira cheia, reverter faria as excluídas reaparecerem.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.vistorias WHERE deleted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'restaure_ou_exclua_a_lixeira_antes';
  END IF;
  IF to_regclass('private.inspection_trash_rollback') IS NULL THEN
    RAISE EXCEPTION 'sem_copia_para_reverter';
  END IF;
END $$;

DROP POLICY IF EXISTS vistorias_portal_delete ON public.vistorias;

-- Função corrigida depois da lixeira não volta à versão antiga: se a lixeira só
-- tinha trocado a tabela pela visão, desfaz só a troca; nos demais casos, aborta.
DO $$
DECLARE
  r record;
  v_current text;
  v_blocked text := '';
  v_pattern constant text := '\m(from|join|update)(\s+)(public\.)?vistorias\M(?!\s*\.)';
BEGIN
  FOR r IN SELECT object, statement, applied FROM private.inspection_trash_rollback ORDER BY object LOOP
    IF r.object NOT LIKE 'function:%' THEN
      EXECUTE r.statement;
      CONTINUE;
    END IF;
    v_current := pg_get_functiondef(to_regprocedure(substr(r.object, 10)));
    IF v_current IS NOT DISTINCT FROM r.applied THEN
      EXECUTE r.statement;
    ELSIF regexp_replace(r.statement, v_pattern, '\1\2vistorias_ativas.vistorias', 'gi') IS NOT DISTINCT FROM r.applied THEN
      EXECUTE replace(v_current, 'vistorias_ativas.vistorias', 'public.vistorias');
    ELSE
      v_blocked := v_blocked || ' ' || substr(r.object, 10);
    END IF;
  END LOOP;
  IF v_blocked <> '' THEN
    RAISE EXCEPTION 'funcao_alterada_depois_da_lixeira:%', v_blocked;
  END IF;
END $$;
-- A permissão de executar a exclusão antiga não vem na definição da função.
GRANT EXECUTE ON FUNCTION public.delete_operational_inspection(uuid, text) TO authenticated;

DROP TRIGGER IF EXISTS aa_vistorias_guard_trash ON public.vistorias;
DO $$
DECLARE v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['generated_documents', 'revisoes_qe', 'inspection_media_waivers'] LOOP
    IF to_regclass('public.' || v_table) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS guard_trashed_inspection ON public.%I', v_table);
    END IF;
  END LOOP;
END $$;
DROP POLICY IF EXISTS vistorias_hide_trashed ON public.vistorias;
DROP POLICY IF EXISTS vistorias_hide_trashed_update ON public.vistorias;

DROP VIEW IF EXISTS vistorias_ativas.vistorias;
DROP SCHEMA IF EXISTS vistorias_ativas;

DROP FUNCTION IF EXISTS public.trash_inspection(uuid, text), public.restore_inspection(uuid, text),
  public.purge_inspection(uuid, text, text), public.list_trashed_inspections(), public.deleted_inspection_ids(uuid[]);
DROP FUNCTION IF EXISTS private.require_inspection_trash(text), private.can_manage_inspection_trash(),
  private.inspection_has_issued_document(uuid), private.log_inspection_trash(text, public.vistorias, text),
  private.inspection_actor_name(), private.guard_inspection_trash(), private.guard_trashed_inspection_child(),
  private.refresh_vistorias_ativas();
DROP TABLE private.inspection_trash_rollback;
COMMIT;
