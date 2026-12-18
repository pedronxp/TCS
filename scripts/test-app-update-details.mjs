// Executa a migração das novidades no aplicativo em um banco PGlite descartável.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const migration = (name) => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8');
await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
  CREATE SCHEMA private;
  CREATE FUNCTION private.has_internal_permission(text) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
  GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
  CREATE TABLE public.technical_events (app_version text);
  CREATE TABLE public.internal_app_versions (
    version text PRIMARY KEY, status text NOT NULL, changelog text NOT NULL DEFAULT '',
    created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
    published_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.internal_release_settings (
    singleton boolean PRIMARY KEY DEFAULT true, published_version text NOT NULL,
    minimum_version text NOT NULL, development_version text NOT NULL, updated_by uuid,
    updated_at timestamptz NOT NULL DEFAULT now());
  INSERT INTO public.internal_release_settings VALUES (true, '1.3.16', '1.3.16', '1.3.16');
`);
await db.exec(await migration('20260527_app_update_config.sql'));
await db.exec('GRANT ALL ON public.app_update_config TO service_role;');
await db.exec(await migration('20261226100000_app_release_notes.sql'));

// Situação de produção: 1.3.80 publicada como obrigatória.
const offer = (version, code) => db.query(
  'UPDATE public.app_update_config SET latest_version = $1, latest_version_code = $2, min_required_version_code = $2, mandatory = true', [version, code]);
const register = (version, code, notes, size) => db.query(
  'SELECT public.register_app_release($1, $2, $3, $4, $5)', [version, code, notes, 'https://exemplo.test/app.apk', size]);
await offer('1.3.80', 86);
await register('1.3.80', 86, 'Correção: Mapa abre.', 86000000);

const sql = await migration('20261229100000_app_update_details.sql');
await db.exec(sql);
await db.exec(sql); // pode ser repetida

// Lê como o aplicativo antes do login.
const asAgent = async () => {
  await db.exec('SET ROLE anon');
  try { return (await db.query("SELECT * FROM public.app_update_config WHERE platform = 'android'")).rows[0]; } finally { await db.exec('RESET ROLE'); }
};
let row = await asAgent();
assert.equal(row.release_notes, 'Correção: Mapa abre.', 'preenche a versão já publicada');
assert.equal(Number(row.apk_size_bytes), 86000000);
assert.equal(row.details_version_code, 86);
assert.equal(row.mandatory, true, 'a regra obrigatória não muda');
assert.equal(row.min_required_version_code, 86);

// Publicação seguinte, na ordem e com a conta do workflow.
await db.exec('SET ROLE service_role');
await offer('1.3.81', 87);
await db.exec('RESET ROLE');
row = await asAgent();
assert.notEqual(row.details_version_code, row.latest_version_code, 'entre os passos, as novidades são da versão anterior e o app as ignora');
await db.exec('SET ROLE service_role');
await register('1.3.81', 87, 'Novo: Aviso de atualização.', 87000000);
await db.exec('RESET ROLE');
row = await asAgent();
assert.equal(row.details_version_code, 87);
assert.equal(row.release_notes, 'Novo: Aviso de atualização.');

// Corrigir o texto de uma versão antiga não troca as novidades da atual.
await register('1.3.80', 86, 'Correção: Texto revisto.', 1);
assert.equal((await asAgent()).release_notes, 'Novo: Aviso de atualização.');

// Ninguém além do serviço escreve, e o esquema private continua fechado.
for (const role of ['anon', 'authenticated']) {
  await db.exec(`SET ROLE ${role}`);
  await assert.rejects(db.query("UPDATE public.app_update_config SET release_notes = 'x'"), /permission denied/);
  await db.exec('RESET ROLE');
  const { rows } = await db.query("SELECT has_schema_privilege($1, 'private', 'USAGE') AS usage, has_function_privilege($1, 'private.sync_app_update_details()', 'EXECUTE') AS run", [role]);
  assert.deepEqual(rows[0], { usage: false, run: false });
}
console.log('ok - novidades no aplicativo: leitura pública, só da versão oferecida, regra obrigatória intacta');
