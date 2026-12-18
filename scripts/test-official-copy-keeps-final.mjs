// Aplica 20261227100000_official_copy_keeps_final.sql num Postgres em memória (PGlite).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const [agent, id] = [1, 3].map((n) => `${n}0000000-0000-4000-8000-000000000000`);
const db = new PGlite();
const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const path = (folder) => `users/${agent}/${folder}/${id}.pdf`;
const upload = (folder, size) => db.query(`INSERT INTO storage.objects VALUES ('laudos', $1, jsonb_build_object('size', $2::int), clock_timestamp())`, [path(folder), size]);
const finalize = async (folder) => (await db.query('SELECT public.finalize_inspection_laudo_generation($1, $2) AS r', [id, path(folder)])).rows[0].r;
const official = async () => (await db.query('SELECT laudo_url AS u FROM public.vistorias')).rows[0].u;
// Como register_generated_document: insere e só depois grava a situação.
const register = async (n, size, status, { training = false, type = 'report' } = {}) => {
  await db.query(`INSERT INTO public.generated_documents(id, vistoria_id, document_type, content_snapshot, byte_size, training_mode, created_by)
    VALUES ($1, $2, $3, jsonb_build_object('payload', jsonb_build_object('documentStatus', $4::text)), $5, $6, $7)`, [n, id, type, status, size, training, agent]);
  await db.query('UPDATE public.generated_documents SET issuance_status = $2 WHERE id = $1', [n, status]);
};
try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE SCHEMA auth; CREATE SCHEMA storage; CREATE SCHEMA private; CREATE SCHEMA vistorias_ativas;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT '${agent}'::uuid $$;
    CREATE TABLE storage.objects(bucket_id text, name text, metadata jsonb, updated_at timestamptz);
    CREATE TABLE public.users(uid uuid, role text, municipio text, "isApproved" boolean);
    CREATE TABLE public.vistorias(id uuid, "agenteUid" text, status text, municipio text, municipio_agente text, laudo_url text, laudo_gerado_em timestamptz, storage_location text);
    CREATE VIEW vistorias_ativas.vistorias AS SELECT * FROM public.vistorias;
    CREATE TABLE public.generated_documents(id int, vistoria_id uuid, document_type text, content_snapshot jsonb, byte_size bigint,
      training_mode boolean, created_by uuid, status text DEFAULT 'available', issuance_status text DEFAULT 'legacy');
    INSERT INTO public.users VALUES ('${agent}', 'agent', NULL, true);
    INSERT INTO public.vistorias VALUES ('${id}', '${agent}', 'concluida', 'Serra Azul', NULL, NULL);
  `);
  await db.exec(await read('supabase/migrations/20261224100000_laudo_path_without_accents.sql'));
  const before = (await db.query(`SELECT prosrc FROM pg_proc WHERE proname = 'finalize_inspection_laudo_generation'`)).rows[0].prosrc;
  const migration = await read('supabase/migrations/20261227100000_official_copy_keeps_final.sql');
  await db.exec(migration);
  await db.exec(migration); // reaplicável

  // Sem final, a preliminar continua sendo a cópia oficial. Treino e Termo finais não contam.
  await register(1, 100, 'preliminary');
  await register(2, 900, 'final', { training: true });
  await register(3, 901, 'final', { type: 'interdiction_term' });
  await upload('A', 100);
  assert.equal((await finalize('A')).kept_final, undefined);
  assert.equal(await official(), `laudos:${path('A')}`);

  // Final registrada e enviada assume o lugar.
  await register(4, 200, 'final');
  await upload('B', 200);
  await finalize('B');
  assert.equal(await official(), `laudos:${path('B')}`);

  // Preliminar depois da final, registrada ou não: mantém a final, sem erro.
  await register(5, 300, 'preliminary');
  await upload('C', 300);
  await upload('D', 301);
  for (const folder of ['C', 'D']) {
    const result = await finalize(folder);
    assert.equal(result.kept_final, true);
    assert.equal(result.path, path('B'));
    assert.equal(await official(), `laudos:${path('B')}`);
  }

  // Nova final enviada antes do registro: assume quando o registro chega.
  await upload('E', 400);
  assert.equal((await finalize('E')).kept_final, true);
  await db.exec(`UPDATE public.generated_documents SET status = 'superseded' WHERE id = 4`);
  await register(6, 400, 'final');
  assert.equal(await official(), `laudos:${path('E')}`);
  // E a final substituída não volta.
  assert.equal((await finalize('B')).kept_final, true);
  assert.equal(await official(), `laudos:${path('E')}`);

  await db.exec(await read('scripts/rollback-official-copy-keeps-final.sql'));
  assert.equal((await db.query(`SELECT prosrc FROM pg_proc WHERE proname = 'finalize_inspection_laudo_generation'`)).rows[0].prosrc, before);
  assert.equal((await db.query(`SELECT count(*)::int n FROM pg_proc WHERE proname IN ('inspection_has_final_laudo', 'is_final_laudo_file', 'point_official_copy_to_final')`)).rows[0].n, 0);
  console.log('official copy keeps final: ok');
} finally { await db.close(); }
