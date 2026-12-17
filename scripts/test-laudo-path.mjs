// Aplica 20261224100000_laudo_path_without_accents.sql num Postgres em memória (PGlite).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const [agent, other, id] = [1, 2, 3].map((n) => `${n}0000000-0000-4000-8000-000000000000`);
const db = new PGlite();
const finalize = (path) => db.query('SELECT public.finalize_inspection_laudo_generation($1, $2) AS r', [id, path]);
try {
  await db.exec(`
    CREATE SCHEMA auth; CREATE SCHEMA storage; CREATE SCHEMA vistorias_ativas;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.actor', true), '')::uuid $$;
    CREATE TABLE storage.objects(bucket_id text, name text);
    CREATE TABLE public.users(uid uuid, role text, municipio text, "isApproved" boolean);
    CREATE TABLE public.vistorias(id uuid, "agenteUid" text, status text, municipio text, municipio_agente text, laudo_url text, laudo_gerado_em timestamptz, storage_location text);
    CREATE VIEW vistorias_ativas.vistorias AS SELECT * FROM public.vistorias;
    INSERT INTO public.users VALUES ('${agent}', 'agent', NULL, true);
    INSERT INTO public.vistorias VALUES ('${id}', '${agent}', 'concluida', 'Dona Eusébia', NULL, NULL);
    SELECT set_config('test.actor', '${agent}', false);
  `);
  await db.exec(await readFile(new URL('../supabase/migrations/20261224100000_laudo_path_without_accents.sql', import.meta.url), 'utf8'));
  const path = `users/${agent}/Dona Eusebia/${id}.pdf`;
  await assert.rejects(finalize(path), /document_file_missing/);
  await db.query(`INSERT INTO storage.objects VALUES ('laudos', $1)`, [path]);
  assert.equal((await finalize(path)).rows[0].r.document_status, 'available');
  assert.equal((await db.query('SELECT laudo_url u FROM public.vistorias')).rows[0].u, `laudos:${path}`);
  for (const bad of [null, '', `users/${other}/Dona Eusebia/${id}.pdf`, `users/${agent}/a/b/${id}.pdf`, `users/${agent}/../${id}.pdf`, `users/${agent}/Dona Eusebia/${other}.pdf`]) {
    await assert.rejects(finalize(bad), /invalid_storage_path/, String(bad));
  }
  await db.exec(`SELECT set_config('test.actor', '${other}', false)`);
  await assert.rejects(finalize(path), /not_allowed/);
  console.log('laudo path: ok');
} finally { await db.close(); }
