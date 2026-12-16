// Executa a migração em um banco PGlite descartável.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated;
  CREATE SCHEMA auth;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
  GRANT USAGE ON SCHEMA auth TO authenticated;
  CREATE TABLE public.formularios (id uuid PRIMARY KEY, "codigoSistema" text, ativo boolean);
  ALTER TABLE public.formularios ENABLE ROW LEVEL SECURITY;
  INSERT INTO public.formularios VALUES
    ('11111111-1111-1111-1111-111111111111', 'risco_inundacao_v1', false),
    ('22222222-2222-2222-2222-222222222222', NULL, true);
`);
await db.exec(await readFile(new URL('../supabase/migrations/20261220100000_form_system_codes.sql', import.meta.url), 'utf8'));

const ids = "ARRAY['11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222','nao-e-uuid']";
const call = () => db.query(`SELECT * FROM public.form_system_codes(${ids})`);

await db.exec('SET ROLE authenticated');
assert.equal((await call()).rows.length, 0, 'sem usuário não devolve nada');
await db.exec("SET test.uid = '33333333-3333-3333-3333-333333333333'");
assert.deepEqual((await call()).rows, [{ id: '11111111-1111-1111-1111-111111111111', codigo: 'risco_inundacao_v1' }]);
await db.exec('RESET ROLE; SET ROLE anon');
await assert.rejects(call(), /permission denied/);
console.log('ok - código do formulário: só autenticado, só o código, inativo incluído');
