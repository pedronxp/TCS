// Aplica 20261213130000_document_term_settings.sql num Postgres em memória:
// padrão seguro, quem pode alterar, senha, validação, auditoria e reaplicação.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const owner = '11111111-1111-4111-8111-111111111111';
const developer = '22222222-2222-4222-8222-222222222222';
const agent = '33333333-3333-4333-8333-333333333333';

const db = new PGlite();
const actAs = (uid, stepUp = true) => db.exec(`SELECT set_config('test.actor', '${uid}', false), set_config('test.step_up', '${stepUp}', false)`);
const rows = async () => (await db.query('SELECT * FROM public.get_document_term_settings()')).rows;
const update = (key, enabled, cpf, settings = {}, reason = 'Ajuste pedido pelo cliente') =>
  db.query('SELECT public.update_document_term_setting($1,$2,$3,$4,$5)', [key, enabled, cpf, JSON.stringify(settings), reason]);

try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE SCHEMA auth; CREATE SCHEMA private;
    CREATE TABLE auth.users(id uuid PRIMARY KEY);
    INSERT INTO auth.users VALUES ('${owner}'), ('${developer}'), ('${agent}');
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.actor', true), '')::uuid $$;
    CREATE TABLE public.internal_staff(user_id uuid, display_name text);
    INSERT INTO public.internal_staff VALUES ('${developer}', 'Dev'), ('${owner}', 'Dono');
    CREATE TABLE public.internal_access_events(actor_id uuid, actor_role text, action text, target_type text, target_id text,
      result text, reason text, metadata jsonb);
    CREATE FUNCTION private.current_internal_role(p uuid) RETURNS text LANGUAGE sql AS $$
      SELECT CASE p WHEN '${owner}'::uuid THEN 'owner' WHEN '${developer}'::uuid THEN 'developer' END $$;
    CREATE FUNCTION private.is_owner_or_developer(p uuid) RETURNS boolean LANGUAGE sql AS $$
      SELECT private.current_internal_role(p) IS NOT NULL $$;
    CREATE FUNCTION private.has_aal2() RETURNS boolean LANGUAGE sql AS $$ SELECT current_setting('test.step_up', true) = 'true' $$;
  `);
  const sql = await readFile(new URL('../supabase/migrations/20261213130000_document_term_settings.sql', import.meta.url), 'utf8');
  await db.exec(sql);

  await assert.rejects(rows(), /authentication_required/);
  await actAs(agent);
  const seeded = await rows();
  assert.deepEqual(seeded.map((row) => row.term_key), ['interdiction_term', 'inspection_report', 'technical_report', 'acknowledgement_receipt']);
  assert.ok(seeded.every((row) => row.enabled && !row.require_cpf));

  await assert.rejects(update('interdiction_term', true, true), /document_terms_not_allowed/);
  await actAs(developer, false);
  await assert.rejects(update('interdiction_term', true, true), /aal2_required/);
  await actAs(developer);
  await assert.rejects(update('interdiction_term', true, true, {}, 'curto'), /reason_required/);
  await assert.rejects(update('technical_report', true, true), /invalid_document_term_setting/);
  await assert.rejects(update('technical_report', true, false, { require_witness: true }), /invalid_document_term_setting/);
  await assert.rejects(update('technical_report', true, false, { default_layout: 'outro' }), /invalid_document_term_setting/);
  await assert.rejects(update('interdiction_term', true, false, { require_agent_signature: 'sim' }), /invalid_document_term_setting/);
  await assert.rejects(update('nao_existe', true, false), /document_term_not_found/);

  await update('interdiction_term', true, true, { require_agent_signature: true, legal_text: 'Lei 12.608/2012' });
  await actAs(owner);
  await assert.rejects(update('technical_report', true, false, { title: 'x' }), /invalid_document_term_setting/);
  await update('technical_report', false, false, { default_layout: 'ficha', title: 'Laudo da Defesa Civil' });
  await db.exec(sql); // reaplicar não desfaz a configuração
  const after = Object.fromEntries((await rows()).map((row) => [row.term_key, row]));
  assert.equal(after.interdiction_term.require_cpf, true);
  assert.equal(after.technical_report.enabled, false);
  assert.equal(after.technical_report.title, 'Laudo da Defesa Civil');
  assert.deepEqual(after.technical_report.settings, { default_layout: 'ficha' });
  assert.equal(after.technical_report.version, 2);
  assert.equal(after.technical_report.updated_by_name, 'Dono');
  const history = (await db.query(`SELECT * FROM public.get_document_term_history('interdiction_term')`)).rows;
  assert.equal(history.length, 1);
  assert.equal(history[0].changed_by_name, 'Dev');
  assert.equal(history[0].previous.require_cpf, false);
  assert.equal(history[0].current.require_cpf, true);
  await actAs(agent);
  assert.equal((await rows())[0].updated_by_name, null);
  await assert.rejects(db.query(`SELECT * FROM public.get_document_term_history('interdiction_term')`), /document_terms_not_allowed/);
  const audit = (await db.query('SELECT actor_role, target_id FROM public.internal_access_events ORDER BY target_id')).rows;
  assert.deepEqual(audit, [{ actor_role: 'developer', target_id: 'interdiction_term' }, { actor_role: 'owner', target_id: 'technical_report' }]);
  assert.equal((await db.query(`SELECT has_table_privilege('authenticated','public.document_term_settings','SELECT') AS ok`)).rows[0].ok, false);

  console.log('document term settings: ok');
} finally {
  await db.close();
}
