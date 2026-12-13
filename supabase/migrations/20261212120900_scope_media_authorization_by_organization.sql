-- S13: admin era autorizado a mexer na mídia só por ter o mesmo texto de
-- município, mesmo em outra organização.
--
-- ANTES DE APLICAR, conferir no banco:
--   SELECT count(*) FROM public.vistorias WHERE organization_id IS NULL;
--   (essas continuam liberadas pelo município)
--   SELECT pg_get_functiondef('public.update_inspection_media(uuid,text,text[],jsonb)'::regprocedure);

CREATE OR REPLACE FUNCTION private.admin_covers_inspection(p_organization_id uuid, p_municipio text, p_user_id uuid DEFAULT auth.uid())
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(EXISTS (
    SELECT 1 FROM public.users u WHERE u.uid = p_user_id AND u.role = 'admin' AND u."isApproved"
      AND CASE
            WHEN p_organization_id IS NULL THEN u.municipio = p_municipio
            ELSE p_organization_id = coalesce(u.organization_id, private.current_organization_id(p_user_id))
          END), false);
$$;
REVOKE ALL ON FUNCTION private.admin_covers_inspection(uuid, text, uuid) FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  item record;
  definition text;
  changed text;
BEGIN
  FOR item IN SELECT * FROM (VALUES
    ('public.authorize_inspection_upload(uuid)',
     '(v_profile.role = ''admin'' AND v_profile.municipio = v_inspection_municipio)',
     'private.admin_covers_inspection(v_inspection.organization_id, v_inspection_municipio, v_actor)'),
    ('public.update_inspection_media(uuid,text,text[],jsonb)',
     '(actor_role=''admin'' AND v.municipio=actor_municipio)',
     'private.admin_covers_inspection(v.organization_id, v.municipio)')
  ) AS t(signature, old_rule, new_rule)
  LOOP
    IF to_regprocedure(item.signature) IS NULL THEN CONTINUE; END IF;
    definition := pg_get_functiondef(to_regprocedure(item.signature));
    changed := replace(definition, item.old_rule, item.new_rule);
    IF changed <> definition THEN
      EXECUTE changed;
    ELSIF position('admin_covers_inspection' IN definition) = 0 THEN
      RAISE EXCEPTION 'regra por município não encontrada em % — conferir a função no banco', item.signature;
    END IF;
  END LOOP;
END $$;
