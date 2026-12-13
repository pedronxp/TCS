-- S9: retention_daily_engine usa nivel_risco; a coluna de vistorias é "nivelRisco".
-- O relatório mensal falha todo dia 1º.
--
-- ANTES DE APLICAR, conferir no banco:
--   SELECT column_name FROM information_schema.columns
--    WHERE table_name = 'vistorias' AND column_name IN ('nivel_risco','nivelRisco');
--   Depois: SELECT public.retention_daily_engine(); em um ambiente de teste.
--
-- Corrige o corpo que estiver no banco, sem substituir o restante da função.

DO $$
DECLARE definition text;
BEGIN
  IF to_regprocedure('public.retention_daily_engine()') IS NULL THEN RETURN; END IF;
  definition := pg_get_functiondef('public.retention_daily_engine()'::regprocedure);
  IF definition ~ '\mnivel_risco\M' THEN
    EXECUTE regexp_replace(definition, '\mnivel_risco\M', '"nivelRisco"', 'g');
  END IF;
END $$;
