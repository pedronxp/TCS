-- ============================================================
-- Brasão e cabeçalho dos documentos por organização. APLICADA em produção em 2026-12-16.
--
-- A imagem fica na própria tabela (WebP pequeno, até 200 KB), e não em bucket:
-- o PDF precisa dela embutida e o app precisa guardá-la para usar sem internet,
-- então uma única resposta entrega texto, imagem e versão, com uma só checagem
-- de permissão, sem URL assinada que vence.
--
-- Reversão: scripts/rollback-organization-document-identity.sql
-- ============================================================

CREATE TABLE IF NOT EXISTS public.organization_document_identity (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  use_municipal_crest boolean NOT NULL DEFAULT false,
  crest_webp bytea CHECK (crest_webp IS NULL OR octet_length(crest_webp) <= 204800),
  title text CHECK (char_length(title) <= 120),
  motto text CHECK (char_length(motto) <= 160),
  agency_line text CHECK (char_length(agency_line) <= 200),
  version bigint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NOT NULL
);
ALTER TABLE public.organization_document_identity ENABLE ROW LEVEL SECURITY;
-- Gravação só pelas funções abaixo; leitura direta, só a da política do fim.
REVOKE ALL ON TABLE public.organization_document_identity FROM PUBLIC, anon, authenticated;

-- Dono/Master edita qualquer organização; master/admin da organização, só a dele.
CREATE OR REPLACE FUNCTION private.can_edit_document_identity(p_organization_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL AND p_organization_id IS NOT NULL AND (
    private.is_active_internal_owner()
    OR EXISTS (SELECT 1 FROM public.users u
                WHERE u.uid::text = auth.uid()::text AND u.role = 'master_admin' AND coalesce(u."isApproved", false))
    OR coalesce(private.organization_role(p_organization_id, auth.uid()), '') IN ('master', 'admin')
  )
$$;

CREATE OR REPLACE FUNCTION private.can_read_document_identity(p_organization_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.can_edit_document_identity(p_organization_id)
    OR (auth.uid() IS NOT NULL AND (
      private.is_active_internal_staff()
      OR private.organization_role(p_organization_id, auth.uid()) IS NOT NULL
    ))
$$;

-- Confere o conteúdo, não o nome nem o tipo declarado: contêiner WebP parado,
-- com o tamanho do cabeçalho batendo e dimensões entre 32 e 1024.
CREATE OR REPLACE FUNCTION private.is_valid_crest_webp(p bytea)
RETURNS boolean
LANGUAGE plpgsql IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_chunk text;
  v_width integer;
  v_height integer;
  v_bits bigint;
BEGIN
  IF p IS NULL OR octet_length(p) NOT BETWEEN 40 AND 204800 THEN RETURN false; END IF;
  IF substring(p FROM 1 FOR 4) <> '\x52494646'::bytea OR substring(p FROM 9 FOR 4) <> '\x57454250'::bytea THEN
    RETURN false;
  END IF;
  IF get_byte(p, 4) + get_byte(p, 5) * 256 + get_byte(p, 6) * 65536 + get_byte(p, 7)::bigint * 16777216
     NOT IN (octet_length(p) - 8, octet_length(p) - 9) THEN
    RETURN false;
  END IF;
  v_chunk := encode(substring(p FROM 13 FOR 4), 'hex');
  IF v_chunk = '56503858' THEN            -- VP8X
    IF (get_byte(p, 20) & 2) <> 0 THEN RETURN false; END IF; -- animado
    v_width := 1 + get_byte(p, 24) + get_byte(p, 25) * 256 + get_byte(p, 26) * 65536;
    v_height := 1 + get_byte(p, 27) + get_byte(p, 28) * 256 + get_byte(p, 29) * 65536;
  ELSIF v_chunk = '5650384c' THEN         -- VP8L
    IF get_byte(p, 20) <> 47 THEN RETURN false; END IF;
    v_bits := get_byte(p, 21) + get_byte(p, 22) * 256 + get_byte(p, 23) * 65536 + get_byte(p, 24)::bigint * 16777216;
    v_width := (v_bits & 16383) + 1;
    v_height := ((v_bits >> 14) & 16383) + 1;
  ELSIF v_chunk = '56503820' THEN         -- VP8
    IF substring(p FROM 24 FOR 3) <> '\x9d012a'::bytea THEN RETURN false; END IF;
    v_width := (get_byte(p, 26) + get_byte(p, 27) * 256) & 16383;
    v_height := (get_byte(p, 28) + get_byte(p, 29) * 256) & 16383;
  ELSE
    RETURN false;
  END IF;
  RETURN v_width BETWEEN 32 AND 1024 AND v_height BETWEEN 32 AND 1024;
END $$;

REVOKE ALL ON FUNCTION private.can_edit_document_identity(uuid), private.can_read_document_identity(uuid),
  private.is_valid_crest_webp(bytea) FROM PUBLIC, anon, authenticated;

-- Painel (Console e Portal). Sem id, usa a organização de quem chama.
CREATE OR REPLACE FUNCTION public.get_organization_document_identity(p_organization_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_org public.organizations;
  v public.organization_document_identity;
BEGIN
  SELECT * INTO v_org FROM public.organizations
   WHERE id = coalesce(p_organization_id, private.current_organization_id(auth.uid()));
  IF v_org.id IS NULL OR NOT private.can_read_document_identity(v_org.id) THEN
    RAISE EXCEPTION 'document_identity_forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v FROM public.organization_document_identity WHERE organization_id = v_org.id;
  RETURN jsonb_build_object(
    'organization_id', v_org.id,
    'organization_name', v_org.display_name,
    'municipality', v_org.municipality_name,
    'use_municipal_crest', coalesce(v.use_municipal_crest, false),
    'crest', replace(encode(v.crest_webp, 'base64'), E'\n', ''),
    'title', v.title, 'motto', v.motto, 'agency_line', v.agency_line,
    'version', coalesce(v.version, 0),
    'updated_at', v.updated_at,
    'can_edit', private.can_edit_document_identity(v_org.id)
  );
END $$;

-- p_crest_base64 nulo mantém a imagem atual; p_remove_crest apaga.
CREATE OR REPLACE FUNCTION public.save_organization_document_identity(
  p_organization_id uuid,
  p_use_municipal_crest boolean,
  p_crest_base64 text,
  p_remove_crest boolean,
  p_title text,
  p_motto text,
  p_agency_line text,
  p_reason text,
  p_expected_version bigint
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_old public.organization_document_identity;
  v_new public.organization_document_identity;
  v_crest bytea;
  v_changes jsonb := '{}'::jsonb;
BEGIN
  IF NOT private.can_edit_document_identity(p_organization_id) THEN
    RAISE EXCEPTION 'document_identity_forbidden' USING ERRCODE = '42501';
  END IF;
  IF NOT private.has_aal2() THEN
    RAISE EXCEPTION 'aal2_required' USING ERRCODE = '42501';
  END IF;
  IF char_length(btrim(coalesce(p_reason, ''))) NOT BETWEEN 8 AND 500 THEN
    RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
  END IF;
  IF char_length(btrim(coalesce(p_title, ''))) > 120 OR char_length(btrim(coalesce(p_motto, ''))) > 160
     OR char_length(btrim(coalesce(p_agency_line, ''))) > 200 THEN
    RAISE EXCEPTION 'document_identity_text_too_long' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('document-identity:' || p_organization_id::text, 0));
  IF NOT EXISTS (SELECT 1 FROM public.organizations WHERE id = p_organization_id) THEN
    RAISE EXCEPTION 'organization_not_found' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO v_old FROM public.organization_document_identity WHERE organization_id = p_organization_id;
  IF coalesce(v_old.version, 0) <> coalesce(p_expected_version, 0) THEN
    RAISE EXCEPTION 'document_identity_changed' USING ERRCODE = '40001';
  END IF;

  v_crest := CASE WHEN coalesce(p_remove_crest, false) THEN NULL ELSE v_old.crest_webp END;
  IF p_crest_base64 IS NOT NULL AND NOT coalesce(p_remove_crest, false) THEN
    IF char_length(p_crest_base64) > 280000 OR p_crest_base64 !~ '^[A-Za-z0-9+/]+={0,2}$' THEN
      RAISE EXCEPTION 'invalid_crest_image' USING ERRCODE = '22023';
    END IF;
    v_crest := decode(p_crest_base64, 'base64');
    IF NOT private.is_valid_crest_webp(v_crest) THEN
      RAISE EXCEPTION 'invalid_crest_image' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF coalesce(p_use_municipal_crest, false) AND v_crest IS NULL THEN
    RAISE EXCEPTION 'crest_image_required' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.organization_document_identity AS i
    (organization_id, use_municipal_crest, crest_webp, title, motto, agency_line, version, updated_at, updated_by)
  VALUES (p_organization_id, coalesce(p_use_municipal_crest, false), v_crest,
    nullif(btrim(p_title), ''), nullif(btrim(p_motto), ''), nullif(btrim(p_agency_line), ''), 1, now(), auth.uid())
  ON CONFLICT (organization_id) DO UPDATE SET
    use_municipal_crest = excluded.use_municipal_crest, crest_webp = excluded.crest_webp,
    title = excluded.title, motto = excluded.motto, agency_line = excluded.agency_line,
    version = i.version + 1, updated_at = now(), updated_by = auth.uid()
  RETURNING * INTO v_new;

  -- O que mudou, sem a imagem: só a impressão digital dela.
  IF coalesce(v_old.use_municipal_crest, false) <> v_new.use_municipal_crest THEN
    v_changes := v_changes || jsonb_build_object('usar_brasao_da_prefeitura',
      jsonb_build_array(coalesce(v_old.use_municipal_crest, false), v_new.use_municipal_crest));
  END IF;
  IF v_old.title IS DISTINCT FROM v_new.title THEN
    v_changes := v_changes || jsonb_build_object('titulo', jsonb_build_array(v_old.title, v_new.title));
  END IF;
  IF v_old.motto IS DISTINCT FROM v_new.motto THEN
    v_changes := v_changes || jsonb_build_object('frase', jsonb_build_array(v_old.motto, v_new.motto));
  END IF;
  IF v_old.agency_line IS DISTINCT FROM v_new.agency_line THEN
    v_changes := v_changes || jsonb_build_object('orgao', jsonb_build_array(v_old.agency_line, v_new.agency_line));
  END IF;
  IF v_old.crest_webp IS DISTINCT FROM v_new.crest_webp THEN
    v_changes := v_changes || jsonb_build_object('imagem_do_brasao', jsonb_build_array(
      md5(v_old.crest_webp), md5(v_new.crest_webp)));
  END IF;
  -- Autor e horário são preenchidos por private.audit_logs_guard.
  INSERT INTO public.audit_logs(acao, alvo_id, alvo_tipo, organization_id, detalhes)
  VALUES ('identidade_documentos_alterada', p_organization_id::text, 'organization', p_organization_id,
    jsonb_build_object('motivo', btrim(p_reason), 'versao', v_new.version, 'mudancas', v_changes));

  RETURN jsonb_build_object('ok', true, 'version', v_new.version);
END $$;

-- App: identidade da organização DA VISTORIA. SECURITY INVOKER de propósito: quem
-- não pode ler a vistoria (pela RLS) não recebe nada. Os papéis da API não têm USAGE
-- no schema private, então esta função só usa public: a leitura da tabela é liberada
-- por política, restrita às organizações de vistorias que a própria pessoa lê.
DROP POLICY IF EXISTS document_identity_of_readable_inspection ON public.organization_document_identity;
CREATE POLICY document_identity_of_readable_inspection ON public.organization_document_identity
FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.vistorias v WHERE v.organization_id = organization_document_identity.organization_id));
-- Sem updated_by/updated_at: quem alterou não interessa ao aplicativo.
GRANT SELECT (organization_id, use_municipal_crest, crest_webp, title, motto, agency_line, version)
  ON public.organization_document_identity TO authenticated;

CREATE OR REPLACE FUNCTION public.get_inspection_document_identity(p_inspection_id uuid, p_known_version text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_org uuid;
  v record;
  v_version text;
BEGIN
  SELECT i.organization_id INTO v_org FROM public.vistorias i WHERE i.id = p_inspection_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('found', false); END IF;
  -- Sem organização: padrão do sistema. Nada é deduzido pelo nome do município.
  IF v_org IS NULL THEN RETURN jsonb_build_object('found', true, 'version', 'sistema', 'identity', NULL); END IF;
  SELECT d.version, d.use_municipal_crest, d.crest_webp, d.title, d.motto, d.agency_line INTO v
    FROM public.organization_document_identity d WHERE d.organization_id = v_org;
  v_version := v_org::text || ':' || coalesce(v.version, 0);
  IF p_known_version = v_version THEN
    RETURN jsonb_build_object('found', true, 'version', v_version, 'unchanged', true);
  END IF;
  RETURN jsonb_build_object('found', true, 'version', v_version, 'identity', jsonb_build_object(
    'crest', CASE WHEN v.use_municipal_crest THEN replace(encode(v.crest_webp, 'base64'), E'\n', '') END,
    'title', v.title, 'motto', v.motto, 'agency_line', v.agency_line));
END $$;

REVOKE ALL ON FUNCTION public.get_organization_document_identity(uuid),
  public.save_organization_document_identity(uuid, boolean, text, boolean, text, text, text, text, bigint),
  public.get_inspection_document_identity(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_organization_document_identity(uuid),
  public.save_organization_document_identity(uuid, boolean, text, boolean, text, text, text, text, bigint),
  public.get_inspection_document_identity(uuid, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
