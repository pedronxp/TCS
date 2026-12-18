-- A trava de contas de teste (block_local_test_all_writes) consulta
-- private.is_local_test_account() em toda gravação das tabelas públicas.
-- A conta de serviço não tinha EXECUTE nessa função, então gravações pela
-- API com a chave de serviço falhavam com 42501 (HTTP 403) — por exemplo o
-- registro da versão nova do APK em app_update_config, feito pelo workflow
-- auto-apk-release.
--
-- A função só lê `app_metadata.local_test_mode` do JWT; para a conta de
-- serviço o resultado é sempre falso.
GRANT EXECUTE ON FUNCTION private.is_local_test_account() TO service_role;
