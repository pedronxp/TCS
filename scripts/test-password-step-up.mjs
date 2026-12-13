// Aplica 20261212110000_password_step_up_replaces_mfa.sql num Postgres em memória:
// a senha confirmada vale para qualquer usuário sobre a própria conta, só na
// sessão atual, e não concede permissão.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const admin = '11111111-1111-4111-8111-111111111111';
const owner = '22222222-2222-4222-8222-222222222222';
const session = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const otherSession = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const db = new PGlite({ extensions: { pgcrypto } });
const actAs = (uid, sessionId) => db.exec(`SELECT set_config('test.actor', '${uid}', false), set_config('test.session', '${sessionId}', false)`);
const value = async (sql, params) => Object.values((await db.query(sql, params)).rows[0])[0];

try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE SCHEMA auth; CREATE SCHEMA private; CREATE SCHEMA extensions;
    CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
    CREATE TABLE auth.users(id uuid PRIMARY KEY, encrypted_password text);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.actor', true), '')::uuid $$;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_object('session_id', current_setting('test.session', true)) $$;
    CREATE TABLE public.internal_staff(user_id uuid, role text, status text);
    CREATE TABLE public.owner_admins(user_id uuid, active boolean);
    INSERT INTO auth.users VALUES
      ('${admin}', extensions.crypt('senha-do-admin', extensions.gen_salt('bf'))),
      ('${owner}', extensions.crypt('senha-do-dono', extensions.gen_salt('bf')));
    INSERT INTO public.internal_staff VALUES ('${owner}', 'owner', 'active');
  `);
  const sql = await readFile(new URL('../supabase/migrations/20261212110000_password_step_up_replaces_mfa.sql', import.meta.url), 'utf8');
  await db.exec(sql);
  await db.exec(sql); // idempotente

  // Admin municipal (fora da equipe interna) confirma a PRÓPRIA senha.
  await actAs(admin, session);
  assert.equal(await value('SELECT private.has_aal2()'), false);
  assert.equal((await value('SELECT public.confirm_sensitive_action($1)', ['senha-do-dono'])).error, 'invalid_password');
  assert.equal(await value('SELECT private.has_aal2()'), false);
  assert.equal((await value('SELECT public.confirm_sensitive_action($1)', ['senha-do-admin'])).ok, true);
  assert.equal(await value('SELECT private.has_aal2()'), true);
  // Não vira owner/developer por isso, nem leva a liberação para outra sessão ou conta.
  assert.equal(await value(`SELECT private.is_owner_or_developer('${admin}')`), false);
  await actAs(admin, otherSession);
  assert.equal(await value('SELECT private.has_aal2()'), false);
  await actAs(owner, session);
  assert.equal(await value('SELECT private.has_aal2()'), false);

  // Cinco erros travam a conta por 15 minutos.
  for (let attempt = 0; attempt < 5; attempt += 1) await value('SELECT public.confirm_sensitive_action($1)', ['errada']);
  assert.equal((await value('SELECT public.confirm_sensitive_action($1)', ['senha-do-dono'])).error, 'too_many_attempts');

  console.log('password step-up: ok');
} finally {
  await db.close();
}
