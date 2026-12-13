-- ============================================================
-- Protocolo padronizado: TCS-<CÓDIGO>-<ANO>-<SEQUÊNCIA>.
--   - código fixo de 3 a 5 letras por organização (contas individuais: IND);
--   - 6 dígitos, por código e ano, continuando do maior número já emitido;
--   - nenhum protocolo emitido é renumerado, e mover a vistoria não muda o dela.
--
-- A alocação (private.sync_finalized_inspection_before_media) não é reescrita:
-- o piso entra como gatilho nos dois contadores que ela usa. Isso também corrige
-- o contador individual, que é por usuário e repetia TCS-IND-AAAA-000001.
--
-- CONFERIR NO BANCO REAL ANTES DE APLICAR:
--   SELECT o.municipality_name, s.code, s.active FROM public.protocol_series s
--     JOIN public.organizations o ON o.id = s.organization_id ORDER BY 1, 3 DESC;
--   SELECT pg_get_functiondef('public.rotate_internal_protocol_series(uuid,text,text,uuid)'::regprocedure);
-- ============================================================

CREATE OR REPLACE FUNCTION private.protocol_code_max_seq(p_code text, p_year integer)
RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  WITH issued(protocol) AS (
    SELECT protocolo FROM public.vistorias WHERE protocolo IS NOT NULL
    UNION ALL SELECT protocol FROM public.protocol_allocation_events
    UNION ALL SELECT protocol FROM public.individual_protocol_allocation_events
  ), prefixed AS (
    SELECT substr(protocol, char_length('TCS-' || p_code || '-' || p_year || '-') + 1) AS tail
    FROM issued
    WHERE starts_with(protocol, 'TCS-' || p_code || '-' || p_year || '-')
  )
  SELECT coalesce(max(tail::bigint), 0) FROM prefixed WHERE tail ~ '^[0-9]{1,12}$'
$$;
REVOKE ALL ON FUNCTION private.protocol_code_max_seq(text, integer) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.floor_protocol_counter()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_code text; v_floor bigint;
BEGIN
  IF TG_TABLE_NAME = 'individual_protocol_counters' THEN
    v_code := 'IND';
  ELSE
    SELECT code INTO v_code FROM public.protocol_series WHERE id = NEW.protocol_series_id;
  END IF;
  -- Serializa a emissão do mesmo código/ano (IND tem um contador por usuário).
  PERFORM pg_advisory_xact_lock(hashtextextended('protocol:' || v_code || ':' || NEW.protocol_year, 0));
  v_floor := private.protocol_code_max_seq(v_code, NEW.protocol_year);
  IF NEW.last_seq <= v_floor THEN
    NEW.last_seq := v_floor + 1;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.floor_protocol_counter() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS protocol_counter_floor ON public.protocol_counters;
CREATE TRIGGER protocol_counter_floor BEFORE INSERT OR UPDATE OF last_seq ON public.protocol_counters
FOR EACH ROW EXECUTE FUNCTION private.floor_protocol_counter();
DROP TRIGGER IF EXISTS protocol_counter_floor ON public.individual_protocol_counters;
CREATE TRIGGER protocol_counter_floor BEFORE INSERT OR UPDATE OF last_seq ON public.individual_protocol_counters
FOR EACH ROW EXECUTE FUNCTION private.floor_protocol_counter();

-- Sugestão de código a partir do nome (o owner pode trocar no console).
CREATE OR REPLACE FUNCTION private.suggest_protocol_code(p_name text)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_letters text := regexp_replace(upper(translate(lower(coalesce(p_name, '')),
    'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')), '[^A-Z]', '', 'g');
  v_candidates text[] := '{}';
  v_code text;
  i integer;
BEGIN
  IF char_length(v_letters) < 3 THEN v_letters := v_letters || 'ORG'; END IF;
  v_candidates := ARRAY[left(v_letters, 3), left(v_letters, 4), left(v_letters, 5)];
  FOR i IN 4..char_length(v_letters) LOOP
    v_candidates := v_candidates || (left(v_letters, 2) || substr(v_letters, i, 1));
  END LOOP;
  FOR i IN 0..675 LOOP
    v_candidates := v_candidates || (left(v_letters, 3) || chr(65 + i / 26) || chr(65 + i % 26));
  END LOOP;
  FOREACH v_code IN ARRAY v_candidates LOOP
    IF v_code ~ '^[A-Z]{3,5}$' AND v_code <> 'IND'
       AND NOT EXISTS (SELECT 1 FROM public.protocol_series WHERE code = v_code) THEN
      RETURN v_code;
    END IF;
  END LOOP;
  RAISE EXCEPTION 'protocol_code_exhausted' USING ERRCODE = 'P0001';
END $$;
REVOKE ALL ON FUNCTION private.suggest_protocol_code(text) FROM PUBLIC, anon, authenticated;

-- Organização nova nunca mais nasce com o id técnico no lugar do código.
CREATE OR REPLACE FUNCTION private.create_default_protocol_series()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.protocol_series(organization_id, code)
  VALUES (NEW.id, private.suggest_protocol_code(coalesce(nullif(btrim(NEW.municipality_name), ''), NEW.display_name)))
  ON CONFLICT (organization_id) WHERE active DO NOTHING;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.create_default_protocol_series() FROM PUBLIC, anon, authenticated;

-- Séries antigas fora do padrão viram históricas; Cataguases fica com CAT.
DO $$
DECLARE v_org record; v_code text;
BEGIN
  FOR v_org IN
    SELECT o.id, coalesce(nullif(btrim(o.municipality_name), ''), o.display_name) AS name
    FROM public.organizations o
    WHERE NOT EXISTS (
      SELECT 1 FROM public.protocol_series s
      WHERE s.organization_id = o.id AND s.active AND s.code ~ '^[A-Z]{3,5}$' AND s.code <> 'IND')
    ORDER BY o.created_at, o.id
  LOOP
    v_code := NULL;
    IF lower(btrim(v_org.name)) = 'cataguases'
       AND NOT EXISTS (SELECT 1 FROM public.protocol_series WHERE code = 'CAT' AND organization_id <> v_org.id) THEN
      v_code := 'CAT';
    END IF;
    v_code := coalesce(v_code, private.suggest_protocol_code(v_org.name));
    UPDATE public.protocol_series SET active = false, updated_at = now() WHERE organization_id = v_org.id AND active;
    INSERT INTO public.protocol_series(organization_id, code, active) VALUES (v_org.id, v_code, true)
    ON CONFLICT (code) DO UPDATE SET active = true, updated_at = now();
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION private.guard_protocol_series_code()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.code !~ '^[A-Z]{3,5}$' OR NEW.code = 'IND' THEN
    RAISE EXCEPTION 'invalid_protocol_series_code' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_protocol_series_code() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS protocol_series_code_format ON public.protocol_series;
CREATE TRIGGER protocol_series_code_format BEFORE INSERT OR UPDATE OF code ON public.protocol_series
FOR EACH ROW EXECUTE FUNCTION private.guard_protocol_series_code();

-- Troca de código: só owner, com senha confirmada. Voltar a um código antigo da
-- própria organização reativa a série, e a numeração continua.
CREATE OR REPLACE FUNCTION public.rotate_internal_protocol_series(
  p_organization_id uuid, p_code text, p_reason text, p_operation_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_active public.protocol_series%ROWTYPE;
  v_target public.protocol_series%ROWTYPE;
  v_hash text;
  v_result jsonb;
BEGIN
  IF actor IS NULL OR private.current_internal_role(actor) IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'protocol_series_rotation_not_allowed' USING ERRCODE = '42501';
  END IF;
  IF NOT private.has_aal2() THEN RAISE EXCEPTION 'aal2_required' USING ERRCODE = '42501'; END IF;
  IF v_code !~ '^[A-Z]{3,5}$' OR v_code = 'IND' THEN
    RAISE EXCEPTION 'invalid_protocol_series_code' USING ERRCODE = '22023';
  END IF;
  IF char_length(btrim(coalesce(p_reason, ''))) NOT BETWEEN 8 AND 500 THEN
    RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.organizations WHERE id = p_organization_id) THEN
    RAISE EXCEPTION 'organization_not_found' USING ERRCODE = 'P0002';
  END IF;

  v_hash := md5(concat_ws('|', p_organization_id, v_code, btrim(p_reason)));
  SELECT result INTO v_result FROM public.internal_operations
   WHERE actor_id = actor AND operation_id = p_operation_id AND request_hash = v_hash;
  IF v_result IS NOT NULL THEN RETURN v_result; END IF;

  SELECT * INTO v_target FROM public.protocol_series WHERE code = v_code;
  IF v_target.id IS NOT NULL AND v_target.organization_id <> p_organization_id THEN
    RAISE EXCEPTION 'protocol_code_in_use' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.internal_operations(operation_id, actor_id, action, request_hash)
  VALUES (p_operation_id, actor, 'protocol_series.rotate', v_hash);
  SELECT * INTO v_active FROM public.protocol_series WHERE organization_id = p_organization_id AND active FOR UPDATE;

  IF v_active.code IS DISTINCT FROM v_code THEN
    UPDATE public.protocol_series SET active = false, updated_at = now() WHERE id = v_active.id;
    IF v_target.id IS NULL THEN
      INSERT INTO public.protocol_series(organization_id, code, active) VALUES (p_organization_id, v_code, true)
      RETURNING * INTO v_target;
    ELSE
      UPDATE public.protocol_series SET active = true, updated_at = now() WHERE id = v_target.id
      RETURNING * INTO v_target;
    END IF;
  END IF;

  v_result := jsonb_build_object('ok', true, 'previous_series', v_active.code, 'series', to_jsonb(v_target));
  UPDATE public.internal_operations SET status = 'succeeded', result = v_result, completed_at = now()
   WHERE actor_id = actor AND operation_id = p_operation_id;
  INSERT INTO public.internal_access_events(actor_id, actor_role, action, target_type, target_id, result, reason, metadata)
  VALUES (actor, 'owner', 'protocol_series.rotate', 'organization', p_organization_id::text, 'allowed',
    left(btrim(p_reason), 500), jsonb_build_object('previous_code', v_active.code, 'new_code', v_code));
  RETURN v_result;
END $$;
REVOKE ALL ON FUNCTION public.rotate_internal_protocol_series(uuid, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rotate_internal_protocol_series(uuid, text, text, uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
