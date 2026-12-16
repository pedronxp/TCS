-- Um documento preliminar nunca marca um final como substituído.
--
-- Altera só a condição que marca as versões anteriores, nas duas funções que
-- fazem isso (registro do documento e registro da ciência). O corpo é lido do
-- próprio banco, para conviver com migrações que reescrevem essas funções
-- (como a da lixeira de vistorias). Reaplicável.
-- Reversão: scripts/rollback-preliminary-keeps-final.sql. Para reverter também a
-- lixeira, reverta esta antes: a reversão dela não mexe em função alterada depois.
DO $migration$
DECLARE
  v_signature text;
  v_definition text;
  v_anchor constant text := 'AND document_version < v_document.document_version';
  v_guard constant text := ' AND NOT (coalesce(v_document.content_snapshot#>>''{payload,documentStatus}'', ''preliminary'') <> ''final'''
    || ' AND (issuance_status = ''final'' OR coalesce(content_snapshot#>>''{payload,documentStatus}'', '''') = ''final'')) /* preliminar não substitui final */';
BEGIN
  FOREACH v_signature IN ARRAY ARRAY[
    'private.register_generated_document_before_issuance(jsonb)',
    'private.finalize_document_acknowledgement(jsonb)'
  ] LOOP
    IF to_regprocedure(v_signature) IS NULL THEN
      RAISE EXCEPTION 'funcao_nao_encontrada: %', v_signature;
    END IF;
    v_definition := pg_get_functiondef(to_regprocedure(v_signature));
    CONTINUE WHEN position(v_guard IN v_definition) > 0;
    IF (length(v_definition) - length(replace(v_definition, v_anchor, ''))) / length(v_anchor) <> 1 THEN
      RAISE EXCEPTION 'trecho_de_substituicao_inesperado: %', v_signature;
    END IF;
    EXECUTE replace(v_definition, v_anchor, v_anchor || v_guard);
  END LOOP;
END
$migration$;
