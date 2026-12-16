-- Reverte 20261219100000_preliminary_keeps_final.sql: tira só a condição
-- acrescentada e mantém o resto das funções como estiver.
DO $rollback$
DECLARE
  v_signature text;
  v_definition text;
  v_guard constant text := ' AND NOT (coalesce(v_document.content_snapshot#>>''{payload,documentStatus}'', ''preliminary'') <> ''final'''
    || ' AND (issuance_status = ''final'' OR coalesce(content_snapshot#>>''{payload,documentStatus}'', '''') = ''final'')) /* preliminar não substitui final */';
BEGIN
  FOREACH v_signature IN ARRAY ARRAY[
    'private.register_generated_document_before_issuance(jsonb)',
    'private.finalize_document_acknowledgement(jsonb)'
  ] LOOP
    v_definition := pg_get_functiondef(to_regprocedure(v_signature));
    IF position(v_guard IN v_definition) > 0 THEN
      EXECUTE replace(v_definition, v_guard, '');
    END IF;
  END LOOP;
END
$rollback$;
