/* Gera o cadastro, como RASCUNHO, dos modelos que aguardam validação técnica.
 * Execute após alterar um deles: node scripts/generate-proposed-forms-migration.cjs
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const dir = path.join(root, 'assets', 'formularios');
const forms = fs.readdirSync(dir).filter((file) => file.endsWith('.json')).sort()
  .map((file) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')))
  .filter((form) => form.aguardandoValidacaoTecnica);
const sql = (value) => `'${String(value).replaceAll("'", "''")}'`;

fs.writeFileSync(path.join(root, 'supabase', 'migrations', '20261222100000_proposed_forms_draft.sql'), `-- Modelos propostos, cadastrados como RASCUNHO: não aparecem no app e não avisam a equipe.
-- Gerado por scripts/generate-proposed-forms-migration.cjs a partir de assets/formularios.
--
-- Publicar cada um SOMENTE depois de: (1) aprovação de responsável técnico e
-- (2) APK novo distribuído, porque o app antigo não aplica o piso por resposta (nivelMinimo).

WITH source_forms(codigo, titulo, descricao, payload) AS (
VALUES
${forms.map((form) => `  (${sql(form.id)}, ${sql(form.titulo)}, ${sql(`PROPOSTA, aguarda validação técnica. ${form.descricao}`)}, ${sql(JSON.stringify(form))}::jsonb)`).join(',\n')}
), inserted AS (
  INSERT INTO public.formularios (
    "codigoSistema", titulo, descricao, perguntas, "criadoEm", ativo, municipio,
    "criadoPorNome", "publicadoEm", "atualizadoEm", status, versao,
    "criadoPorUid", classificacao, "tipoCalculo", fases
  )
  SELECT
    codigo, titulo, descricao,
    jsonb_path_query_array(payload, '$.fases[*].perguntas[*]'), now(), false, NULL,
    'Sistema', NULL, now(), 'rascunho', 1,
    NULL, payload->'classificacao', payload->>'tipoCalculo', payload->'fases'
  FROM source_forms source
  WHERE NOT EXISTS (SELECT 1 FROM public.formularios existing WHERE existing."codigoSistema" = source.codigo)
  RETURNING *
)
INSERT INTO public.internal_form_versions (form_id, version, status, snapshot, created_by, reason)
SELECT inserted.id, inserted.versao, 'rascunho', to_jsonb(inserted), NULL, 'Proposta para validação técnica'
FROM inserted
ON CONFLICT (form_id, version) DO NOTHING;
`);
