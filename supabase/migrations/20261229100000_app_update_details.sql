-- "O que mudou" e tamanho do APK na atualização do aplicativo.
--
-- NÃO APLICADA. Escrita para revisão; quem aplica é o Pedro.
--
-- O catálogo do console (get_internal_release_catalog) exige technical.read, e a
-- atualização é mostrada a qualquer pessoa, até antes do login. Por isso o texto
-- fica em app_update_config, que já tem leitura pública e escrita só do serviço.
--
-- O workflow grava estes campos num passo separado do endereço do APK. Se esse
-- passo falhar, details_version_code continua na versão anterior e o app não
-- mostra as novidades de uma versão como se fossem de outra.
-- Sem esta migração, o app e a publicação funcionam; só não há novidades nem tamanho.

ALTER TABLE public.app_update_config
  ADD COLUMN IF NOT EXISTS release_notes text,
  ADD COLUMN IF NOT EXISTS apk_size_bytes bigint,
  ADD COLUMN IF NOT EXISTS details_version_code integer;

-- Texto que as versões já instaladas mostram na tela obrigatória, agora com acento.
UPDATE public.app_update_config
SET message = 'Existe uma nova versão do aplicativo. Atualize para continuar usando o sistema.'
WHERE message = 'Existe uma nova versao do aplicativo. Atualize para continuar usando o sistema.';
