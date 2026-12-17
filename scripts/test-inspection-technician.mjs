// Aplica 20261223100000_inspection_technician.sql num Postgres em memória (PGlite),
// com o mínimo do esquema: permissões, histórico, volta ao nome original e reversão.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const read = async (path) => (await readFile(new URL(path, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const [owner, admin, agent, colleague, outsider] = [1, 2, 3, 4, 5].map((n) => `${n}0000000-0000-4000-8000-000000000000`);
const org = 'a0000000-0000-4000-8000-000000000001';
const [inOrg, archived] = [1, 2].map((n) => `b0000000-0000-4000-8000-00000000000${n}`);
const db = new PGlite();
const actAs = (uid) => db.exec(`RESET ROLE; SELECT set_config('test.actor', '${uid}', false); SET ROLE authenticated`);
const value = async (sql) => Object.values((await db.query(sql)).rows[0])[0];
const set = (name, role = 'NULL', id = inOrg) => `SELECT public.set_inspection_technician('${id}', ${name}, ${role})`;
const get = `SELECT public.get_inspection_technician('${inOrg}')`;

try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth; CREATE SCHEMA private; CREATE SCHEMA vistorias_ativas;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.actor', true), '')::uuid $$;
    CREATE TABLE public.users(uid uuid PRIMARY KEY, name text);
    CREATE TABLE public.members(user_id uuid, role text);
    CREATE TABLE public.vistorias(id uuid PRIMARY KEY, organization_id uuid, "agenteUid" text, "agenteNome" text, owner_archived_at timestamptz, deleted_at timestamptz);
    CREATE VIEW vistorias_ativas.vistorias AS SELECT * FROM public.vistorias WHERE deleted_at IS NULL;
    CREATE FUNCTION private.is_local_test_account() RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
    CREATE FUNCTION private.is_owner_admin(p uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT NULL::boolean $$;
    CREATE FUNCTION private.is_active_internal_owner() RETURNS boolean LANGUAGE sql AS $$ SELECT auth.uid() = '${owner}' $$;
    CREATE FUNCTION private.current_organization_id(p uuid) RETURNS uuid LANGUAGE sql AS $$ SELECT '${org}'::uuid FROM public.members WHERE user_id = p $$;
    CREATE FUNCTION private.organization_role(o uuid, p uuid) RETURNS text LANGUAGE sql AS $$ SELECT role FROM public.members WHERE user_id = p $$;
    CREATE FUNCTION private.can_access_document_scope(o uuid, a uuid) RETURNS boolean LANGUAGE sql AS $$
      SELECT a = auth.uid() OR o = private.current_organization_id(auth.uid()) OR private.is_active_internal_owner() $$;
    CREATE FUNCTION public.get_inspection_media_status(p uuid) RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;
    CREATE FUNCTION private.get_internal_protocol_inspection_before_media(p uuid) RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_object('id', p) $$;
    CREATE FUNCTION public.portal_get_inspection(p_inspection_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $$
      DECLARE v_inspection public.vistorias; BEGIN
        SELECT * INTO v_inspection FROM vistorias_ativas.vistorias WHERE id = p_inspection_id;
        RETURN jsonb_build_object(
    'agent_name', v_inspection."agenteNome",
    'id', v_inspection.id); END $$;
    INSERT INTO public.users VALUES ('${agent}', 'Agente Exemplo'), ('${admin}', 'Gestora Exemplo');
    INSERT INTO public.members VALUES ('${admin}', 'admin'), ('${agent}', 'agent'), ('${colleague}', 'agent');
    INSERT INTO public.vistorias VALUES ('${inOrg}', '${org}', '${agent}', 'Agente Exemplo', NULL, NULL), ('${archived}', '${org}', '${agent}', 'Agente Exemplo', now(), NULL);
  `);
  const sql = await read('../supabase/migrations/20261223100000_inspection_technician.sql');
  await db.exec(sql);
  await db.exec(sql); // reaplicável

  await actAs(agent);
  assert.equal(await value(get), null);
  let saved = await value(set(`'  Técnico   Exemplo '`, `'Coordenador'`));
  assert.equal(saved.name, 'Técnico Exemplo');
  assert.equal(saved.role, 'Coordenador');
  assert.equal(saved.changed_by_name, 'Agente Exemplo');
  await value(set(`'Técnico Exemplo'`, `'Coordenador'`)); // sem mudança, sem linha nova
  await assert.rejects(db.exec(set(`'ab'`)), /invalid_technician/);
  await assert.rejects(db.exec(set(`'Outro Nome'`, 'NULL', archived)), /read_only/);
  await assert.rejects(db.exec('SELECT * FROM public.inspection_technicians'), /permission denied/);

  // Colega da organização lê, mas não troca; gente de fora nem lê.
  await actAs(colleague);
  assert.equal((await value(get)).name, 'Técnico Exemplo');
  await assert.rejects(db.exec(set(`'Outro Nome'`)), /scope_denied/);
  await actAs(outsider);
  await assert.rejects(db.exec(get), /scope_denied/);
  await assert.rejects(db.exec(set(`'Outro Nome'`)), /scope_denied/);

  await actAs(admin);
  assert.equal((await value(set(`'Outra Técnica'`))).role, null);
  assert.equal((await value(`SELECT public.portal_get_inspection('${inOrg}')`)).technician_name, 'Outra Técnica');
  await actAs(owner);
  assert.equal((await value(`SELECT public.get_internal_protocol_inspection('${inOrg}')`)).technician.name, 'Outra Técnica');
  // O nome de quem registrou desfaz a troca, e o cargo pode ficar.
  saved = await value(set(`'AGENTE EXEMPLO'`, `'Agente'`));
  assert.deepEqual([saved.name, saved.role], [null, 'Agente']);
  assert.equal(await value(set('NULL')), null);

  await db.exec('RESET ROLE');
  assert.equal(Number(await value('SELECT count(*) FROM public.inspection_technicians')), 4);
  assert.equal(await value(`SELECT "agenteNome" FROM public.vistorias WHERE id = '${inOrg}'`), 'Agente Exemplo');
  await db.exec(await read('./rollback-inspection-technician.sql'));
  assert.equal('technician_name' in await value(`SELECT public.portal_get_inspection('${inOrg}')`), false);
  console.log('inspection technician: ok');
} finally {
  await db.close();
}
