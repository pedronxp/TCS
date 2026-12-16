-- Visão geral e Indicadores do Console: get_owner_analytics só aceitava quem está em
-- public.owner_admins (lista antiga). O dono atual fica em public.internal_staff, então a
-- consulta respondia 403 (owner_only) e o gráfico "Vistorias por mês" sumia da tela.
--
-- Troca apenas a conferência de acesso desta função, a partir da definição que está no banco.
-- public.is_owner_admin() não muda, porque também protege funções de cobrança.
-- O papel developer continua sem acesso a estes números.
DO $$
DECLARE
  v_def text := pg_get_functiondef('public.get_owner_analytics()'::regprocedure);
  v_old constant text := 'IF NOT public.is_owner_admin() THEN';
  v_new constant text := 'IF NOT (public.is_owner_admin() OR private.is_active_internal_owner()) THEN';
BEGIN
  IF position(v_new IN v_def) > 0 THEN
    RETURN; -- já aplicada
  END IF;
  IF (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 THEN
    RAISE EXCEPTION 'get_owner_analytics: conferência de acesso diferente do esperado; nada foi alterado';
  END IF;
  EXECUTE replace(v_def, v_old, v_new);
END
$$;
