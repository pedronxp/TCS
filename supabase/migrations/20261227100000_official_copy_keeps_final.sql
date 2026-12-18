-- A versão preliminar não toma o lugar do laudo final (cópia oficial da vistoria).
--
-- Aparelhos com versão antiga do app enviam a preliminar por cima da final. Aqui:
-- 1. finalize_inspection_laudo_generation mantém a final e responde sem erro, para
--    a vistoria não ficar presa na fila do aparelho;
-- 2. quando o PDF de uma nova final chega antes do registro dela, o registro
--    aponta a cópia oficial para esse PDF.
-- O arquivo é reconhecido pelo tamanho em bytes, gravado no registro do documento.
-- O arquivo em si é protegido pela função inspection-upload-authorize, que dá outro
-- caminho ao envio quando já existe final: publique as duas, esta migração primeiro.
-- Nada é alterado nas vistorias existentes.
-- Reversão: scripts/rollback-official-copy-keeps-final.sql
BEGIN;

CREATE OR REPLACE FUNCTION private.inspection_has_final_laudo(p_inspection_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.generated_documents d
    WHERE d.vistoria_id = p_inspection_id AND d.document_type IN ('report', 'technical_report')
      AND d.training_mode IS NOT TRUE AND d.status <> 'superseded'
      AND (d.issuance_status = 'final' OR d.content_snapshot #>> '{payload,documentStatus}' = 'final'));
$$;

CREATE OR REPLACE FUNCTION private.is_final_laudo_file(p_inspection_id uuid, p_path text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.generated_documents d
    JOIN storage.objects o ON o.bucket_id = 'laudos' AND o.name = p_path
      AND o.metadata ->> 'size' = d.byte_size::text
    WHERE d.vistoria_id = p_inspection_id AND d.document_type IN ('report', 'technical_report')
      AND d.training_mode IS NOT TRUE AND d.status <> 'superseded'
      AND (d.issuance_status = 'final' OR d.content_snapshot #>> '{payload,documentStatus}' = 'final'));
$$;

CREATE OR REPLACE FUNCTION public.finalize_inspection_laudo_generation(p_inspection_id uuid, p_storage_path text, p_generated_at timestamptz DEFAULT now())
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  inspection public.vistorias;
  app_profile public.users;
  expected_path text;
  effective_generated_at timestamptz := coalesce(p_generated_at, now());
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE='42501'; END IF;
  SELECT * INTO inspection FROM vistorias_ativas.vistorias WHERE id=p_inspection_id FOR UPDATE;
  IF inspection.id IS NULL OR inspection.status IS DISTINCT FROM 'concluida' THEN RAISE EXCEPTION 'inspection_not_completed' USING ERRCODE='P0002'; END IF;
  SELECT * INTO app_profile FROM public.users WHERE uid=auth.uid();
  IF inspection."agenteUid"::text IS DISTINCT FROM auth.uid()::text
    AND NOT (app_profile."isApproved" IS TRUE AND (app_profile.role='master_admin' OR (app_profile.role='admin' AND nullif(app_profile.municipio,'') IS NOT DISTINCT FROM coalesce(nullif(inspection.municipio,''),nullif(inspection.municipio_agente,''))))) THEN
    RAISE EXCEPTION 'inspection_document_generation_not_allowed' USING ERRCODE='42501';
  END IF;
  expected_path := coalesce(nullif(CASE WHEN inspection.laudo_url LIKE 'laudos:%' THEN substring(inspection.laudo_url FROM 8) ELSE substring(inspection.laudo_url FROM '/object/(?:sign|authenticated|public)/laudos/([^?]+)') END,''),concat_ws('/',coalesce(nullif(inspection.municipio,''),nullif(inspection.municipio_agente,''),'geral'),inspection.id || '.pdf'));
  IF (p_storage_path IS DISTINCT FROM expected_path
      AND NOT coalesce(p_storage_path ~ ('^users/' || auth.uid() || '/[^/]+/' || inspection.id || '\.pdf$'), false))
    OR p_storage_path='' OR p_storage_path LIKE '/%' OR string_to_array(p_storage_path,'/') @> ARRAY['..'] THEN RAISE EXCEPTION 'invalid_storage_path' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='laudos' AND name=p_storage_path) THEN RAISE EXCEPTION 'document_file_missing' USING ERRCODE='P0002'; END IF;
  -- Com a final emitida, só o PDF de uma final vigente vira a cópia oficial.
  IF private.inspection_has_final_laudo(p_inspection_id) AND NOT private.is_final_laudo_file(p_inspection_id, p_storage_path) THEN
    RETURN jsonb_build_object('inspection_id',p_inspection_id,'path',substring(inspection.laudo_url FROM '^laudos:(.*)$'),'generated_at',inspection.laudo_gerado_em,'document_status','available','kept_final',true);
  END IF;
  UPDATE vistorias_ativas.vistorias SET laudo_url='laudos:'||p_storage_path,laudo_gerado_em=effective_generated_at,storage_location='supabase' WHERE id=p_inspection_id;
  RETURN jsonb_build_object('inspection_id',p_inspection_id,'path',p_storage_path,'generated_at',effective_generated_at,'document_status','available');
END;
$function$;

-- A nova final registrada depois do envio do PDF passa a ser a cópia oficial.
CREATE OR REPLACE FUNCTION private.point_official_copy_to_final()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_path text;
BEGIN
  SELECT o.name INTO v_path FROM storage.objects o
  WHERE o.bucket_id = 'laudos' AND o.name LIKE 'users/' || NEW.created_by || '/%'
    AND o.name ~ ('^users/[^/]+/[^/]+/' || NEW.vistoria_id || '\.pdf$')
    AND o.metadata ->> 'size' = NEW.byte_size::text
  ORDER BY o.updated_at DESC NULLS LAST LIMIT 1;
  IF v_path IS NOT NULL THEN
    UPDATE public.vistorias SET laudo_url = 'laudos:' || v_path, laudo_gerado_em = now(), storage_location = 'supabase'
    WHERE id = NEW.vistoria_id AND laudo_url IS DISTINCT FROM 'laudos:' || v_path;
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION private.inspection_has_final_laudo(uuid), private.is_final_laudo_file(uuid, text),
  private.point_official_copy_to_final() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS generated_documents_official_copy ON public.generated_documents;
CREATE TRIGGER generated_documents_official_copy
AFTER INSERT OR UPDATE OF issuance_status ON public.generated_documents
FOR EACH ROW WHEN (NEW.issuance_status = 'final' AND NEW.status <> 'superseded' AND NEW.training_mode IS NOT TRUE
  AND NEW.document_type IN ('report', 'technical_report'))
EXECUTE FUNCTION private.point_official_copy_to_final();

COMMIT;
