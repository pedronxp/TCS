-- Bot: uma entrega devolvida para a fila (sessão desconectada) continuava na
-- frente por created_at e bloqueava as das outras organizações.
--
-- ANTES DE APLICAR, conferir no banco:
--   SELECT pg_get_functiondef('public.bot_claim_pending_deliveries(text,integer)'::regprocedure);
--   SELECT count(*), min(created_at) FROM public.canal_envios WHERE status = 'pendente';
--   (entregas antigas pendentes ainda serão enviadas quando o número reconectar)

DO $$
DECLARE
  target regprocedure := to_regprocedure('public.bot_claim_pending_deliveries(text,integer)');
  definition text;
  changed text;
BEGIN
  IF target IS NULL THEN RETURN; END IF;
  definition := pg_get_functiondef(target);
  changed := replace(definition, 'ORDER BY delivery.created_at', 'ORDER BY coalesce(delivery.bot_atualizado_em, delivery.created_at)');
  IF changed <> definition THEN EXECUTE changed; END IF;
END $$;
