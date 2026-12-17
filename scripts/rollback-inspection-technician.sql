-- Reverte 20261223100000_inspection_technician.sql. Apaga as trocas de técnico gravadas.
DO $portal$
BEGIN
  EXECUTE replace(pg_get_functiondef('public.portal_get_inspection(uuid)'::regprocedure),
    E'\n    ''technician_name'', private.inspection_technician(v_inspection.id)->>''name'',', '');
END
$portal$;
CREATE OR REPLACE FUNCTION public.get_internal_protocol_inspection(p_inspection_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE result jsonb;
BEGIN
  result := private.get_internal_protocol_inspection_before_media(p_inspection_id);
  RETURN result || jsonb_build_object('media_status', public.get_inspection_media_status(p_inspection_id),
    'agent_uid', (SELECT "agenteUid"::text FROM vistorias_ativas.vistorias WHERE id = p_inspection_id));
END;
$$;
DROP FUNCTION IF EXISTS public.set_inspection_technician(uuid, text, text);
DROP FUNCTION IF EXISTS public.get_inspection_technician(uuid);
DROP FUNCTION IF EXISTS private.inspection_technician(uuid);
DROP TABLE IF EXISTS public.inspection_technicians;
NOTIFY pgrst, 'reload schema';
