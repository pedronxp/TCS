-- ============================================================
-- Interruptor único de cobrança (decisão do Pedro, 12/12/2026: cobrança DESATIVADA)
-- Religar: docs/roteiro/COBRANCA-DESATIVADA.md
--
-- CONFERIR NO BANCO REAL ANTES DE APLICAR (o banco diverge do repositório):
--   1. Existe public.billing_settings com a linha singleton?
--        SELECT * FROM public.billing_settings;
--   2. Assinaturas das funções embrulhadas abaixo (renomeadas para private.*, corpo preservado):
--        SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--        WHERE p.proname IN ('billing_daily_engine','expire_overdue_trials',
--          'reconcile_individual_subscription_cycles','get_subscription_context',
--          'consume_subscription_usage','has_subscription_feature',
--          'get_portal_access_context','get_customer_entry_context');
--   3. has_subscription_feature é REESCRITA: compare o corpo remoto com o de
--      20260716141609 antes de substituir.
--   4. SELECT entitlement_enforcement_enabled, session_enforcement_enabled
--        FROM public.subscription_settings;  -- recomendado: entitlement = false
--   5. Depois de aplicar: SELECT public.billing_is_active();  -- deve ser false
--
-- Nada é apagado. Status já gravados (suspended/expired/past_due) NÃO são alterados;
-- enquanto o interruptor estiver desligado eles apenas não bloqueiam.
-- ============================================================

DO $$
BEGIN
  IF to_regclass('public.billing_settings') IS NOT NULL THEN
    ALTER TABLE public.billing_settings
      ADD COLUMN IF NOT EXISTS cobranca_ativa boolean NOT NULL DEFAULT false;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.billing_is_active()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE((SELECT cobranca_ativa FROM public.billing_settings WHERE singleton), false)
$$;
REVOKE ALL ON FUNCTION public.billing_is_active() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.billing_is_active() TO authenticated, service_role;

-- ── Move as implementações atuais para private.* (uma única vez) ──
DO $$
BEGIN
  IF to_regprocedure('public.billing_daily_engine()') IS NOT NULL
     AND to_regprocedure('private.billing_daily_engine_when_active()') IS NULL THEN
    ALTER FUNCTION public.billing_daily_engine() RENAME TO billing_daily_engine_when_active;
    ALTER FUNCTION public.billing_daily_engine_when_active() SET SCHEMA private;
  END IF;

  IF to_regprocedure('public.expire_overdue_trials()') IS NOT NULL
     AND to_regprocedure('private.expire_overdue_trials_when_active()') IS NULL THEN
    ALTER FUNCTION public.expire_overdue_trials() RENAME TO expire_overdue_trials_when_active;
    ALTER FUNCTION public.expire_overdue_trials_when_active() SET SCHEMA private;
  END IF;

  IF to_regprocedure('private.reconcile_individual_subscription_cycles(uuid)') IS NOT NULL
     AND to_regprocedure('private.reconcile_individual_cycles_when_active(uuid)') IS NULL THEN
    ALTER FUNCTION private.reconcile_individual_subscription_cycles(uuid)
      RENAME TO reconcile_individual_cycles_when_active;
  END IF;

  IF to_regprocedure('public.get_subscription_context()') IS NOT NULL
     AND to_regprocedure('private.subscription_context_before_billing_switch()') IS NULL THEN
    ALTER FUNCTION public.get_subscription_context() RENAME TO subscription_context_before_billing_switch;
    ALTER FUNCTION public.subscription_context_before_billing_switch() SET SCHEMA private;
  END IF;

  IF to_regprocedure('public.consume_subscription_usage(text,bigint)') IS NOT NULL
     AND to_regprocedure('private.consume_usage_before_billing_switch(text,bigint)') IS NULL THEN
    ALTER FUNCTION public.consume_subscription_usage(text,bigint) RENAME TO consume_usage_before_billing_switch;
    ALTER FUNCTION public.consume_usage_before_billing_switch(text,bigint) SET SCHEMA private;
  END IF;

  IF to_regprocedure('public.get_portal_access_context()') IS NOT NULL
     AND to_regprocedure('private.portal_access_context_before_billing_switch()') IS NULL THEN
    ALTER FUNCTION public.get_portal_access_context() RENAME TO portal_access_context_before_billing_switch;
    ALTER FUNCTION public.portal_access_context_before_billing_switch() SET SCHEMA private;
  END IF;

  IF to_regprocedure('public.get_customer_entry_context()') IS NOT NULL
     AND to_regprocedure('private.customer_entry_context_before_billing_switch()') IS NULL THEN
    ALTER FUNCTION public.get_customer_entry_context() RENAME TO customer_entry_context_before_billing_switch;
    ALTER FUNCTION public.customer_entry_context_before_billing_switch() SET SCHEMA private;
  END IF;
END $$;

DO $$
DECLARE v_fn text;
BEGIN
  FOREACH v_fn IN ARRAY ARRAY[
    'private.billing_daily_engine_when_active()',
    'private.expire_overdue_trials_when_active()',
    'private.reconcile_individual_cycles_when_active(uuid)',
    'private.subscription_context_before_billing_switch()',
    'private.consume_usage_before_billing_switch(text,bigint)',
    'private.portal_access_context_before_billing_switch()',
    'private.customer_entry_context_before_billing_switch()'
  ] LOOP
    IF to_regprocedure(v_fn) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', v_fn);
    END IF;
  END LOOP;
END $$;

-- ── Motores: não geram fatura, não suspendem, não expiram quando desligado ──
CREATE OR REPLACE FUNCTION public.billing_daily_engine()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.billing_is_active() THEN
    RETURN jsonb_build_object(
      'cobranca_ativa', false, 'faturas_criadas', 0, 'faturas_vencidas', 0,
      'subs_em_grace', 0, 'subs_suspensas', 0, 'avisos_enviados', 0, 'executado_em', now()
    );
  END IF;
  RETURN private.billing_daily_engine_when_active();
END $$;
REVOKE ALL ON FUNCTION public.billing_daily_engine() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.expire_overdue_trials()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.billing_is_active() THEN RETURN 0; END IF;
  RETURN private.expire_overdue_trials_when_active();
END $$;
REVOKE ALL ON FUNCTION public.expire_overdue_trials() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.reconcile_individual_subscription_cycles(p_user_id uuid DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.billing_is_active() THEN RETURN; END IF;
  PERFORM private.reconcile_individual_cycles_when_active(p_user_id);
END $$;
REVOKE ALL ON FUNCTION private.reconcile_individual_subscription_cycles(uuid) FROM PUBLIC, anon, authenticated;

-- ── Contextos lidos pelos clientes ──
CREATE OR REPLACE FUNCTION public.get_subscription_context()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_context jsonb;
BEGIN
  v_context := private.subscription_context_before_billing_switch();
  IF v_context IS NULL THEN RETURN NULL; END IF;
  RETURN v_context || jsonb_build_object('billing_active', public.billing_is_active());
END $$;
REVOKE ALL ON FUNCTION public.get_subscription_context() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_subscription_context() TO authenticated;

CREATE OR REPLACE FUNCTION public.consume_subscription_usage(p_resource_code text, p_amount bigint DEFAULT 1)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_org uuid;
  v_status text;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF p_amount <= 0 THEN RAISE EXCEPTION 'amount_must_be_positive'; END IF;

  IF NOT public.billing_is_active() THEN
    v_org := private.current_organization_id(v_user);
    SELECT s.status INTO v_status FROM public.subscriptions s
      WHERE (v_org IS NOT NULL AND s.organization_id = v_org)
         OR (v_org IS NULL AND s.user_id = v_user)
      ORDER BY s.created_at DESC LIMIT 1;
    -- Sem assinatura ou com assinatura "vencida": com a cobrança desligada não bloqueia.
    IF v_status IS NULL OR v_status NOT IN ('trial', 'active', 'grace') THEN
      RETURN jsonb_build_object('allowed', true, 'billing_active', false);
    END IF;
  END IF;

  RETURN private.consume_usage_before_billing_switch(p_resource_code, p_amount);
END $$;
REVOKE ALL ON FUNCTION public.consume_subscription_usage(text,bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_subscription_usage(text,bigint) TO authenticated;

CREATE OR REPLACE FUNCTION public.has_subscription_feature(p_feature_code text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE v_ctx jsonb;
BEGIN
  v_ctx := public.get_subscription_context();
  IF NOT COALESCE((v_ctx->>'enforced')::boolean, false) THEN RETURN true; END IF;
  IF NOT public.billing_is_active() AND COALESCE(v_ctx->'subscription', 'null'::jsonb) = 'null'::jsonb THEN
    RETURN true;
  END IF;
  RETURN COALESCE((v_ctx->'features'->>p_feature_code)::boolean, false)
    AND (NOT public.billing_is_active()
      OR COALESCE(v_ctx->'subscription'->>'status', '') IN ('trial','active','grace'));
END $$;
REVOKE ALL ON FUNCTION public.has_subscription_feature(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_subscription_feature(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_portal_access_context()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_context jsonb;
  v_active boolean := public.billing_is_active();
BEGIN
  v_context := private.portal_access_context_before_billing_switch();
  IF v_context IS NULL THEN RETURN NULL; END IF;
  IF v_active THEN
    RETURN v_context || jsonb_build_object('billing_active', true);
  END IF;

  IF v_context->>'restriction_cause' IN ('subscription_inactive', 'subscription_past_due')
     AND COALESCE(v_context->>'membership_status', 'active') = 'active' THEN
    v_context := v_context || jsonb_build_object('restriction_cause', NULL, 'creation_allowed', true);
  END IF;

  IF jsonb_typeof(v_context->'permissions') = 'array' THEN
    v_context := jsonb_set(v_context, '{permissions}', COALESCE((
      SELECT jsonb_agg(item) FROM jsonb_array_elements(v_context->'permissions') AS item
      WHERE item #>> '{}' NOT IN ('billing.read', 'billing.manage')
    ), '[]'::jsonb));
  END IF;

  RETURN v_context || jsonb_build_object('billing_active', false);
END $$;
REVOKE ALL ON FUNCTION public.get_portal_access_context() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_portal_access_context() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_customer_entry_context()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_context jsonb;
BEGIN
  v_context := private.customer_entry_context_before_billing_switch();
  IF v_context IS NULL OR public.billing_is_active() THEN RETURN v_context; END IF;

  -- Bloqueio originado por assinatura/suspensão deixa de valer; bloqueio de
  -- cadastro, de vínculo ou organização arquivada continua.
  IF v_context->>'lifecycle_state' = 'blocked'
     AND COALESCE(v_context->>'entry_state', '') NOT LIKE 'membership_%'
     AND COALESCE(v_context#>>'{onboarding,status}', '') <> 'blocked'
     AND COALESCE(v_context#>>'{organization,status}', '') <> 'archived'
     AND (COALESCE(v_context#>>'{subscription,status}', '') IN ('canceled', 'expired')
       OR COALESCE(v_context#>>'{organization,status}', '') = 'suspended') THEN
    v_context := v_context || jsonb_build_object('lifecycle_state', 'active');
  END IF;
  RETURN v_context;
END $$;
REVOKE ALL ON FUNCTION public.get_customer_entry_context() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_customer_entry_context() TO authenticated;

NOTIFY pgrst, 'reload schema';
