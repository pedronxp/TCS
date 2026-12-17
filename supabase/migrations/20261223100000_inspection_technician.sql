-- Técnico que sai nos documentos da vistoria. Antes, o nome trocado no aplicativo
-- ficava só no rascunho da tela: o outro PDF do app e o do site saíam com o nome
-- de quem registrou. Cada troca é uma linha nova; vale a última. Quem registrou
-- ("agenteNome"/"agenteUid") não muda, nem os documentos já emitidos.
CREATE TABLE IF NOT EXISTS public.inspection_technicians (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  inspection_id uuid NOT NULL REFERENCES public.vistorias(id) ON DELETE CASCADE,
  -- Nulo: os documentos voltam a sair com o nome de quem registrou.
  name text CHECK (name IS NULL OR char_length(name) BETWEEN 3 AND 120),
  role text CHECK (role IS NULL OR char_length(role) BETWEEN 1 AND 120),
  changed_by uuid NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS inspection_technicians_latest_idx ON public.inspection_technicians(inspection_id, id DESC);
ALTER TABLE public.inspection_technicians ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.inspection_technicians FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.inspection_technicians TO service_role;

CREATE OR REPLACE FUNCTION private.inspection_technician(p_inspection_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN t.name IS NULL AND t.role IS NULL THEN NULL ELSE jsonb_build_object('name', t.name, 'role', t.role, 'changed_at', t.changed_at,
    'changed_by_name', (SELECT u.name FROM public.users u WHERE u.uid = t.changed_by)) END
  FROM public.inspection_technicians t WHERE t.inspection_id = p_inspection_id ORDER BY t.id DESC LIMIT 1;
$$;
REVOKE ALL ON FUNCTION private.inspection_technician(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_inspection_technician(p_inspection_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_org uuid; v_author text;
BEGIN
  SELECT organization_id, "agenteUid"::text INTO v_org, v_author FROM vistorias_ativas.vistorias WHERE id = p_inspection_id;
  IF auth.uid() IS NULL OR NOT FOUND OR private.can_access_document_scope(v_org, nullif(v_author, '')::uuid) IS NOT TRUE THEN
    RAISE EXCEPTION 'inspection_scope_denied' USING ERRCODE = '42501';
  END IF;
  RETURN private.inspection_technician(p_inspection_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_inspection_technician(p_inspection_id uuid, p_name text, p_role text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_org uuid; v_author text; v_registered text; v_archived timestamptz;
  v_name text := nullif(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), '');
  v_role text := nullif(regexp_replace(trim(coalesce(p_role, '')), '\s+', ' ', 'g'), '');
  v_current record;
BEGIN
  IF v_actor IS NULL OR private.is_local_test_account() THEN
    RAISE EXCEPTION 'inspection_scope_denied' USING ERRCODE = '42501';
  END IF;
  -- A linha travada ordena trocas simultâneas.
  SELECT organization_id, "agenteUid"::text, "agenteNome", owner_archived_at INTO v_org, v_author, v_registered, v_archived
  FROM public.vistorias WHERE id = p_inspection_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'inspection_not_found' USING ERRCODE = 'P0002'; END IF;
  -- Quem registrou, a gestão da própria organização e o dono do sistema.
  IF (v_author = v_actor::text
      OR coalesce(private.is_owner_admin(v_actor), false)
      OR coalesce(private.is_active_internal_owner(), false)
      OR coalesce(v_org IS NOT NULL AND v_org = private.current_organization_id(v_actor)
        AND private.organization_role(v_org, v_actor) IN ('master', 'admin', 'supervisor'), false)) IS NOT TRUE THEN
    RAISE EXCEPTION 'inspection_scope_denied' USING ERRCODE = '42501';
  END IF;
  IF v_archived IS NOT NULL THEN RAISE EXCEPTION 'inspection_archived_read_only' USING ERRCODE = '42501'; END IF;
  IF char_length(coalesce(v_name, 'nome')) NOT BETWEEN 3 AND 120 OR char_length(coalesce(v_role, '')) > 120 THEN
    RAISE EXCEPTION 'invalid_technician' USING ERRCODE = '22023';
  END IF;
  -- O nome de quem registrou não é uma troca.
  IF lower(v_name) = lower(trim(v_registered)) THEN v_name := NULL; END IF;

  SELECT t.name, t.role INTO v_current FROM public.inspection_technicians t WHERE t.inspection_id = p_inspection_id ORDER BY t.id DESC LIMIT 1;
  IF v_current.name IS DISTINCT FROM v_name OR v_current.role IS DISTINCT FROM v_role THEN
    INSERT INTO public.inspection_technicians(inspection_id, name, role, changed_by) VALUES (p_inspection_id, v_name, v_role, v_actor);
  END IF;
  RETURN private.inspection_technician(p_inspection_id);
END;
$$;

REVOKE ALL ON FUNCTION public.get_inspection_technician(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_inspection_technician(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_inspection_technician(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_inspection_technician(uuid, text, text) TO authenticated;

-- O Console e o Portal recebem o técnico junto da vistoria.
CREATE OR REPLACE FUNCTION public.get_internal_protocol_inspection(p_inspection_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE result jsonb;
BEGIN
  result := private.get_internal_protocol_inspection_before_media(p_inspection_id);
  RETURN result || jsonb_build_object(
    'media_status', public.get_inspection_media_status(p_inspection_id),
    'agent_uid', (SELECT "agenteUid"::text FROM vistorias_ativas.vistorias WHERE id = p_inspection_id),
    'technician', private.inspection_technician(p_inspection_id));
END;
$$;

DO $portal$
DECLARE
  v_definition text := pg_get_functiondef('public.portal_get_inspection(uuid)'::regprocedure);
  v_anchor constant text := '''agent_name'', v_inspection."agenteNome",';
BEGIN
  IF position('''technician_name''' IN v_definition) = 0 THEN
    IF position(v_anchor IN v_definition) = 0 THEN RAISE EXCEPTION 'portal_get_inspection_changed'; END IF;
    EXECUTE replace(v_definition, v_anchor, v_anchor || E'\n    ''technician_name'', private.inspection_technician(v_inspection.id)->>''name'',');
  END IF;
END
$portal$;

NOTIFY pgrst, 'reload schema';
