-- S1: fotoUrl, fotosUrls e laudo_url vinham do cliente sem validação e as Edge
-- Functions os leem com service_role (leitura entre organizações e SSRF).
--
-- Regra: gravação feita por usuário só aceita referência do storage da própria
-- vistoria ("fotos:…/<id>/…", "laudos:…/<id>.pdf"). URL antiga do nosso storage
-- é convertida; caminho local é descartado; valor que já estava gravado passa.
--
-- ANTES DE APLICAR, conferir no banco quantos registros fogem da regra (eles
-- continuam valendo, mas vale investigar):
--   SELECT id, ref FROM (
--     SELECT id::text AS id, unnest(array_prepend("fotoUrl", coalesce("fotosUrls", '{}'::text[])) || laudo_url) AS ref
--       FROM public.vistorias) x
--    WHERE ref IS NOT NULL AND ref !~ ('^(fotos|vistorias|laudos):([^/]+/)*' || id || '([/.]|$)');

CREATE OR REPLACE FUNCTION private.normalize_inspection_media_ref(p_ref text, p_inspection_id uuid, p_known text[])
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE v_ref text := nullif(btrim(p_ref), ''); v_parts text[];
BEGIN
  IF v_ref IS NULL OR v_ref = ANY(p_known) THEN RETURN v_ref; END IF;
  IF v_ref ~* '^(file|content|data|ph):' THEN RETURN NULL; END IF;
  v_parts := regexp_match(v_ref, '^https://[a-z0-9]+\.supabase\.co/storage/v1/object/(?:public|sign)/(fotos|vistorias|laudos)/([^?#]+)');
  IF v_parts IS NOT NULL THEN v_ref := v_parts[1] || ':' || v_parts[2]; END IF;
  IF v_ref !~ '^(fotos|vistorias|laudos):[^/][^[:cntrl:]]*$'
     OR position('..' IN v_ref) > 0
     OR v_ref !~ ('[:/]' || p_inspection_id::text || '([/.]|$)')
  THEN
    RAISE EXCEPTION 'invalid_media_reference' USING ERRCODE = '22023';
  END IF;
  RETURN v_ref;
END;
$$;
REVOKE ALL ON FUNCTION private.normalize_inspection_media_ref(text, uuid, text[]) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.guard_inspection_media_references()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_old public.vistorias%ROWTYPE; v_known text[];
BEGIN
  -- Funções do servidor (service_role) não têm auth.uid().
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    v_old := OLD;
  ELSE
    SELECT * INTO v_old FROM public.vistorias WHERE id = NEW.id;
  END IF;
  v_known := array_remove(array_prepend(v_old."fotoUrl", coalesce(v_old."fotosUrls", '{}'::text[])) || v_old.laudo_url, NULL);

  NEW."fotoUrl" := private.normalize_inspection_media_ref(NEW."fotoUrl", NEW.id, v_known);
  NEW.laudo_url := private.normalize_inspection_media_ref(NEW.laudo_url, NEW.id, v_known);
  IF NEW."fotosUrls" IS NOT NULL THEN
    NEW."fotosUrls" := ARRAY(
      SELECT private.normalize_inspection_media_ref(item, NEW.id, v_known)
      FROM unnest(NEW."fotosUrls") WITH ORDINALITY AS t(item, position)
      WHERE private.normalize_inspection_media_ref(item, NEW.id, v_known) IS NOT NULL
      ORDER BY position);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.guard_inspection_media_references() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_inspection_media_references ON public.vistorias;
CREATE TRIGGER guard_inspection_media_references
BEFORE INSERT OR UPDATE OF "fotoUrl", "fotosUrls", laudo_url ON public.vistorias
FOR EACH ROW EXECUTE FUNCTION private.guard_inspection_media_references();
