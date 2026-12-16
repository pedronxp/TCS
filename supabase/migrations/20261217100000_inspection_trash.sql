-- ============================================================
-- Lixeira de vistorias. APLICADA em produção em 2026-12-16 (versão 20261216151223).
--
-- "Excluir" manda para a lixeira (deleted_at); "Excluir definitivamente" só dentro
-- dela e só sem documento emitido. Somente Master (users.role = master_admin) ou
-- dono (internal_staff owner), com a senha confirmada (private.has_aal2) e motivo.
-- Tudo vai para public.audit_logs (autor e hora vêm de private.audit_logs_guard).
--
-- Por que colunas novas e não as existentes:
--   - archived_at: arquivamento de arquivos para o Drive (archive-lifecycle). Também
--     tira a vistoria da página pública. Não é exclusão.
--   - owner_archived_at: "Arquivada" do dono (app e administração), somente leitura,
--     visível ao owner; também marca vistorias de teste nas contas vinculadas.
--     Misturar com lixeira traria arquivadas e testes para a exclusão definitiva.
--
-- Conferido em 2026-12-16 contra a leitura do banco real (74 funções que citam
-- vistorias, políticas, gatilhos e FKs). O bloco 7 aborta, dizendo o nome, se
-- até a aplicação surgir função que leia vistorias fora das listas.
-- Reversão: scripts/rollback-inspection-trash.sql (não é migração).
-- Rodar em UMA transação (supabase db push / apply_migration já fazem isso).
--
-- DEPOIS de qualquer coluna nova em public.vistorias, recrie vistorias_ativas.vistorias.
-- ============================================================

-- 1. Colunas
ALTER TABLE public.vistorias
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_by uuid,
  -- Nome guardado no ato: continua legível se a conta for apagada.
  ADD COLUMN IF NOT EXISTS deleted_by_name text,
  ADD COLUMN IF NOT EXISTS delete_reason text;
CREATE INDEX IF NOT EXISTS vistorias_deleted_at_idx ON public.vistorias (deleted_at) WHERE deleted_at IS NOT NULL;

-- 2. Vistorias excluídas definitivamente: o protocolo nunca volta e o id não é recriado.
CREATE TABLE IF NOT EXISTS private.inspection_tombstones (
  inspection_id uuid PRIMARY KEY,
  protocol text,
  agent_uid text,
  purged_at timestamptz NOT NULL DEFAULT now(),
  purged_by uuid NOT NULL,
  reason text NOT NULL
);
REVOKE ALL ON TABLE private.inspection_tombstones FROM PUBLIC, anon, authenticated;

-- 3. Quem pode usar a lixeira
CREATE OR REPLACE FUNCTION private.can_manage_inspection_trash()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    private.is_active_internal_owner()
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.uid::text = auth.uid()::text AND u.role = 'master_admin' AND coalesce(u."isApproved", false)
    )
  )
$$;
REVOKE ALL ON FUNCTION private.can_manage_inspection_trash() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.inspection_actor_name()
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(nullif(btrim(u.name), ''), nullif(btrim(u.username), ''))
    FROM public.users u WHERE u.uid::text = auth.uid()::text
$$;
REVOKE ALL ON FUNCTION private.inspection_actor_name() FROM PUBLIC, anon, authenticated;

-- 4. Trava: só as funções da lixeira mexem no estado de exclusão ou apagam vistorias.
--    Rotinas do sistema (sem usuário) continuam como antes.
CREATE OR REPLACE FUNCTION private.guard_inspection_trash()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF EXISTS (SELECT 1 FROM private.inspection_tombstones t WHERE t.inspection_id = NEW.id) THEN
      RAISE EXCEPTION 'inspection_deleted' USING ERRCODE = 'P0001';
    END IF;
    IF auth.uid() IS NOT NULL AND (NEW.deleted_at IS NOT NULL OR NEW.deleted_by IS NOT NULL OR NEW.deleted_by_name IS NOT NULL OR NEW.delete_reason IS NOT NULL) THEN
      RAISE EXCEPTION 'inspection_deleted' USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
  END IF;

  IF coalesce(current_setting('tcs.trash_operation', true), '') = 'on' THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  -- Nem rotina do sistema move os arquivos de algo que ainda dá para restaurar.
  IF TG_OP = 'UPDATE' AND OLD.deleted_at IS NOT NULL
     AND to_jsonb(NEW)->>'storage_location' IS DISTINCT FROM to_jsonb(OLD)->>'storage_location' THEN
    RAISE EXCEPTION 'inspection_deleted' USING ERRCODE = 'P0001';
  END IF;

  IF auth.uid() IS NULL THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'inspection_delete_requires_trash' USING ERRCODE = '42501';
  END IF;

  -- Vínculo de conta acompanha a vistoria também na lixeira, para ela voltar na
  -- organização certa: só organização e arquivo de teste podem mudar.
  IF (OLD.deleted_at IS NOT NULL
       AND to_jsonb(NEW) - 'organization_id' - 'owner_archived_at'
           IS DISTINCT FROM to_jsonb(OLD) - 'organization_id' - 'owner_archived_at')
     OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at
     OR NEW.deleted_by IS DISTINCT FROM OLD.deleted_by
     OR NEW.deleted_by_name IS DISTINCT FROM OLD.deleted_by_name
     OR NEW.delete_reason IS DISTINCT FROM OLD.delete_reason THEN
    RAISE EXCEPTION 'inspection_deleted' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_inspection_trash() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS aa_vistorias_guard_trash ON public.vistorias;
CREATE TRIGGER aa_vistorias_guard_trash BEFORE INSERT OR UPDATE OR DELETE ON public.vistorias
FOR EACH ROW EXECUTE FUNCTION private.guard_inspection_trash();

-- Nada novo (documento, revisão, dispensa de mídia) entra numa vistoria na lixeira.
CREATE OR REPLACE FUNCTION private.guard_trashed_inspection_child()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_id uuid;
BEGIN
  v_id := coalesce((to_jsonb(NEW)->>'vistoria_id')::uuid, (to_jsonb(NEW)->>'inspection_id')::uuid);
  IF auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.vistorias v WHERE v.id = v_id AND v.deleted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'inspection_deleted' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_trashed_inspection_child() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['generated_documents', 'revisoes_qe', 'inspection_media_waivers'] LOOP
    IF to_regclass('public.' || v_table) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS guard_trashed_inspection ON public.%I', v_table);
      EXECUTE format('CREATE TRIGGER guard_trashed_inspection BEFORE INSERT ON public.%I FOR EACH ROW EXECUTE FUNCTION private.guard_trashed_inspection_child()', v_table);
    END IF;
  END LOOP;
END $$;

-- 5. Leitura direta (app, portal, painel, mapas, contagens): a lixeira fica invisível.
DROP POLICY IF EXISTS vistorias_hide_trashed ON public.vistorias;
CREATE POLICY vistorias_hide_trashed ON public.vistorias AS RESTRICTIVE FOR SELECT TO authenticated, anon
USING (deleted_at IS NULL);
DROP POLICY IF EXISTS vistorias_hide_trashed_update ON public.vistorias;
CREATE POLICY vistorias_hide_trashed_update ON public.vistorias AS RESTRICTIVE FOR UPDATE TO authenticated, anon
USING (deleted_at IS NULL);

-- 6. Cópia do que será substituído, para o script de reversão.
CREATE TABLE IF NOT EXISTS private.inspection_trash_rollback (
  object text PRIMARY KEY,
  statement text NOT NULL,
  -- Como a lixeira deixou a função: a reversão só regrava se ninguém mexeu depois.
  applied text
);
REVOKE ALL ON TABLE private.inspection_trash_rollback FROM PUBLIC, anon, authenticated, service_role;

-- 6.1 Fecha os caminhos que apagavam direto, sem registro.
INSERT INTO private.inspection_trash_rollback(object, statement)
SELECT 'policy:vistorias_portal_delete',
       format('CREATE POLICY vistorias_portal_delete ON public.vistorias FOR DELETE TO authenticated USING (%s)', qual)
  FROM pg_policies WHERE schemaname = 'public' AND tablename = 'vistorias' AND policyname = 'vistorias_portal_delete'
ON CONFLICT (object) DO NOTHING;
INSERT INTO private.inspection_trash_rollback(object, statement)
SELECT 'grant:delete:' || r, format('GRANT DELETE ON public.vistorias TO %I', r)
  FROM unnest(ARRAY['anon', 'authenticated']) AS r
 WHERE has_table_privilege(r, 'public.vistorias', 'DELETE')
ON CONFLICT (object) DO NOTHING;

DROP POLICY IF EXISTS vistorias_portal_delete ON public.vistorias;
REVOKE DELETE ON public.vistorias FROM anon, authenticated;

-- 7. Funções. SECURITY DEFINER ignora RLS, então as listadas em v_rewrite passam a
--    ler/alterar só as ativas, pela visão "vistorias" (mesmo nome: referências sem
--    apelido continuam válidas). Listas explícitas; o que surgir fora delas aborta.
CREATE SCHEMA IF NOT EXISTS vistorias_ativas;
REVOKE ALL ON SCHEMA vistorias_ativas FROM PUBLIC, anon, authenticated;
-- "SELECT *" numa visão fica congelado nas colunas do dia em que foi criada. Toda
-- migração que criar coluna em public.vistorias termina chamando esta função
-- (scripts/test-inspection-trash.mjs falha se alguma não chamar). Ela recria a visão
-- com as colunas novas no fim, mantendo permissões e opções (security_invoker).
CREATE OR REPLACE FUNCTION private.refresh_vistorias_ativas()
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE v_options text;
BEGIN
  SELECT array_to_string(c.reloptions, ', ') INTO v_options
    FROM pg_catalog.pg_class c WHERE c.oid = to_regclass('vistorias_ativas.vistorias');
  EXECUTE 'CREATE OR REPLACE VIEW vistorias_ativas.vistorias'
    || coalesce(' WITH (' || v_options || ')', '')
    || ' AS SELECT * FROM public.vistorias WHERE deleted_at IS NULL';
END $$;
REVOKE ALL ON FUNCTION private.refresh_vistorias_ativas() FROM PUBLIC, anon, authenticated;
SELECT private.refresh_vistorias_ativas();
REVOKE ALL ON vistorias_ativas.vistorias FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  v_rewrite constant text[] := ARRAY[
    -- Painel, portal, KPIs, buscas e relatórios: excluída não aparece nem conta
    'private.get_internal_customer_detail_base(text)',
    'private.get_internal_protocol_inspection_before_media(uuid)',
    'public.get_internal_protocol_inspection(uuid)',
    'public.get_dashboard_kpis_admin(text)',
    'public.get_dashboard_kpis_master()',
    'public.get_internal_agent_map(text,uuid,timestamp with time zone,timestamp with time zone,text[],text,text,text,double precision,double precision,double precision,double precision,integer)',
    'public.get_internal_agent_operations(text,uuid)',
    'public.get_internal_agent_summary(text,uuid,timestamp with time zone,timestamp with time zone,text[],text,text,text)',
    'public.get_internal_customer_detail(text)',
    'public.get_internal_customer_operations(text)',
    'public.get_internal_operational_statistics()',
    'public.get_owner_analytics()',
    'public.get_risk_by_municipio()',
    'public.get_top_municipios(integer)',
    'public.list_internal_agent_inspections(text,uuid,timestamp with time zone,timestamp with time zone,text[],text,text,text,timestamp with time zone,uuid,integer)',
    'public.list_internal_protocol_agents()',
    'public.list_internal_protocol_registry(text,uuid,text,integer,integer)',
    'public.list_internal_protocol_registry(text,uuid,integer,integer)',
    'public.search_internal_protocol_registry(text,uuid,text,text,text,uuid,text,integer,integer)',
    'public.internal_account_links_overview()',
    'public.internal_list_orphan_inspections(uuid)',
    'public.internal_preview_account_link(uuid,uuid)',
    'public.preview_individual_inspection_import(uuid)',
    'public.portal_get_dashboard()',
    'public.portal_get_inspection(uuid)',
    'public.portal_get_map_workspace()',
    'public.portal_get_reporting(jsonb)',
    'public.portal_get_workspace_unchecked(text)',
    'public.portal_list_acknowledgements()',
    -- Indicadores públicos e alertas/relatório mensal (retention não apaga arquivo nenhum)
    'public.refresh_public_marketing_snapshot()',
    'public.retention_daily_engine()',
    -- Documentos, mídia, agenda e ações sobre uma vistoria: na lixeira ela não existe
    'public.authorize_inspection_laudo_generation(uuid,text)',
    'public.authorize_inspection_upload(uuid)',
    'public.authorize_internal_agent_document(text,uuid,uuid,text)',
    'public.authorize_internal_customer_document(text,uuid,text)',
    'public.authorize_internal_protocol_resource(uuid,text)',
    'public.portal_authorize_inspection_document(uuid)',
    'private.register_generated_document_before_issuance(jsonb)',
    'public.register_generated_document(jsonb)',
    'private.finalize_document_acknowledgement(jsonb)',
    'public.finalize_inspection_laudo_generation(uuid,text,timestamp with time zone)',
    'public.mark_inspection_document_generated(uuid,text)',
    'public.get_inspection_media_status(uuid)',
    'public.update_inspection_media(uuid,text,text[],jsonb)',
    'public.update_inspection_requester(uuid,text)',
    'public.waive_inspection_missing_media(uuid,text,bigint)',
    'public.portal_create_appointment(uuid,text,timestamp with time zone,text)',
    'public.set_owner_inspection_archived(uuid,boolean,text,uuid)',
    -- Revisão de qualidade
    'private.qe_fila_unchecked()',
    'private.qe_revisar_unchecked(uuid,integer,jsonb,text,boolean)',
    'public.qe_reenviar_vistoria(uuid)',
    'public.qe_revisar(uuid,integer,jsonb,text,boolean)',
    'public.qe_status_vistoria(uuid)'
  ];
  v_keep constant text[] := ARRAY[
    -- Sincronização: precisa achar a linha excluída para falhar nela, sem recriar
    'public.sync_finalized_inspection(jsonb)',
    'private.sync_finalized_inspection_before_media(jsonb)',
    'private.sync_finalized_inspection_before_owner_check(jsonb)',
    -- Gatilhos de gravação: conferem se o id já existe e quais fotos já eram dele
    'private.fill_member_inspection_organization()',
    'private.guard_inspection_media_references()',
    'private.validate_inspection_media_manifest(jsonb,uuid)',
    -- Vínculo de conta: a excluída acompanha, para ser restaurada na organização certa
    'private.import_individual_inspections(uuid,uuid,uuid,text)',
    'private.move_orphan_inspections(uuid[],uuid,text)',
    'public.internal_assign_inspections(uuid,uuid,uuid[],text,uuid)',
    'public.internal_set_account_access(uuid,text,text,uuid)',
    -- Numeração de protocolo: excluída continua contando
    'private.protocol_code_max_seq(text,integer)',
    -- SECURITY INVOKER: a política de leitura já esconde a excluída
    'public.get_municipios_stats()',
    'public.get_inspection_document_identity(uuid,text)',
    'private.refresh_vistorias_ativas()',
    -- A própria lixeira (criadas ou substituídas nesta migração)
    'private.guard_inspection_trash()',
    'private.guard_trashed_inspection_child()',
    'private.inspection_has_issued_document(uuid)',
    'public.delete_operational_inspection(uuid,text)',
    'public.master_delete_user(uuid,boolean)',
    'public.trash_inspection(uuid,text)',
    'public.restore_inspection(uuid,text)',
    'public.purge_inspection(uuid,text,text)',
    'public.list_trashed_inspections()',
    'public.deleted_inspection_ids(uuid[])'
  ];
  -- Gatilhos que barrariam a própria lixeira (arquivadas/testes e equipe interna).
  v_bypass constant text[] := ARRAY[
    'private.guard_owner_archived_inspection()',
    'private.enforce_internal_mobile_field_inspection_scope()'
  ];
  v_replaced constant text[] := ARRAY[
    'public.delete_operational_inspection(uuid,text)',
    'public.master_delete_user(uuid,boolean)'
  ];
  v_reads constant text := '\m(from|join|update|into)(\s+only)?\s+(public\.)?"?vistorias\M(?!\s*\.)';
  v_pattern constant text := '\m(from|join|update)(\s+)(public\.)?vistorias\M(?!\s*\.)';
  v_sig text;
  v_oid oid;
  v_def text;
  v_names text;
BEGIN
  FOREACH v_sig IN ARRAY v_rewrite || v_bypass || v_replaced LOOP
    IF to_regprocedure(v_sig) IS NULL THEN RAISE EXCEPTION 'funcao_esperada_ausente: %', v_sig; END IF;
  END LOOP;

  SELECT string_agg(p.oid::regprocedure::text, '; ') INTO v_names
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname IN ('public', 'private') AND p.prosrc ~* v_reads
     AND NOT EXISTS (SELECT 1 FROM unnest(v_rewrite || v_keep) AS s(sig) WHERE to_regprocedure(s.sig) = p.oid);
  IF v_names IS NOT NULL THEN
    RAISE EXCEPTION 'funcao_le_vistorias_fora_da_lista: %', v_names;
  END IF;

  SELECT string_agg(p.oid::regprocedure::text, '; ') INTO v_names
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname IN ('public', 'private') AND p.prosrc ~* 'delete\s+from\s+(only\s+)?(public\.)?"?vistorias\M'
     AND p.proname <> 'purge_inspection'
     AND NOT EXISTS (SELECT 1 FROM unnest(v_replaced) AS s(sig) WHERE to_regprocedure(s.sig) = p.oid);
  IF v_names IS NOT NULL THEN
    RAISE EXCEPTION 'funcao_apaga_vistoria_fora_da_lista: %', v_names;
  END IF;

  -- Estado anterior: dono, SECURITY DEFINER, search_path e permissões.
  DROP TABLE IF EXISTS pg_temp.trash_fn_before;
  CREATE TEMP TABLE trash_fn_before AS
  SELECT p.oid, p.proowner, p.prosecdef, p.proconfig::text AS config, p.proacl::text AS acl
    FROM pg_proc p
   WHERE p.oid IN (SELECT to_regprocedure(s.sig) FROM unnest(v_rewrite || v_bypass || ARRAY['public.master_delete_user(uuid,boolean)']) AS s(sig));

  FOREACH v_sig IN ARRAY v_rewrite || v_bypass || v_replaced LOOP
    INSERT INTO private.inspection_trash_rollback(object, statement)
    VALUES ('function:' || v_sig, pg_get_functiondef(to_regprocedure(v_sig)))
    ON CONFLICT (object) DO NOTHING;
  END LOOP;

  FOREACH v_sig IN ARRAY v_rewrite LOOP
    v_oid := to_regprocedure(v_sig);
    v_def := pg_get_functiondef(v_oid);
    IF v_def ~* v_pattern THEN
      EXECUTE regexp_replace(v_def, v_pattern, '\1\2vistorias_ativas.vistorias', 'gi');
    ELSIF position('vistorias_ativas.vistorias' IN v_def) = 0 THEN
      RAISE EXCEPTION 'funcao_listada_nao_le_vistorias: %', v_sig;
    END IF;
    IF (SELECT prosrc FROM pg_proc WHERE oid = v_oid) ~* v_reads THEN
      RAISE EXCEPTION 'funcao_ainda_le_public_vistorias: %', v_sig;
    END IF;
  END LOOP;

  FOREACH v_sig IN ARRAY v_bypass LOOP
    v_def := pg_get_functiondef(to_regprocedure(v_sig));
    IF position('tcs.trash_operation' IN v_def) = 0 THEN
      v_def := regexp_replace(v_def, '\mBEGIN\M', E'BEGIN\n  IF coalesce(current_setting(''tcs.trash_operation'', true), '''') = ''on'' THEN\n    IF TG_OP = ''DELETE'' THEN RETURN OLD; END IF;\n    RETURN NEW;\n  END IF;', 'i');
      IF position('tcs.trash_operation' IN v_def) = 0 THEN RAISE EXCEPTION 'gatilho_sem_begin: %', v_sig; END IF;
      EXECUTE v_def;
    END IF;
  END LOOP;
END $$;

-- 7.1 Caminho antigo: recusa.
CREATE OR REPLACE FUNCTION public.delete_operational_inspection(p_inspection_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'use_inspection_trash' USING ERRCODE = '42501';
END $$;
REVOKE ALL ON FUNCTION public.delete_operational_inspection(uuid, text) FROM PUBLIC, anon, authenticated;

-- 7.2 Excluir usuário: mesma assinatura e mesmas regras da definição lida no banco.
--     Só muda o destino das vistorias: lixeira com auditoria, nunca DELETE.
CREATE OR REPLACE FUNCTION public.master_delete_user(p_target_uid uuid, p_delete_vistorias boolean DEFAULT false)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'auth', 'pg_catalog'
AS $function$
DECLARE
  v_actor_role TEXT;
  v_target_role TEXT;
  v_inspection public.vistorias;
  v_reason constant text := 'Exclusão da conta do vistoriador';
BEGIN
  SELECT role INTO v_actor_role FROM public.users WHERE uid = auth.uid();
  IF v_actor_role IS NULL OR v_actor_role <> 'master_admin' THEN
    RAISE EXCEPTION 'Acesso negado: apenas master_admin pode excluir usuários.';
  END IF;

  SELECT role INTO v_target_role FROM public.users WHERE uid = p_target_uid;
  IF v_target_role IS NULL THEN
    RAISE EXCEPTION 'Usuário alvo não encontrado.';
  END IF;
  IF p_target_uid = auth.uid() THEN
    RAISE EXCEPTION 'Não é permitido excluir o próprio usuário.';
  END IF;
  IF v_target_role = 'master_admin' THEN
    RAISE EXCEPTION 'Não é permitido excluir outro master_admin.';
  END IF;

  -- Remove vínculos operacionais
  DELETE FROM public.atribuicoes
  WHERE supervisor_uid = p_target_uid::text
     OR agente_uid = p_target_uid::text;
  UPDATE public.agendamentos SET criado_por_uid = NULL WHERE criado_por_uid = p_target_uid;
  UPDATE public.agendamentos SET agente_uid = NULL WHERE agente_uid = p_target_uid;
  UPDATE public.invite_tokens SET "usadoPorUid" = NULL WHERE "usadoPorUid" = p_target_uid;

  IF p_delete_vistorias THEN
    PERFORM set_config('tcs.trash_operation', 'on', true);
    FOR v_inspection IN
      UPDATE public.vistorias
         SET deleted_at = now(), deleted_by = auth.uid(),
             deleted_by_name = private.inspection_actor_name(), delete_reason = v_reason
       WHERE "agenteUid" = p_target_uid::text AND deleted_at IS NULL
      RETURNING *
    LOOP
      PERFORM private.log_inspection_trash('vistoria_excluida', v_inspection, v_reason);
    END LOOP;
    PERFORM set_config('tcs.trash_operation', 'off', true);
  END IF;

  DELETE FROM public.users WHERE uid = p_target_uid;
  DELETE FROM auth.users WHERE id = p_target_uid;
END;
$function$;

-- 7.3 Nada de dono, SECURITY DEFINER, search_path ou permissão pode ter mudado.
DO $$
DECLARE v_names text;
BEGIN
  SELECT string_agg(p.oid::regprocedure::text, '; ') INTO v_names
    FROM trash_fn_before b JOIN pg_proc p ON p.oid = b.oid
   WHERE p.proowner <> b.proowner OR p.prosecdef <> b.prosecdef
      OR p.proconfig::text IS DISTINCT FROM b.config OR p.proacl::text IS DISTINCT FROM b.acl;
  IF v_names IS NOT NULL THEN RAISE EXCEPTION 'atributos_de_funcao_mudaram: %', v_names; END IF;
END $$;
DROP TABLE pg_temp.trash_fn_before;

-- Protocolo de vistoria excluída definitivamente continua contando para a numeração.
CREATE OR REPLACE FUNCTION private.protocol_code_max_seq(p_code text, p_year integer)
RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  WITH issued(protocol) AS (
    SELECT protocolo FROM public.vistorias WHERE protocolo IS NOT NULL
    UNION ALL SELECT protocol FROM public.protocol_allocation_events
    UNION ALL SELECT protocol FROM public.individual_protocol_allocation_events
    UNION ALL SELECT protocol FROM private.inspection_tombstones WHERE protocol IS NOT NULL
  ), prefixed AS (
    SELECT substr(protocol, char_length('TCS-' || p_code || '-' || p_year || '-') + 1) AS tail
    FROM issued
    WHERE starts_with(protocol, 'TCS-' || p_code || '-' || p_year || '-')
  )
  SELECT coalesce(max(tail::bigint), 0) FROM prefixed WHERE tail ~ '^[0-9]{1,12}$'
$$;
REVOKE ALL ON FUNCTION private.protocol_code_max_seq(text, integer) FROM PUBLIC, anon, authenticated;

-- 8. Operações da lixeira
CREATE OR REPLACE FUNCTION private.require_inspection_trash(p_reason text)
RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.can_manage_inspection_trash() THEN
    RAISE EXCEPTION 'inspection_trash_forbidden' USING ERRCODE = '42501';
  END IF;
  IF NOT private.has_aal2() THEN
    RAISE EXCEPTION 'aal2_required' USING ERRCODE = '42501';
  END IF;
  IF char_length(btrim(coalesce(p_reason, ''))) NOT BETWEEN 5 AND 500 THEN
    RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
  END IF;
END $$;
REVOKE ALL ON FUNCTION private.require_inspection_trash(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.inspection_has_issued_document(p_inspection_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.generated_documents d WHERE d.vistoria_id = p_inspection_id)
    OR EXISTS (
      SELECT 1 FROM public.vistorias v WHERE v.id = p_inspection_id
        AND (nullif(v.laudo_url, '') IS NOT NULL OR v.laudo_gerado_em IS NOT NULL
          OR v.relatorio_gerado_em IS NOT NULL OR v.termo_gerado_em IS NOT NULL)
    )
$$;
REVOKE ALL ON FUNCTION private.inspection_has_issued_document(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.log_inspection_trash(p_action text, p_inspection public.vistorias, p_reason text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Autor e horário são preenchidos por private.audit_logs_guard.
  INSERT INTO public.audit_logs(acao, alvo_id, alvo_tipo, organization_id, detalhes)
  VALUES (p_action, p_inspection.id::text, 'vistoria', p_inspection.organization_id,
    jsonb_build_object('protocolo', p_inspection.protocolo, 'motivo', btrim(p_reason), 'municipio', p_inspection.municipio));
END $$;
REVOKE ALL ON FUNCTION private.log_inspection_trash(text, public.vistorias, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.trash_inspection(p_inspection_id uuid, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v public.vistorias;
BEGIN
  PERFORM private.require_inspection_trash(p_reason);
  SELECT * INTO v FROM public.vistorias WHERE id = p_inspection_id FOR UPDATE;
  IF v.id IS NULL THEN RAISE EXCEPTION 'inspection_not_found' USING ERRCODE = 'P0002'; END IF;
  IF v.deleted_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'inspection_id', v.id, 'deleted_at', v.deleted_at);
  END IF;
  PERFORM set_config('tcs.trash_operation', 'on', true);
  UPDATE public.vistorias SET deleted_at = now(), deleted_by = auth.uid(), deleted_by_name = private.inspection_actor_name(), delete_reason = btrim(p_reason)
   WHERE id = v.id RETURNING * INTO v;
  PERFORM set_config('tcs.trash_operation', 'off', true);
  PERFORM private.log_inspection_trash('vistoria_excluida', v, p_reason);
  RETURN jsonb_build_object('ok', true, 'inspection_id', v.id, 'deleted_at', v.deleted_at);
END $$;

CREATE OR REPLACE FUNCTION public.restore_inspection(p_inspection_id uuid, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v public.vistorias;
BEGIN
  PERFORM private.require_inspection_trash(p_reason);
  SELECT * INTO v FROM public.vistorias WHERE id = p_inspection_id FOR UPDATE;
  IF v.id IS NULL OR v.deleted_at IS NULL THEN RAISE EXCEPTION 'inspection_not_in_trash' USING ERRCODE = 'P0002'; END IF;
  PERFORM set_config('tcs.trash_operation', 'on', true);
  UPDATE public.vistorias SET deleted_at = NULL, deleted_by = NULL, deleted_by_name = NULL, delete_reason = NULL
   WHERE id = v.id RETURNING * INTO v;
  PERFORM set_config('tcs.trash_operation', 'off', true);
  PERFORM private.log_inspection_trash('vistoria_restaurada', v, p_reason);
  RETURN jsonb_build_object('ok', true, 'inspection_id', v.id);
END $$;

CREATE OR REPLACE FUNCTION public.purge_inspection(p_inspection_id uuid, p_reason text, p_protocol text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v public.vistorias;
BEGIN
  PERFORM private.require_inspection_trash(p_reason);
  SELECT * INTO v FROM public.vistorias WHERE id = p_inspection_id FOR UPDATE;
  IF v.id IS NULL OR v.deleted_at IS NULL THEN RAISE EXCEPTION 'inspection_not_in_trash' USING ERRCODE = 'P0002'; END IF;
  -- A segunda confirmação repete o protocolo mostrado na tela ('' quando não há).
  IF coalesce(btrim(p_protocol), '') IS DISTINCT FROM coalesce(v.protocolo, '') THEN
    RAISE EXCEPTION 'protocol_confirmation_mismatch' USING ERRCODE = '22023';
  END IF;
  IF private.inspection_has_issued_document(v.id) THEN
    RAISE EXCEPTION 'inspection_has_documents' USING ERRCODE = '23503';
  END IF;

  INSERT INTO private.inspection_tombstones(inspection_id, protocol, agent_uid, purged_by, reason)
  VALUES (v.id, v.protocolo, v."agenteUid"::text, auth.uid(), btrim(p_reason));
  PERFORM private.log_inspection_trash('vistoria_excluida_definitivamente', v, p_reason);
  PERFORM set_config('tcs.trash_operation', 'on', true);
  BEGIN
    DELETE FROM public.vistorias WHERE id = v.id;
  EXCEPTION WHEN foreign_key_violation THEN
    RAISE EXCEPTION 'inspection_has_linked_records' USING ERRCODE = '23503';
  END;
  PERFORM set_config('tcs.trash_operation', 'off', true);
  RETURN jsonb_build_object('ok', true, 'inspection_id', v.id);
END $$;

CREATE OR REPLACE FUNCTION public.list_trashed_inspections()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.can_manage_inspection_trash() THEN
    RAISE EXCEPTION 'inspection_trash_forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', v.id, 'protocol', v.protocolo, 'address', v.endereco, 'municipality', v.municipio,
      'agent_name', v."agenteNome", 'inspected_at', v."dataVistoria", 'deleted_at', v.deleted_at,
      'deleted_by_name', v.deleted_by_name, 'reason', v.delete_reason,
      'has_documents', private.inspection_has_issued_document(v.id)
    ) ORDER BY v.deleted_at DESC)
    FROM public.vistorias v
    WHERE v.deleted_at IS NOT NULL
  ), '[]'::jsonb);
END $$;

-- O aparelho do vistoriador guarda cópia local: pergunta quais das SUAS foram excluídas.
CREATE OR REPLACE FUNCTION public.deleted_inspection_ids(p_ids uuid[])
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT v.id FROM public.vistorias v
   WHERE v.id = ANY (p_ids[1:500]) AND v.deleted_at IS NOT NULL
     AND (v."agenteUid"::text = auth.uid()::text
       -- Quem emite documento de vistoria de outro agente também precisa saber.
       OR private.can_access_document_scope(v.organization_id, nullif(v."agenteUid"::text, '')::uuid))
  UNION
  SELECT t.inspection_id FROM private.inspection_tombstones t
   WHERE t.inspection_id = ANY (p_ids[1:500]) AND t.agent_uid = auth.uid()::text
$$;

REVOKE ALL ON FUNCTION public.trash_inspection(uuid, text), public.restore_inspection(uuid, text),
  public.purge_inspection(uuid, text, text), public.list_trashed_inspections(), public.deleted_inspection_ids(uuid[])
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trash_inspection(uuid, text), public.restore_inspection(uuid, text),
  public.purge_inspection(uuid, text, text), public.list_trashed_inspections(), public.deleted_inspection_ids(uuid[])
  TO authenticated;

-- 7.3 Retrato de como cada função ficou (só na primeira aplicação).
UPDATE private.inspection_trash_rollback
   SET applied = pg_get_functiondef(to_regprocedure(substr(object, 10)))
 WHERE object LIKE 'function:%' AND applied IS NULL;
