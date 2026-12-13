-- S12: sync_finalized_inspection deixava outro agente sobrescrever uma vistoria
-- ainda sem protocolo, e o ano do protocolo vinha direto do aparelho.
--
-- ANTES DE APLICAR, conferir no banco:
--   SELECT pg_get_functiondef('private.sync_finalized_inspection_before_media(jsonb)'::regprocedure);
--   (o bloco abaixo só aplica se a linha "v_year := extract(year FROM ...)" existir)
--   SELECT protocol_year, count(*) FROM public.protocol_counters GROUP BY 1 ORDER BY 1;

DO $$
BEGIN
  IF to_regprocedure('private.sync_finalized_inspection_before_owner_check(jsonb)') IS NULL THEN
    ALTER FUNCTION public.sync_finalized_inspection(jsonb) SET SCHEMA private;
    ALTER FUNCTION private.sync_finalized_inspection(jsonb) RENAME TO sync_finalized_inspection_before_owner_check;
  END IF;
END $$;
REVOKE ALL ON FUNCTION private.sync_finalized_inspection_before_owner_check(jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sync_finalized_inspection(p_inspection jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.vistorias v
      WHERE v.id::text = p_inspection->>'id' AND v."agenteUid"::text IS DISTINCT FROM auth.uid()::text) THEN
    RAISE EXCEPTION 'inspection_actor_mismatch' USING ERRCODE = '42501';
  END IF;
  RETURN private.sync_finalized_inspection_before_owner_check(p_inspection);
END;
$$;
REVOKE ALL ON FUNCTION public.sync_finalized_inspection(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_finalized_inspection(jsonb) TO authenticated;

-- Ano do protocolo limitado ao atual ou anterior (vistoria de dezembro
-- sincronizada em janeiro continua no ano em que foi feita).
DO $$
DECLARE
  target regprocedure := to_regprocedure('private.sync_finalized_inspection_before_media(jsonb)');
  old_line constant text := 'v_year := extract(year FROM coalesce(v_input."dataVistoria", now()))::integer;';
  new_line constant text := 'v_year := least(greatest(extract(year FROM coalesce(v_input."dataVistoria", now()))::integer, extract(year FROM now())::integer - 1), extract(year FROM now())::integer);';
  definition text;
BEGIN
  IF target IS NULL THEN RETURN; END IF;
  definition := pg_get_functiondef(target);
  IF position(old_line IN definition) > 0 THEN
    EXECUTE replace(definition, old_line, new_line);
  END IF;
END $$;
