-- Novidades de cada APK: de onde vêm e como o console as lê.
--
-- NÃO APLICADA. Escrita para revisão; quem aplica é o Pedro.
--
-- Origem: o workflow auto-apk-release monta as notas a cada APK (arquivo
-- release-notes/pending.md, ou os commits como alternativa) e chama
-- public.register_app_release com a chave de serviço. Antes, nada atualizava
-- internal_app_versions e o console mostrava só a 1.3.16.

ALTER TABLE public.internal_app_versions
  ADD COLUMN IF NOT EXISTS version_code integer,
  ADD COLUMN IF NOT EXISTS apk_url text,
  ADD COLUMN IF NOT EXISTS apk_size_bytes bigint;

-- O console passa a receber também o código, o endereço e o tamanho do APK de cada versão.
CREATE OR REPLACE FUNCTION public.get_internal_release_catalog()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.has_internal_permission('technical.read') THEN
    RAISE EXCEPTION 'technical_read_not_allowed' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'settings', COALESCE((
      SELECT jsonb_build_object(
        'published_version', settings.published_version,
        'minimum_version', settings.minimum_version,
        'development_version', settings.development_version,
        'updated_at', settings.updated_at
      )
      FROM public.internal_release_settings AS settings
      WHERE settings.singleton = true
      LIMIT 1
    ), '{}'::jsonb),
    'rows', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'version', version_row.version,
        'status', version_row.status,
        'changelog', version_row.changelog,
        'published_at', version_row.published_at,
        'updated_at', version_row.updated_at,
        'version_code', version_row.version_code,
        'apk_url', version_row.apk_url,
        'apk_size_bytes', version_row.apk_size_bytes,
        'adoption', (SELECT count(*) FROM public.technical_events AS event WHERE event.app_version = version_row.version)
      ) ORDER BY version_row.updated_at DESC)
      FROM public.internal_app_versions AS version_row
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_internal_release_catalog() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_internal_release_catalog() TO authenticated;

-- Registro feito pelo workflow ao publicar um APK. Só a conta de serviço executa.
CREATE OR REPLACE FUNCTION public.register_app_release(
  p_version text,
  p_version_code integer,
  p_changelog text,
  p_apk_url text,
  p_apk_size_bytes bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_version IS NULL OR p_version !~ '^[0-9]+\.[0-9]+\.[0-9]+(?:[-+][A-Za-z0-9.-]+)?$' THEN
    RAISE EXCEPTION 'invalid_version' USING ERRCODE = '22023';
  END IF;
  IF p_apk_url IS NOT NULL AND p_apk_url !~ '^https://' THEN
    RAISE EXCEPTION 'invalid_apk_url' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.internal_app_versions(version, status, changelog, published_at, version_code, apk_url, apk_size_bytes)
  VALUES (p_version, 'published', left(COALESCE(p_changelog, ''), 5000), now(), p_version_code, p_apk_url, p_apk_size_bytes)
  ON CONFLICT (version) DO UPDATE SET
    status = CASE WHEN public.internal_app_versions.status = 'retired' THEN public.internal_app_versions.status ELSE 'published' END,
    changelog = CASE WHEN btrim(EXCLUDED.changelog) <> '' THEN EXCLUDED.changelog ELSE public.internal_app_versions.changelog END,
    published_at = COALESCE(public.internal_app_versions.published_at, EXCLUDED.published_at),
    version_code = COALESCE(EXCLUDED.version_code, public.internal_app_versions.version_code),
    apk_url = COALESCE(EXCLUDED.apk_url, public.internal_app_versions.apk_url),
    apk_size_bytes = COALESCE(EXCLUDED.apk_size_bytes, public.internal_app_versions.apk_size_bytes),
    updated_at = now();

  UPDATE public.internal_release_settings
  SET published_version = p_version, updated_at = now()
  WHERE singleton = true;

  RETURN jsonb_build_object('version', p_version, 'registered', true);
END;
$$;

REVOKE ALL ON FUNCTION public.register_app_release(text, integer, text, text, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_app_release(text, integer, text, text, bigint) TO service_role;

-- Novidades da 1.3.78 (a versão que o aplicativo oferece hoje).
SELECT public.register_app_release(
  '1.3.78',
  84,
  'Novo: Excluir vistoria no app agora envia para a lixeira, várias de uma vez e com uma senha só.'
  || chr(10) || 'Novo: Lixeira no site, para recuperar vistorias excluídas.'
  || chr(10) || 'Correção: Fotos e laudos de cidades com acento voltam a subir.'
  || chr(10) || 'Correção: O nome do técnico aparece certo nos documentos.',
  NULL, -- o endereço do APK continua vindo de app_update_config
  NULL
);
