-- S14: send-monthly-report lê o segredo de ai_cron_settings, que não existia
-- nas migrations (e, se criada à mão, pode estar legível pela API).
--
-- ANTES DE APLICAR, conferir no banco:
--   SELECT to_regclass('public.ai_cron_settings');
--   Se já existir, confirmar as colunas id (boolean) e cron_secret (text).

CREATE TABLE IF NOT EXISTS public.ai_cron_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  cron_secret text
);
ALTER TABLE public.ai_cron_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_cron_settings FROM PUBLIC, anon, authenticated;
