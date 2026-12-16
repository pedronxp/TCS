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

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT statement FROM private.inspection_trash_rollback ORDER BY object LOOP
    EXECUTE r.statement;
  END LOOP;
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
  private.inspection_actor_name(), private.guard_inspection_trash(), private.guard_trashed_inspection_child();
DROP TABLE private.inspection_trash_rollback;
COMMIT;
