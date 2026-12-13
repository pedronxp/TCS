-- Aba "Vínculos" do console: contas sem organização, vistorias órfãs e garantia
-- de organization_id para quem é membro ativo. NÃO APLICADA.
--
-- Depende de 20261212110000_password_step_up_replaces_mfa.sql
-- (private.is_owner_or_developer e private.has_aal2 = senha confirmada há < 5 min).
-- Leitura: owner e developer. Ações: quem tem customer.write (hoje só o owner) —
-- nenhuma permissão é ampliada aqui.
-- Antes de aplicar, conferir no banco a definição da única função ajustada:
--   SELECT pg_get_functiondef('private.portal_agent_allowed(uuid,text,uuid)'::regprocedure);
--
-- O vínculo de vistoria é sempre explícito: nada aqui atribui organização a
-- vistoria antiga só porque a cidade coincide.

CREATE TABLE IF NOT EXISTS private.account_flags (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('blocked', 'archived', 'test')),
  flagged_at timestamptz NOT NULL DEFAULT now(),
  flagged_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reason text NOT NULL
);
-- O que a marcação de teste tirou do ar, para poder desfazer.
CREATE TABLE IF NOT EXISTS private.test_inspections (
  inspection_id uuid PRIMARY KEY,
  user_id uuid NOT NULL,
  previous_organization_id uuid,
  marked_at timestamptz NOT NULL DEFAULT now(),
  marked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
REVOKE ALL ON TABLE private.account_flags, private.test_inspections FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.city_key(p_city text)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
  SELECT nullif(translate(lower(btrim(coalesce(p_city, ''))), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc'), '')
$$;

-- Leitura: owner/developer. Escrita: permissão customer.write com senha recém-confirmada.
CREATE OR REPLACE FUNCTION private.require_account_link_operator(p_sensitive boolean)
RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT private.is_owner_or_developer(v_actor) THEN
    RAISE EXCEPTION 'account_links_not_allowed' USING ERRCODE = '42501';
  END IF;
  IF p_sensitive AND NOT private.has_internal_permission('customer.write', v_actor) THEN
    RAISE EXCEPTION 'account_links_write_not_allowed' USING ERRCODE = '42501';
  END IF;
  IF p_sensitive AND NOT private.has_aal2() THEN
    RAISE EXCEPTION 'aal2_required' USING ERRCODE = '42501';
  END IF;
  RETURN v_actor;
END;
$$;

CREATE OR REPLACE FUNCTION public.internal_account_links_overview()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_accounts jsonb; v_orphans jsonb;
BEGIN
  PERFORM private.require_account_link_operator(false);

  WITH inspections AS (
    SELECT v."agenteUid"::text AS uid,
      coalesce(nullif(btrim(v.municipio), ''), 'Sem cidade') AS city,
      count(*) AS total,
      count(*) FILTER (WHERE v.organization_id IS NULL) AS orphan,
      max(coalesce(v."dataVistoria", v."criadoEm")) AS last_at
    FROM public.vistorias v
    WHERE v."agenteUid" IS NOT NULL AND v.owner_archived_at IS NULL
    GROUP BY 1, 2
  ), per_user AS (
    SELECT uid, sum(total) AS total, sum(orphan) AS orphan, max(last_at) AS last_at,
      jsonb_agg(jsonb_build_object('city', city, 'total', total, 'orphan', orphan) ORDER BY total DESC, city) AS cities
    FROM inspections GROUP BY uid
  ), base AS (
    SELECT a.id AS user_id, a.email::text AS email, a.created_at, a.last_sign_in_at,
      u.uid IS NOT NULL AS has_profile,
      private.city_key(regexp_replace(regexp_replace(coalesce(nullif(btrim(u.name), ''), u.username, ''),
        '\([^)]*\)', ' ', 'g'), '\s+', ' ', 'g')) AS name_key,
      nullif(regexp_replace(coalesce(u.phone, ''), '\D', '', 'g'), '') AS phone_key,
      coalesce(nullif(btrim(u.name), ''), nullif(btrim(u.username), ''), 'Conta sem nome') AS name,
      u.role, coalesce(u."isApproved", false) AS approved, nullif(btrim(u.municipio), '') AS municipality,
      staff.role AS staff_role,
      membership.organization_id, membership.organization_name, membership.role AS member_role,
      sub.id AS subscription_id, sub.status AS subscription_status, sub.ends_at, sub.plan_name,
      flag.kind AS flag,
      (SELECT count(*) FROM private.test_inspections t WHERE t.user_id = a.id) AS test_inspection_count,
      coalesce(p.total, 0) AS inspection_count, coalesce(p.orphan, 0) AS orphan_count,
      p.last_at AS last_inspection_at, coalesce(p.cities, '[]'::jsonb) AS cities
    FROM auth.users a
    LEFT JOIN public.users u ON u.uid = a.id
    LEFT JOIN public.internal_staff staff ON staff.user_id = a.id AND staff.status = 'active'
    LEFT JOIN LATERAL (
      SELECT m.organization_id, o.display_name AS organization_name, m.role
      FROM public.organization_members m
      JOIN public.organizations o ON o.id = m.organization_id
      WHERE m.user_id = a.id AND m.status = 'active' AND o.status <> 'archived'
      ORDER BY m.updated_at DESC LIMIT 1
    ) membership ON true
    LEFT JOIN LATERAL (
      SELECT s.id, s.status, pl.name AS plan_name,
        CASE s.status
          WHEN 'trial' THEN coalesce(s.trial_ends_at, s.current_period_end)
          WHEN 'grace' THEN s.grace_ends_at
          ELSE s.current_period_end
        END AS ends_at
      FROM public.subscriptions s
      LEFT JOIN public.plans pl ON pl.id = s.plan_id
      WHERE s.user_id = a.id
      ORDER BY (s.status IN ('trial', 'active', 'grace')) DESC, s.created_at DESC LIMIT 1
    ) sub ON true
    LEFT JOIN private.account_flags flag ON flag.user_id = a.id
    LEFT JOIN per_user p ON p.uid = a.id::text
  )
  SELECT coalesce(jsonb_agg(
      (to_jsonb(base) - 'name_key' - 'phone_key') || jsonb_build_object(
      'duplicate_ids', coalesce((
        SELECT jsonb_agg(other.user_id) FROM base AS other
        WHERE other.user_id <> base.user_id AND (other.name_key = base.name_key
          OR (length(base.phone_key) >= 8 AND other.phone_key = base.phone_key))
      ), '[]'::jsonb),
      'situation', CASE
        WHEN base.staff_role IS NOT NULL THEN 'internal'
        WHEN base.flag IS NOT NULL THEN base.flag
        WHEN base.organization_id IS NOT NULL THEN 'member'
        WHEN base.has_profile AND NOT base.approved THEN 'unapproved'
        WHEN base.subscription_status IN ('trial', 'active', 'grace')
          AND coalesce(base.ends_at, 'infinity'::timestamptz) > now() THEN 'individual_active'
        WHEN base.subscription_id IS NOT NULL THEN 'individual_expired'
        ELSE 'unlinked'
      END)
      ORDER BY base.inspection_count DESC, base.name
    ), '[]'::jsonb)
  INTO v_accounts FROM base;

  -- Vistorias sem organização cujo autor é hoje membro ativo de UMA organização.
  WITH members AS (
    SELECT m.user_id, (array_agg(m.organization_id))[1] AS organization_id
    FROM public.organization_members m
    JOIN public.organizations o ON o.id = m.organization_id AND o.status <> 'archived'
    WHERE m.status = 'active'
      AND NOT EXISTS (SELECT 1 FROM public.internal_staff s WHERE s.user_id = m.user_id AND s.status = 'active')
    GROUP BY m.user_id HAVING count(*) = 1
  ), orphans AS (
    SELECT members.user_id, coalesce(nullif(btrim(u.name), ''), nullif(btrim(u.username), ''), 'Conta sem nome') AS name,
      o.id AS organization_id, o.display_name, o.municipality_name,
      count(*) AS total,
      count(*) FILTER (WHERE private.city_key(v.municipio) = private.city_key(o.municipality_name)) AS same_city
    FROM members
    JOIN public.vistorias v ON v."agenteUid"::text = members.user_id::text AND v.organization_id IS NULL AND v.owner_archived_at IS NULL
    JOIN public.organizations o ON o.id = members.organization_id
    LEFT JOIN public.users u ON u.uid = members.user_id
    GROUP BY members.user_id, u.name, u.username, o.id, o.display_name, o.municipality_name
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'user_id', user_id, 'name', name,
      'organization_id', organization_id, 'organization_name', display_name, 'municipality', municipality_name,
      'total', total, 'same_city', same_city
    ) ORDER BY total DESC, name), '[]'::jsonb)
  INTO v_orphans FROM orphans;

  RETURN jsonb_build_object('accounts', v_accounts, 'member_orphans', v_orphans, 'generated_at', now(),
    'organizations', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', o.id, 'name', o.display_name, 'municipality', o.municipality_name)
        ORDER BY o.display_name)
      FROM public.organizations o WHERE o.status <> 'archived'
    ), '[]'::jsonb));
END;
$$;

CREATE OR REPLACE FUNCTION public.internal_preview_account_link(p_user_id uuid, p_organization_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_city text; v_result jsonb;
BEGIN
  PERFORM private.require_account_link_operator(false);
  SELECT municipality_name INTO v_city FROM public.organizations WHERE id = p_organization_id AND status <> 'archived';
  IF NOT FOUND THEN RAISE EXCEPTION 'organization_not_found' USING ERRCODE = 'P0002'; END IF;

  SELECT jsonb_build_object(
      'total', count(*),
      'same_city', count(*) FILTER (WHERE private.city_key(v.municipio) = private.city_key(v_city)),
      'first_at', min(coalesce(v."dataVistoria", v."criadoEm")),
      'last_at', max(coalesce(v."dataVistoria", v."criadoEm")),
      'organization_city', v_city
    ) INTO v_result
  FROM public.vistorias v
  WHERE v.organization_id IS NULL AND v.owner_archived_at IS NULL AND v."agenteUid"::text = p_user_id::text;
  RETURN v_result;
END;
$$;

-- Move vistorias órfãs para a organização. Uso interno das RPCs abaixo.
CREATE OR REPLACE FUNCTION private.move_orphan_inspections(
  p_user_ids uuid[], p_organization_id uuid, p_scope text
)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_city text; v_ids uuid[];
BEGIN
  SELECT municipality_name INTO v_city FROM public.organizations WHERE id = p_organization_id;
  WITH moved AS (
    UPDATE public.vistorias v SET organization_id = p_organization_id
    WHERE v.organization_id IS NULL AND v.owner_archived_at IS NULL
      AND v."agenteUid"::text = ANY (SELECT u::text FROM unnest(p_user_ids) AS u)
      AND (p_scope = 'all' OR private.city_key(v.municipio) = private.city_key(v_city))
    RETURNING v.id
  )
  SELECT coalesce(array_agg(id), '{}') INTO v_ids FROM moved;

  IF to_regclass('public.revisoes_qe') IS NOT NULL THEN
    UPDATE public.revisoes_qe SET organization_id = p_organization_id
    WHERE organization_id IS NULL AND vistoria_id = ANY (v_ids);
  END IF;
  RETURN cardinality(v_ids);
END;
$$;

CREATE OR REPLACE FUNCTION public.internal_link_account(
  p_user_id uuid,
  p_organization_id uuid,
  p_role text,
  p_inspections text,
  p_reason text,
  p_operation_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := private.require_account_link_operator(true);
  v_hash text;
  v_result jsonb;
  v_moved integer := 0;
  v_city text;
BEGIN
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'operation_id_required' USING ERRCODE = '22023'; END IF;
  IF char_length(btrim(coalesce(p_reason, ''))) < 8 THEN RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023'; END IF;
  IF p_inspections IS NULL OR p_inspections NOT IN ('all', 'city', 'none') THEN
    RAISE EXCEPTION 'invalid_inspection_scope' USING ERRCODE = '22023';
  END IF;

  v_hash := md5(concat_ws('|', p_user_id, p_organization_id, p_role, p_inspections, btrim(p_reason)));
  SELECT result INTO v_result FROM public.internal_operations
  WHERE actor_id = v_actor AND operation_id = p_operation_id AND request_hash = v_hash AND result IS NOT NULL;
  IF v_result IS NOT NULL THEN RETURN v_result; END IF;

  IF EXISTS (SELECT 1 FROM public.internal_staff WHERE user_id = p_user_id AND status = 'active') THEN
    RAISE EXCEPTION 'internal_staff_cannot_be_linked' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE uid = p_user_id) THEN
    RAISE EXCEPTION 'account_profile_required' USING ERRCODE = 'P0002';
  END IF;
  IF EXISTS (SELECT 1 FROM private.account_flags WHERE user_id = p_user_id) THEN
    RAISE EXCEPTION 'account_flagged' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.internal_operations(operation_id, actor_id, action, request_hash)
  VALUES (p_operation_id, v_actor, 'account.link', v_hash);

  -- Reaproveita o vínculo existente (membership, afiliação e auditoria). Sem
  -- remanejamento: conta que já é de outra organização devolve membership_conflict.
  v_result := public.internal_assign_customer_to_organization(
    p_user_id, p_organization_id, p_role, false, false, btrim(p_reason));

  -- O vínculo feito pelo proprietário é a aprovação da conta.
  SELECT municipality_name INTO v_city FROM public.organizations WHERE id = p_organization_id;
  UPDATE public.users
  SET "isApproved" = true, municipio = coalesce(nullif(btrim(municipio), ''), v_city)
  WHERE uid = p_user_id;

  IF p_inspections <> 'none' THEN
    v_moved := private.move_orphan_inspections(ARRAY[p_user_id], p_organization_id, p_inspections);
  END IF;

  v_result := v_result || jsonb_build_object('imported_inspections', v_moved, 'inspection_scope', p_inspections);
  INSERT INTO public.subscription_audit_events(organization_id, actor_id, event_type, entity_type, entity_id, metadata)
  VALUES (p_organization_id, v_actor, 'account_link_inspections', 'user', p_user_id::text,
    jsonb_build_object('count', v_moved, 'scope', p_inspections, 'reason', btrim(p_reason)));
  UPDATE public.internal_operations SET status = 'succeeded', result = v_result, completed_at = now()
  WHERE actor_id = v_actor AND operation_id = p_operation_id;
  RETURN v_result;
END;
$$;

-- Vistorias sem organização de um autor, para o caso "atribuir sem vincular".
CREATE OR REPLACE FUNCTION public.internal_list_orphan_inspections(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.require_account_link_operator(false);
  RETURN coalesce((
    SELECT jsonb_agg(row_to_json(source)) FROM (
      SELECT v.id, coalesce(nullif(btrim(v.municipio), ''), 'Sem cidade') AS city,
        coalesce(v."dataVistoria", v."criadoEm") AS inspected_at, v.endereco AS address, v.protocolo AS protocol
      FROM public.vistorias v
      WHERE v.organization_id IS NULL AND v.owner_archived_at IS NULL AND v."agenteUid"::text = p_user_id::text
      ORDER BY coalesce(v."dataVistoria", v."criadoEm") DESC NULLS LAST
      LIMIT 1000
    ) source
  ), '[]'::jsonb);
END;
$$;

-- A vistoria passa a pertencer à organização e o autor NÃO vira membro dela.
-- Só para autor da equipe interna: conta de cliente entra por vínculo.
CREATE OR REPLACE FUNCTION public.internal_assign_inspections(
  p_user_id uuid,
  p_organization_id uuid,
  p_inspection_ids uuid[],
  p_reason text,
  p_operation_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := private.require_account_link_operator(true);
  v_hash text;
  v_result jsonb;
  v_ids uuid[];
  v_moved integer;
BEGIN
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'operation_id_required' USING ERRCODE = '22023'; END IF;
  IF char_length(btrim(coalesce(p_reason, ''))) < 8 THEN RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023'; END IF;
  SELECT array_agg(DISTINCT u ORDER BY u) INTO v_ids FROM unnest(p_inspection_ids) AS u;
  IF v_ids IS NULL OR cardinality(v_ids) > 1000 THEN RAISE EXCEPTION 'invalid_inspection_selection' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.organizations WHERE id = p_organization_id AND status <> 'archived') THEN
    RAISE EXCEPTION 'organization_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.internal_staff WHERE user_id = p_user_id AND status = 'active') THEN
    RAISE EXCEPTION 'internal_author_required' USING ERRCODE = '22023';
  END IF;

  v_hash := md5(concat_ws('|', p_user_id, p_organization_id, v_ids::text, btrim(p_reason)));
  SELECT result INTO v_result FROM public.internal_operations
  WHERE actor_id = v_actor AND operation_id = p_operation_id AND request_hash = v_hash AND result IS NOT NULL;
  IF v_result IS NOT NULL THEN RETURN v_result; END IF;
  INSERT INTO public.internal_operations(operation_id, actor_id, action, request_hash)
  VALUES (p_operation_id, v_actor, 'account.assign_inspections', v_hash);

  UPDATE public.vistorias SET organization_id = p_organization_id
  WHERE id = ANY (v_ids) AND organization_id IS NULL AND owner_archived_at IS NULL AND "agenteUid"::text = p_user_id::text;
  GET DIAGNOSTICS v_moved = ROW_COUNT;
  -- Tudo ou nada: a prévia confirmada tem de ser exatamente o que foi movido.
  IF v_moved <> cardinality(v_ids) THEN RAISE EXCEPTION 'inspection_selection_changed' USING ERRCODE = '40001'; END IF;
  IF to_regclass('public.revisoes_qe') IS NOT NULL THEN
    UPDATE public.revisoes_qe SET organization_id = p_organization_id
    WHERE organization_id IS NULL AND vistoria_id = ANY (v_ids);
  END IF;

  v_result := jsonb_build_object('ok', true, 'organization_id', p_organization_id, 'moved', v_moved);
  INSERT INTO public.subscription_audit_events(organization_id, actor_id, event_type, entity_type, entity_id, metadata)
  VALUES (p_organization_id, v_actor, 'inspections_assigned_without_membership', 'user', p_user_id::text,
    jsonb_build_object('count', v_moved, 'inspection_ids', to_jsonb(v_ids), 'reason', btrim(p_reason), 'authorship_preserved', true));
  UPDATE public.internal_operations SET status = 'succeeded', result = v_result, completed_at = now()
  WHERE actor_id = v_actor AND operation_id = p_operation_id;
  RETURN v_result;
END;
$$;

-- Cada pessoa escolhida leva as vistorias soltas para a organização de que já é
-- membro. Só conta com exatamente uma organização ativa e fora da equipe interna.
CREATE OR REPLACE FUNCTION public.internal_backfill_member_inspections(
  p_user_ids uuid[],
  p_scope text,
  p_reason text,
  p_operation_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := private.require_account_link_operator(true);
  v_hash text;
  v_result jsonb;
  v_users uuid[];
  v_eligible integer;
  v_group record;
  v_count integer;
  v_moved integer := 0;
BEGIN
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'operation_id_required' USING ERRCODE = '22023'; END IF;
  IF char_length(btrim(coalesce(p_reason, ''))) < 8 THEN RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023'; END IF;
  IF p_scope IS NULL OR p_scope NOT IN ('all', 'city') THEN RAISE EXCEPTION 'invalid_inspection_scope' USING ERRCODE = '22023'; END IF;
  SELECT array_agg(DISTINCT u ORDER BY u) INTO v_users FROM unnest(p_user_ids) AS u;
  IF v_users IS NULL THEN RAISE EXCEPTION 'member_selection_changed' USING ERRCODE = '40001'; END IF;

  v_hash := md5(concat_ws('|', v_users::text, p_scope, btrim(p_reason)));
  SELECT result INTO v_result FROM public.internal_operations
  WHERE actor_id = v_actor AND operation_id = p_operation_id AND request_hash = v_hash AND result IS NOT NULL;
  IF v_result IS NOT NULL THEN RETURN v_result; END IF;
  INSERT INTO public.internal_operations(operation_id, actor_id, action, request_hash)
  VALUES (p_operation_id, v_actor, 'account.backfill', v_hash);

  SELECT count(*) INTO v_eligible FROM (
    SELECT m.user_id FROM public.organization_members m
    JOIN public.organizations o ON o.id = m.organization_id AND o.status <> 'archived'
    WHERE m.status = 'active' AND m.user_id = ANY (v_users)
      AND NOT EXISTS (SELECT 1 FROM public.internal_staff s WHERE s.user_id = m.user_id AND s.status = 'active')
    GROUP BY m.user_id HAVING count(*) = 1
  ) eligible;
  IF v_eligible <> cardinality(v_users) THEN RAISE EXCEPTION 'member_selection_changed' USING ERRCODE = '40001'; END IF;

  FOR v_group IN
    SELECT m.organization_id, array_agg(m.user_id) AS users
    FROM public.organization_members m
    JOIN public.organizations o ON o.id = m.organization_id AND o.status <> 'archived'
    WHERE m.status = 'active' AND m.user_id = ANY (v_users)
    GROUP BY m.organization_id
  LOOP
    v_count := private.move_orphan_inspections(v_group.users, v_group.organization_id, p_scope);
    v_moved := v_moved + v_count;
    INSERT INTO public.subscription_audit_events(organization_id, actor_id, event_type, entity_type, entity_id, metadata)
    VALUES (v_group.organization_id, v_actor, 'member_inspections_backfilled', 'organization', v_group.organization_id::text,
      jsonb_build_object('count', v_count, 'scope', p_scope, 'user_ids', to_jsonb(v_group.users), 'reason', btrim(p_reason)));
  END LOOP;

  v_result := jsonb_build_object('ok', true, 'moved', v_moved, 'scope', p_scope);
  UPDATE public.internal_operations SET status = 'succeeded', result = v_result, completed_at = now()
  WHERE actor_id = v_actor AND operation_id = p_operation_id;
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.internal_set_account_access(
  p_user_id uuid,
  p_action text,
  p_reason text,
  p_operation_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := private.require_account_link_operator(true);
  v_hash text;
  v_result jsonb;
  v_inspections integer := 0;
BEGIN
  IF p_operation_id IS NULL THEN RAISE EXCEPTION 'operation_id_required' USING ERRCODE = '22023'; END IF;
  IF char_length(btrim(coalesce(p_reason, ''))) < 8 THEN RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023'; END IF;
  IF p_action IS NULL OR p_action NOT IN ('block', 'unblock', 'archive', 'archive_test') THEN
    RAISE EXCEPTION 'invalid_account_action' USING ERRCODE = '22023';
  END IF;
  IF p_user_id = v_actor OR EXISTS (SELECT 1 FROM public.internal_staff WHERE user_id = p_user_id AND status = 'active') THEN
    RAISE EXCEPTION 'internal_staff_protected' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id) THEN
    RAISE EXCEPTION 'account_not_found' USING ERRCODE = 'P0002';
  END IF;

  v_hash := md5(concat_ws('|', p_user_id, p_action, btrim(p_reason)));
  SELECT result INTO v_result FROM public.internal_operations
  WHERE actor_id = v_actor AND operation_id = p_operation_id AND request_hash = v_hash AND result IS NOT NULL;
  IF v_result IS NOT NULL THEN RETURN v_result; END IF;
  INSERT INTO public.internal_operations(operation_id, actor_id, action, request_hash)
  VALUES (p_operation_id, v_actor, 'account.' || p_action, v_hash);

  UPDATE public.users SET "isApproved" = (p_action = 'unblock') WHERE uid = p_user_id;
  IF p_action = 'unblock' THEN
    -- Desfaz o teste: devolve as vistorias à situação anterior.
    UPDATE public.vistorias v SET organization_id = t.previous_organization_id, owner_archived_at = NULL
    FROM private.test_inspections t WHERE t.inspection_id = v.id AND t.user_id = p_user_id;
    GET DIAGNOSTICS v_inspections = ROW_COUNT;
    DELETE FROM private.test_inspections WHERE user_id = p_user_id;
    DELETE FROM private.account_flags WHERE user_id = p_user_id;
  ELSE
    INSERT INTO private.account_flags(user_id, kind, flagged_by, reason)
    VALUES (p_user_id, CASE p_action WHEN 'block' THEN 'blocked' WHEN 'archive' THEN 'archived' ELSE 'test' END,
      v_actor, btrim(p_reason))
    ON CONFLICT (user_id) DO UPDATE
      SET kind = excluded.kind, flagged_at = now(), flagged_by = v_actor, reason = excluded.reason;
  END IF;
  -- Teste: fora de qualquer organização e de relatórios (arquivo lógico do dono).
  IF p_action = 'archive_test' THEN
    INSERT INTO private.test_inspections(inspection_id, user_id, previous_organization_id, marked_by)
    SELECT v.id, p_user_id, v.organization_id, v_actor FROM public.vistorias v
    WHERE v."agenteUid"::text = p_user_id::text AND v.owner_archived_at IS NULL
    ON CONFLICT (inspection_id) DO NOTHING;
    UPDATE public.vistorias v SET organization_id = NULL, owner_archived_at = now()
    FROM private.test_inspections t WHERE t.inspection_id = v.id AND t.user_id = p_user_id AND v.owner_archived_at IS NULL;
    GET DIAGNOSTICS v_inspections = ROW_COUNT;
  END IF;
  IF p_action <> 'unblock' THEN
    UPDATE public.active_sessions SET status = 'revoked', ended_at = now(), ended_by = v_actor, end_reason = 'account_' || p_action
    WHERE user_id = p_user_id AND status = 'active';
    DELETE FROM auth.sessions WHERE user_id = p_user_id;
  END IF;

  v_result := jsonb_build_object('ok', true, 'action', p_action, 'user_id', p_user_id, 'inspections', v_inspections);
  INSERT INTO public.internal_access_events(actor_id, actor_role, action, target_type, target_id, result, reason, metadata)
  VALUES (v_actor, private.current_internal_role(v_actor), 'account.' || p_action, 'customer_user', p_user_id::text,
    'allowed', left(btrim(p_reason), 500), jsonb_build_object('inspections', v_inspections));
  UPDATE public.internal_operations SET status = 'succeeded', result = v_result, completed_at = now()
  WHERE actor_id = v_actor AND operation_id = p_operation_id;
  RETURN v_result;
END;
$$;

-- Vistoria NOVA de membro ativo sempre nasce com organization_id, qualquer que
-- seja o caminho de gravação (app, service role, console). Não age em vistoria
-- que já existe: o histórico só muda por ação explícita.
CREATE OR REPLACE FUNCTION private.fill_member_inspection_organization()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_orgs uuid[];
BEGIN
  IF NEW.organization_id IS NOT NULL OR NEW."agenteUid" IS NULL
     OR EXISTS (SELECT 1 FROM public.vistorias WHERE id = NEW.id) THEN
    RETURN NEW;
  END IF;

  SELECT array_agg(m.organization_id) INTO v_orgs
  FROM public.organization_members m
  JOIN public.organizations o ON o.id = m.organization_id AND o.status <> 'archived'
  WHERE m.user_id::text = NEW."agenteUid"::text AND m.status = 'active'
    AND NOT EXISTS (SELECT 1 FROM public.internal_staff s WHERE s.user_id = m.user_id AND s.status = 'active');

  IF cardinality(v_orgs) = 1 THEN NEW.organization_id := v_orgs[1]; END IF;
  RETURN NEW;
END;
$$;

-- O nome vem depois de vistorias_assign_organization (ordem alfabética dos gatilhos).
DROP TRIGGER IF EXISTS vistorias_fill_member_organization ON public.vistorias;
CREATE TRIGGER vistorias_fill_member_organization
BEFORE INSERT ON public.vistorias
FOR EACH ROW EXECUTE FUNCTION private.fill_member_inspection_organization();

-- Vistoria atribuída sem vínculo (autor da equipe interna) precisa aparecer para
-- quem administra a prefeitura; hoje a regra exige que o autor seja membro.
-- Ajuste pontual sobre a definição ATUAL do banco.
DO $$
DECLARE definition text; changed text;
BEGIN
  definition := pg_get_functiondef('private.portal_agent_allowed(uuid,text,uuid)'::regprocedure);
  IF position('internal_staff' IN definition) = 0 THEN
    changed := replace(definition, 'WHEN NOT EXISTS (',
      'WHEN member.role IN (''master'', ''admin'') AND EXISTS (
      SELECT 1 FROM public.internal_staff AS staff
      WHERE staff.user_id::text = p_agent_id AND staff.status = ''active''
    ) THEN true
    WHEN NOT EXISTS (');
    IF changed = definition THEN RAISE EXCEPTION 'portal_agent_allowed mudou: revisar antes de aplicar'; END IF;
    EXECUTE changed;
  END IF;
END $$;

REVOKE ALL ON FUNCTION private.city_key(text), private.require_account_link_operator(boolean),
  private.move_orphan_inspections(uuid[], uuid, text), private.fill_member_inspection_organization()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.internal_account_links_overview(),
  public.internal_preview_account_link(uuid, uuid),
  public.internal_link_account(uuid, uuid, text, text, text, uuid),
  public.internal_backfill_member_inspections(uuid[], text, text, uuid),
  public.internal_set_account_access(uuid, text, text, uuid),
  public.internal_list_orphan_inspections(uuid),
  public.internal_assign_inspections(uuid, uuid, uuid[], text, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.internal_account_links_overview(),
  public.internal_preview_account_link(uuid, uuid),
  public.internal_link_account(uuid, uuid, text, text, text, uuid),
  public.internal_backfill_member_inspections(uuid[], text, text, uuid),
  public.internal_set_account_access(uuid, text, text, uuid),
  public.internal_list_orphan_inspections(uuid),
  public.internal_assign_inspections(uuid, uuid, uuid[], text, uuid)
  TO authenticated;

NOTIFY pgrst, 'reload schema';
