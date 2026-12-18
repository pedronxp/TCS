-- "O que mudou" e tamanho do APK na atualização do aplicativo.
--
-- NÃO APLICADA. Escrita para revisão; quem aplica é o Pedro.
-- Depende de 20261226100000_app_release_notes.sql (version_code e apk_size_bytes).
--
-- O catálogo do console (get_internal_release_catalog) exige technical.read, e a
-- atualização é mostrada a qualquer pessoa, até antes do login. Por isso o texto é
-- copiado para app_update_config, que já tem leitura pública e escrita só do serviço.
-- O workflow não muda: ele grava o endereço do APK e depois chama register_app_release,
-- e o gatilho abaixo leva as novidades da versão oferecida para o aplicativo.
--
-- O aplicativo só usa os campos quando details_version_code é a versão oferecida. Entre
-- os dois passos do workflow, ou se o segundo falhar, ele mostra a atualização sem novidades.

ALTER TABLE public.app_update_config
  ADD COLUMN IF NOT EXISTS release_notes text,
  ADD COLUMN IF NOT EXISTS apk_size_bytes bigint,
  ADD COLUMN IF NOT EXISTS details_version_code integer;

CREATE OR REPLACE FUNCTION private.sync_app_update_details()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.app_update_config
  SET release_notes = NULLIF(btrim(NEW.changelog), ''),
      apk_size_bytes = NEW.apk_size_bytes,
      details_version_code = NEW.version_code
  WHERE platform = 'android' AND latest_version_code = NEW.version_code;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION private.sync_app_update_details() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sync_app_update_details ON public.internal_app_versions;
CREATE TRIGGER sync_app_update_details
  AFTER INSERT OR UPDATE ON public.internal_app_versions
  FOR EACH ROW WHEN (NEW.status = 'published')
  EXECUTE FUNCTION private.sync_app_update_details();

-- Versão que o aplicativo oferece hoje, se já estiver registrada.
UPDATE public.app_update_config AS config
SET release_notes = NULLIF(btrim(version_row.changelog), ''),
    apk_size_bytes = version_row.apk_size_bytes,
    details_version_code = version_row.version_code
FROM public.internal_app_versions AS version_row
WHERE config.platform = 'android'
  AND version_row.status = 'published'
  AND version_row.version_code = config.latest_version_code;
