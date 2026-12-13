// Aplica 20261213150000_internal_reset_password_scope.sql num Postgres em memória.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const id = (n) => `${n}0000000-0000-4000-8000-000000000000`;
const [owner, developer, support, auditor, client] = [1, 2, 3, 4, 5].map(id);

const db = new PGlite();
const actAs = (uid, stepUp = true) => db.exec(`SELECT set_config('test.actor', '${uid}', false), set_config('test.step_up', '${stepUp}', false)`);
const reset = (target, reason = 'Pedido do próprio usuário') =>
  db.query('SELECT public.internal_reset_password($1, $2, $3)', [target, 'senha-nova-123', reason]);
const sql = await readFile(new URL('../supabase/migrations/20261213150000_internal_reset_password_scope.sql', import.meta.url), 'utf8');

try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE SCHEMA auth; CREATE SCHEMA private; CREATE SCHEMA extensions;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.actor', true), '')::uuid $$;
    CREATE FUNCTION extensions.gen_salt(text) RETURNS text LANGUAGE sql AS $$ SELECT 'salt' $$;
    CREATE FUNCTION extensions.crypt(text, text) RETURNS text LANGUAGE sql AS $$ SELECT 'hash:' || $1 $$;
    CREATE TABLE auth.users(id uuid PRIMARY KEY, encrypted_password text, updated_at timestamptz);
    CREATE TABLE public.internal_staff(user_id uuid, role text, status text);
    CREATE TABLE public.owner_admins(user_id uuid, active boolean);
    CREATE TABLE public.internal_access_events(actor_id uuid, actor_role text, action text, target_type text, target_id text,
      result text, reason text, metadata jsonb);
    CREATE FUNCTION private.current_internal_role(p uuid) RETURNS text LANGUAGE sql AS $$
      SELECT role FROM public.internal_staff WHERE user_id = p AND status = 'active' $$;
    CREATE FUNCTION private.has_aal2() RETURNS boolean LANGUAGE sql AS $$ SELECT current_setting('test.step_up', true) = 'true' $$;
    INSERT INTO auth.users(id) VALUES ('${owner}'), ('${developer}'), ('${support}'), ('${auditor}'), ('${client}');
    INSERT INTO public.internal_staff VALUES ('${owner}', 'owner', 'active'), ('${developer}', 'developer', 'active'),
      ('${support}', 'support', 'active'), ('${auditor}', 'auditor', 'active');
    INSERT INTO public.owner_admins VALUES ('${owner}', true);
  `);
  await assert.rejects(db.exec(sql), /aplique antes 20261212110000/);
  await db.exec('CREATE TABLE private.password_confirmations(user_id uuid)');
  await db.exec(sql);
  await db.exec(sql);

  for (const actor of [support, auditor, client]) {
    await actAs(actor);
    await assert.rejects(reset(client), /insufficient_permissions/);
  }
  await actAs(owner, false);
  await assert.rejects(reset(client), /aal2_required/);
  await actAs(developer);
  for (const target of [owner, developer, support]) await assert.rejects(reset(target), /target_not_allowed/);
  await assert.rejects(reset(client, 'curto'), /reason_required/);
  await reset(client);
  await actAs(owner);
  await assert.rejects(reset(owner), /target_not_allowed/);
  await reset(developer);

  const events = (await db.query('SELECT actor_role, target_id, reason FROM public.internal_access_events')).rows;
  assert.deepEqual(events.map((event) => [event.actor_role, event.target_id]), [['developer', client], ['owner', developer]]);
  assert.equal((await db.query('SELECT encrypted_password AS p FROM auth.users WHERE id = $1', [client])).rows[0].p, 'hash:senha-nova-123');
  assert.equal((await db.query(`SELECT has_function_privilege('anon', 'public.internal_reset_password(uuid,text,text)', 'EXECUTE') AS p`)).rows[0].p, false);
  console.log('internal reset password: ok');
} finally {
  await db.close();
}
