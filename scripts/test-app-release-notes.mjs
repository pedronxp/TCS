// Executa a migração das notas de versão em um banco PGlite descartável.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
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
  INSERT INTO public.internal_app_versions(version, status, changelog) VALUES ('1.3.16', 'development', 'antiga');
  INSERT INTO public.internal_release_settings VALUES (true, '1.3.16', '1.3.16', '1.3.16');
`);
await db.exec(await readFile(new URL('../supabase/migrations/20261226100000_app_release_notes.sql', import.meta.url), 'utf8'));

const catalog = async () => (await db.query('SELECT public.get_internal_release_catalog() AS c')).rows[0].c;
let c = await catalog();
assert.equal(c.settings.published_version, '1.3.78', 'a migração registra a 1.3.78 como publicada');
const row = c.rows.find((r) => r.version === '1.3.78');
assert.equal(row.version_code, 84);
assert.match(row.changelog, /^Novo: Excluir vistoria no app/);
assert.match(row.changelog, /Correção: O nome do técnico/);

// Um novo APK: cria a linha, mantém o histórico e não apaga notas já escritas com texto vazio.
await db.query("SELECT public.register_app_release('1.3.79', 85, 'Novo: Algo novo.', 'https://exemplo.test/app.apk', 1048576)");
c = await catalog();
assert.equal(c.settings.published_version, '1.3.79');
assert.equal(c.rows.find((r) => r.version === '1.3.79').apk_size_bytes, 1048576);
await db.query("SELECT public.register_app_release('1.3.79', 85, '', NULL, NULL)");
c = await catalog();
assert.equal(c.rows.find((r) => r.version === '1.3.79').changelog, 'Novo: Algo novo.');
assert.equal(c.rows.find((r) => r.version === '1.3.79').apk_url, 'https://exemplo.test/app.apk');

await assert.rejects(db.query("SELECT public.register_app_release('abc', 1, '', NULL, NULL)"), /invalid_version/);
await assert.rejects(db.query("SELECT public.register_app_release('1.3.80', 86, '', 'http://x/a.apk', NULL)"), /invalid_apk_url/);

// Só a conta de serviço registra versões.
await db.exec('SET ROLE authenticated');
await assert.rejects(db.query("SELECT public.register_app_release('1.3.81', 87, '', NULL, NULL)"), /permission denied/);
await db.exec('RESET ROLE; SET ROLE anon');
await assert.rejects(db.query("SELECT public.register_app_release('1.3.81', 87, '', NULL, NULL)"), /permission denied/);
await db.exec('RESET ROLE; SET ROLE service_role');
await db.query("SELECT public.register_app_release('1.3.81', 87, 'Correção: x', NULL, NULL)");
console.log('ok - notas de versão: registro pela conta de serviço, leitura no catálogo, entradas inválidas recusadas');
