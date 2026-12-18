/* Gera a migração que atualiza no banco os formulários nativos já publicados (escala R1–R4),
 * a partir dos mesmos JSONs consumidos pelo app.
 * Execute após alterar um desses formulários: node scripts/generate-republish-system-forms-migration.cjs
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const OUTPUT = 'supabase/migrations/20261228100000_republish_system_forms_risk_labels.sql';
// A árvore CBMMG tem outra escala e fica de fora.
const sources = [
  'risco_inundacao_v1.json',
  'risco_incendio_vegetacao_v1.json',
  'inspecao_ponte_passarela_v1.json',
  'inspecao_bueiro_drenagem_v1.json',
  'vistoria_deslizamento_v3.json',
  'risco_estrutural_novo_v2.json',
];

const forms = sources.map((file) => JSON.parse(fs.readFileSync(path.join(root, 'assets', 'formularios', file), 'utf8')));
const sql = (value) => `'${String(value).replaceAll("'", "''")}'`;
const values = forms.map((form) => `  (${sql(form.id)}, ${sql(form.titulo)}, ${sql(form.descricao || '')}, ${sql(JSON.stringify(form))}::jsonb)`).join(',\n');

const migration = `-- Atualiza no catálogo os formulários nativos já publicados: nomes dos níveis (R1 Risco baixo ... R4 Risco muito alto)
-- e, no estrutural v2, a opção "Inexistente" em Cobertura / Telhado com a classificação do agente.
-- Gerado por scripts/generate-republish-system-forms-migration.cjs a partir de assets/formularios.
--
-- ATENÇÃO: aplicar SOMENTE depois de o APK novo estar distribuído, e com o ok do Pedro.
-- O app antigo mostraria "Inexistente" na cobertura sem aplicar a regra no cálculo.
--
-- Não avisa a equipe: é um UPDATE que não mexe em "publicadoEm", e fn_notificar_formulario_publicado
-- só dispara em INSERT ou quando "publicadoEm" passa de nulo a preenchido. Também não muda status, ativo
-- nem a versão do formulário: um modelo desativado ou em manutenção continua assim.
-- O histórico recebe o instantâneo novo na mesma versão (a anterior é substituída).

WITH source_forms(codigo, titulo, descricao, payload) AS (
VALUES
${values}
), updated AS (
  UPDATE public.formularios f SET
    titulo = source.titulo,
    descricao = nullif(source.descricao, ''),
    perguntas = jsonb_path_query_array(source.payload, '$.fases[*].perguntas[*]'),
    classificacao = source.payload->'classificacao',
    "tipoCalculo" = coalesce(source.payload->>'tipoCalculo', 'soma_total'),
    fases = source.payload->'fases',
    "atualizadoEm" = now()
  FROM source_forms source
  WHERE f."codigoSistema" = source.codigo
  RETURNING f.id, f.versao
)
INSERT INTO public.internal_form_versions (form_id, version, status, snapshot, created_by, reason)
SELECT form_row.id, updated.versao, form_row.status, to_jsonb(form_row), NULL, 'Atualização dos níveis de risco e da cobertura inexistente'
FROM updated
JOIN public.formularios form_row ON form_row.id = updated.id
WHERE form_row.status IN ('rascunho', 'publicado', 'arquivado')
ON CONFLICT (form_id, version) DO UPDATE SET
  snapshot = EXCLUDED.snapshot,
  status = EXCLUDED.status,
  reason = EXCLUDED.reason;

NOTIFY pgrst, 'reload schema';
`;

fs.writeFileSync(path.join(root, OUTPUT), migration);
console.log(`Gerado ${OUTPUT}`);
