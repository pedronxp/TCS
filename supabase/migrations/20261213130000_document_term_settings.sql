-- ============================================================
-- Modelos de termos e documentos (docs/formularios/TERMOS-CONFIG.md).
-- Configuração global da plataforma: liga/desliga cada modelo e o CPF do
-- Termo de Interdição. Leitura para qualquer autenticado; alteração só por
-- owner/developer, com senha recém-confirmada e auditoria.
-- Depende de 20261212110000 (private.has_aal2, private.is_owner_or_developer).
--
-- Padrão seguro: o que existe hoje continua ligado; require_cpf nasce DESLIGADO
-- (regra do CONTEXT.md). Reaplicar não desfaz o que já foi configurado.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.document_term_settings (
  term_key text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT true,
  require_cpf boolean NOT NULL DEFAULT false,
  title text NOT NULL,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(settings) = 'object'),
  version integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT document_term_cpf_only_interdiction CHECK (NOT require_cpf OR term_key = 'interdiction_term')
);
ALTER TABLE public.document_term_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.document_term_settings FROM PUBLIC, anon, authenticated;

-- Cada gravação vira uma versão: o que era, o que ficou, quem, quando e por quê.
CREATE TABLE IF NOT EXISTS public.document_term_versions (
  term_key text NOT NULL REFERENCES public.document_term_settings(term_key) ON DELETE CASCADE,
  version integer NOT NULL,
  previous jsonb NOT NULL,
  current jsonb NOT NULL,
  reason text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  PRIMARY KEY (term_key, version)
);
ALTER TABLE public.document_term_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.document_term_versions FROM PUBLIC, anon, authenticated;

INSERT INTO public.document_term_settings (term_key, title) VALUES
  ('interdiction_term', 'Termo de Interdição'),
  ('inspection_report', 'Relatório de Vistoria'),
  ('technical_report', 'Laudo Técnico'),
  ('acknowledgement_receipt', 'Comprovante de Ciência do morador')
ON CONFLICT (term_key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.get_document_term_settings()
RETURNS TABLE (term_key text, enabled boolean, require_cpf boolean, title text, settings jsonb, updated_at timestamptz,
  version integer, updated_by_name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT t.term_key, t.enabled, t.require_cpf, t.title, t.settings, t.updated_at, t.version,
    CASE WHEN private.is_owner_or_developer(auth.uid()) THEN
      (SELECT s.display_name::text FROM public.internal_staff s WHERE s.user_id = t.updated_by LIMIT 1)
    END
  FROM public.document_term_settings t
  ORDER BY array_position(ARRAY['interdiction_term','inspection_report','technical_report','acknowledgement_receipt'], t.term_key), t.term_key;
END $$;
REVOKE ALL ON FUNCTION public.get_document_term_settings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_document_term_settings() TO authenticated;

CREATE OR REPLACE FUNCTION public.update_document_term_setting(
  p_term_key text, p_enabled boolean, p_require_cpf boolean, p_settings jsonb, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_before public.document_term_settings%ROWTYPE;
  v_after public.document_term_settings%ROWTYPE;
  v_allowed text[];
  v_key text;
  v_value jsonb;
  v_title text;
  v_settings jsonb;
  v_previous jsonb;
  v_current jsonb;
BEGIN
  IF v_actor IS NULL OR NOT private.is_owner_or_developer(v_actor) THEN
    RAISE EXCEPTION 'document_terms_not_allowed' USING ERRCODE = '42501';
  END IF;
  IF NOT private.has_aal2() THEN
    RAISE EXCEPTION 'aal2_required' USING ERRCODE = '42501';
  END IF;
  IF char_length(btrim(coalesce(p_reason, ''))) NOT BETWEEN 8 AND 500 THEN
    RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_before FROM public.document_term_settings t WHERE t.term_key = p_term_key FOR UPDATE;
  IF v_before.term_key IS NULL THEN
    RAISE EXCEPTION 'document_term_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF p_enabled IS NULL OR p_require_cpf IS NULL OR p_settings IS NULL
     OR jsonb_typeof(p_settings) <> 'object' OR (p_require_cpf AND p_term_key <> 'interdiction_term') THEN
    RAISE EXCEPTION 'invalid_document_term_setting' USING ERRCODE = '22023';
  END IF;

  -- O título vai na própria coluna; ausente, fica o atual.
  v_title := v_before.title;
  IF p_settings ? 'title' THEN
    v_title := btrim(coalesce(p_settings->>'title', ''));
    IF jsonb_typeof(p_settings->'title') <> 'string' OR char_length(v_title) NOT BETWEEN 3 AND 120 THEN
      RAISE EXCEPTION 'invalid_document_term_setting' USING ERRCODE = '22023';
    END IF;
  END IF;
  v_settings := p_settings - 'title';

  v_allowed := CASE p_term_key
    WHEN 'interdiction_term' THEN ARRAY['require_agent_signature','reason_text','legal_text']
    WHEN 'inspection_report' THEN ARRAY['require_agent_signature','legal_text','default_layout']
    WHEN 'technical_report' THEN ARRAY['legal_text','default_layout']
    WHEN 'acknowledgement_receipt' THEN ARRAY['declaration_text','require_signature','require_witness']
    ELSE ARRAY[]::text[]
  END;
  FOR v_key, v_value IN SELECT * FROM jsonb_each(v_settings) LOOP
    IF NOT v_key = ANY(v_allowed)
       OR (v_key LIKE 'require\_%' AND jsonb_typeof(v_value) <> 'boolean')
       OR (v_key LIKE '%\_text' AND (jsonb_typeof(v_value) <> 'string' OR char_length(v_value #>> '{}') > 4000))
       OR (v_key = 'default_layout' AND (v_value #>> '{}') NOT IN ('classico','ficha','oficio','resumo'))
    THEN
      RAISE EXCEPTION 'invalid_document_term_setting' USING ERRCODE = '22023';
    END IF;
  END LOOP;

  UPDATE public.document_term_settings t
     SET enabled = p_enabled, require_cpf = p_require_cpf, settings = v_settings, title = v_title,
         version = t.version + 1, updated_at = now(), updated_by = v_actor
   WHERE t.term_key = p_term_key
  RETURNING * INTO v_after;

  v_previous := jsonb_build_object('enabled', v_before.enabled, 'require_cpf', v_before.require_cpf,
    'title', v_before.title, 'settings', v_before.settings);
  v_current := jsonb_build_object('enabled', v_after.enabled, 'require_cpf', v_after.require_cpf,
    'title', v_after.title, 'settings', v_after.settings);
  INSERT INTO public.document_term_versions(term_key, version, previous, current, reason, changed_by)
  VALUES (p_term_key, v_after.version, v_previous, v_current, btrim(p_reason), v_actor);

  INSERT INTO public.internal_access_events(actor_id, actor_role, action, target_type, target_id, result, reason, metadata)
  VALUES (v_actor, coalesce(private.current_internal_role(v_actor), 'owner'), 'document_term.update', 'document_term',
    p_term_key, 'allowed', btrim(p_reason),
    jsonb_build_object('before', v_previous, 'after', v_current, 'version', v_after.version));

  RETURN v_current || jsonb_build_object('term_key', v_after.term_key, 'version', v_after.version, 'updated_at', v_after.updated_at);
END $$;
REVOKE ALL ON FUNCTION public.update_document_term_setting(text, boolean, boolean, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_document_term_setting(text, boolean, boolean, jsonb, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_document_term_history(p_term_key text)
RETURNS TABLE (version integer, previous jsonb, current jsonb, reason text, changed_at timestamptz, changed_by_name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_owner_or_developer(auth.uid()) THEN
    RAISE EXCEPTION 'document_terms_not_allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT v.version, v.previous, v.current, v.reason, v.changed_at,
    (SELECT s.display_name::text FROM public.internal_staff s WHERE s.user_id = v.changed_by LIMIT 1)
  FROM public.document_term_versions v
  WHERE v.term_key = p_term_key
  ORDER BY v.version DESC
  LIMIT 100;
END $$;
REVOKE ALL ON FUNCTION public.get_document_term_history(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_document_term_history(text) TO authenticated;

NOTIFY pgrst, 'reload schema';
