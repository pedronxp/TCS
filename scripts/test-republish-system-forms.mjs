// Executa a migração de republicação dos formulários nativos em um banco PGlite descartável.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const migrationName = '20261228100000_republish_system_forms_risk_labels.sql';
const sql = await readFile(new URL(`../supabase/migrations/${migrationName}`, import.meta.url), 'utf8');
const asset = async (name) => JSON.parse(await readFile(new URL(`../assets/formularios/${name}.json`, import.meta.url), 'utf8'));

assert.match(sql, /APK novo/, 'cabeçalho avisa que só se aplica depois do APK novo');
const codes = ['risco_inundacao_v1', 'risco_incendio_vegetacao_v1', 'inspecao_ponte_passarela_v1', 'inspecao_bueiro_drenagem_v1', 'vistoria_deslizamento_v3', 'risco_estrutural_novo_v2'];
for (const code of codes) assert.ok(sql.includes(`('${code}'`), `inclui ${code}`);
assert.ok(!sql.includes("('avaliacao_arvore_cbmmg_v1'"), 'não mexe na árvore CBMMG');

const db = new PGlite();
await db.exec(`
  CREATE TABLE public.formularios (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "codigoSistema" text, titulo text, descricao text, perguntas jsonb,
    ativo boolean, "publicadoEm" timestamptz, "atualizadoEm" timestamptz, status text, versao integer,
    classificacao jsonb, "tipoCalculo" text, fases jsonb
  );
  CREATE UNIQUE INDEX ON public.formularios ("codigoSistema") WHERE "codigoSistema" IS NOT NULL;
  CREATE TABLE public.internal_form_versions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), form_id uuid NOT NULL REFERENCES public.formularios(id) ON DELETE CASCADE,
    version integer NOT NULL, status text NOT NULL CHECK (status IN ('rascunho','publicado','arquivado')),
    snapshot jsonb NOT NULL, created_by uuid, reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(form_id, version)
  );
  CREATE TABLE public.notificacoes (tipo text);
  -- Mesma condição de fn_notificar_formulario_publicado.
  CREATE FUNCTION public.fn_notificar() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF NEW."publicadoEm" IS NOT NULL AND (TG_OP = 'INSERT' OR OLD."publicadoEm" IS NULL) THEN
      INSERT INTO public.notificacoes VALUES ('formulario_novo');
    END IF;
    RETURN NEW;
  END $$;
  CREATE TRIGGER trg_notificar AFTER INSERT OR UPDATE ON public.formularios FOR EACH ROW EXECUTE FUNCTION public.fn_notificar();
`);

// Estado "em produção": modelos publicados com rótulos antigos, um desativado, a árvore CBMMG e um modelo de município.
const antigo = JSON.stringify([{ id: 'R1', label: 'R1 — BAIXO' }, { id: 'R4', label: 'R4 — CRÍTICO' }]);
const publicadoEm = '2026-08-21T12:00:00Z';
for (const code of [...codes, 'avaliacao_arvore_cbmmg_v1']) {
  const { rows } = await db.query(
    `INSERT INTO public.formularios ("codigoSistema", titulo, perguntas, ativo, "publicadoEm", "atualizadoEm", status, versao, classificacao, "tipoCalculo", fases)
     VALUES ($1, 'antigo', '[]', $2, $3, $3, 'publicado', 2, $4::jsonb, 'soma_total', '[]') RETURNING id`,
    [code, code !== 'risco_incendio_vegetacao_v1', publicadoEm, antigo],
  );
  await db.query(`INSERT INTO public.internal_form_versions (form_id, version, status, snapshot, reason) VALUES ($1, 2, 'publicado', '{"antigo":true}', 'Importação')`, [rows[0].id]);
}
await db.query(`INSERT INTO public.formularios ("codigoSistema", titulo, ativo, status, versao) VALUES (NULL, 'Municipal', true, 'publicado', 1)`);
await db.exec('DELETE FROM public.notificacoes');

await db.exec(sql);

const rows = (await db.query('SELECT * FROM public.formularios ORDER BY "codigoSistema" NULLS LAST')).rows;
const por = Object.fromEntries(rows.filter((r) => r.codigoSistema).map((r) => [r.codigoSistema, r]));

const estrutural = await asset('risco_estrutural_novo_v2');
const cobertura = por.risco_estrutural_novo_v2.perguntas.find((p) => p.id === 'est_q4');
assert.ok(cobertura.opcoes.some((o) => o.id === 'inexistente'), 'estrutural v2 publicado recebe Inexistente na cobertura');
assert.ok(por.risco_estrutural_novo_v2.perguntas.some((p) => p.id === 'est_q4_inexistente_classificacao_risco'));
assert.deepEqual(por.risco_estrutural_novo_v2.classificacao, estrutural.classificacao);
assert.equal(por.risco_estrutural_novo_v2.titulo, estrutural.titulo);
for (const code of codes) {
  const form = await asset(code);
  assert.deepEqual(por[code].classificacao, form.classificacao, `${code}: rótulos novos`);
  assert.deepEqual(por[code].fases, form.fases, `${code}: fases`);
  assert.equal(por[code].versao, 2, `${code}: versão não muda`);
  assert.equal(por[code].status, 'publicado');
  assert.equal(new Date(por[code].publicadoEm).toISOString(), new Date(publicadoEm).toISOString(), `${code}: publicadoEm intacto`);
}
assert.equal(por.risco_incendio_vegetacao_v1.ativo, false, 'modelo desativado continua desativado');
assert.equal(por.inspecao_bueiro_drenagem_v1.ativo, true);
assert.equal(por.avaliacao_arvore_cbmmg_v1.titulo, 'antigo', 'árvore CBMMG intacta');
assert.deepEqual(por.avaliacao_arvore_cbmmg_v1.classificacao, JSON.parse(antigo));
assert.equal(rows.find((r) => !r.codigoSistema).titulo, 'Municipal', 'modelo sem código intacto');

assert.equal((await db.query('SELECT count(*)::int AS n FROM public.notificacoes')).rows[0].n, 0, 'nenhum aviso à equipe');
const versoes = (await db.query(`SELECT v.version, v.snapshot->>'antigo' AS antigo, v.snapshot->>'codigoSistema' AS codigo FROM public.internal_form_versions v ORDER BY 3`)).rows;
assert.equal(versoes.filter((v) => v.codigo && codes.includes(v.codigo)).length, 6, 'histórico registrado para os 6');
assert.ok(versoes.filter((v) => v.antigo).length === 1, 'só a árvore mantém o instantâneo antigo');

// Rodar de novo não duplica nada nem dá erro.
await db.exec(sql);
assert.equal((await db.query('SELECT count(*)::int AS n FROM public.internal_form_versions')).rows[0].n, 7);
assert.equal((await db.query('SELECT count(*)::int AS n FROM public.notificacoes')).rows[0].n, 0);
console.log('ok - republicação: 6 modelos atualizados, sem aviso, status/ativo/versão preservados, CBMMG intacta, reaplicável');
