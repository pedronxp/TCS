// Aplica 20261213140000_organization_protocol_codes.sql num Postgres em memória:
// códigos, piso da numeração, contas individuais e troca de código só por owner.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const owner = '11111111-1111-4111-8111-111111111111';
const developer = '22222222-2222-4222-8222-222222222222';
const cat = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const uba = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const op = () => crypto.randomUUID();

const db = new PGlite();
const one = async (sql, params) => Object.values((await db.query(sql, params)).rows[0])[0];
const actAs = (uid, stepUp = true) => db.exec(`SELECT set_config('test.actor', '${uid}', false), set_config('test.step_up', '${stepUp}', false)`);
const activeCode = (org) => one('SELECT code FROM public.protocol_series WHERE organization_id = $1 AND active', [org]);
// O mesmo upsert que a finalização da vistoria faz.
const nextSeq = (org) => one(`
  INSERT INTO public.protocol_counters(organization_id, protocol_series_id, protocol_year, last_seq)
  SELECT organization_id, id, 2026, 1 FROM public.protocol_series WHERE organization_id = $1 AND active
  ON CONFLICT (organization_id, protocol_series_id, protocol_year)
  DO UPDATE SET last_seq = public.protocol_counters.last_seq + 1 RETURNING last_seq::int`, [org]);
const nextIndividual = (user) => one(`
  INSERT INTO public.individual_protocol_counters(user_id, protocol_year, last_seq) VALUES ($1, 2026, 1)
  ON CONFLICT (user_id, protocol_year) DO UPDATE SET last_seq = public.individual_protocol_counters.last_seq + 1
  RETURNING last_seq::int`, [user]);
const rotate = (org, code) => db.query('SELECT public.rotate_internal_protocol_series($1,$2,$3,$4)', [org, code, 'Ajuste de cadastro', op()]);

try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE SCHEMA auth; CREATE SCHEMA private;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.actor', true), '')::uuid $$;
    CREATE TABLE public.organizations(id uuid PRIMARY KEY, display_name text, municipality_name text, created_at timestamptz DEFAULT now());
    CREATE TABLE public.protocol_series(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL,
      code text NOT NULL UNIQUE, active boolean NOT NULL DEFAULT true, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
    CREATE UNIQUE INDEX protocol_series_one_active_per_organization ON public.protocol_series(organization_id) WHERE active;
    CREATE TABLE public.protocol_counters(organization_id uuid, protocol_series_id uuid, protocol_year int, last_seq bigint,
      PRIMARY KEY (organization_id, protocol_series_id, protocol_year));
    CREATE TABLE public.individual_protocol_counters(user_id uuid, protocol_year int, last_seq bigint, PRIMARY KEY (user_id, protocol_year));
    CREATE TABLE public.vistorias(protocolo text UNIQUE);
    CREATE TABLE public.protocol_allocation_events(protocol text);
    CREATE TABLE public.individual_protocol_allocation_events(protocol text);
    CREATE TABLE public.internal_operations(operation_id uuid, actor_id uuid, action text, request_hash text,
      status text, result jsonb, completed_at timestamptz);
    CREATE TABLE public.internal_access_events(actor_id uuid, actor_role text, action text, target_type text, target_id text,
      result text, reason text, metadata jsonb);
    CREATE FUNCTION private.current_internal_role(p uuid) RETURNS text LANGUAGE sql AS $$
      SELECT CASE p WHEN '${owner}'::uuid THEN 'owner' WHEN '${developer}'::uuid THEN 'developer' END $$;
    CREATE FUNCTION private.has_aal2() RETURNS boolean LANGUAGE sql AS $$ SELECT current_setting('test.step_up', true) = 'true' $$;
    CREATE FUNCTION private.create_default_protocol_series() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;
    CREATE TRIGGER organizations_create_default_protocol_series AFTER INSERT ON public.organizations
      FOR EACH ROW EXECUTE FUNCTION private.create_default_protocol_series();

    INSERT INTO public.organizations(id, display_name, municipality_name) VALUES
      ('${cat}', 'Prefeitura de Cataguases', 'Cataguases'), ('${uba}', 'Defesa Civil', 'Ubá');
    INSERT INTO public.protocol_series(organization_id, code) VALUES ('${cat}', 'ORG-A1BEEA6D901F');
    INSERT INTO public.vistorias VALUES ('TCS-CAT-2026-00040'), ('TCS-CATAGUASES-2026-000001'), ('TCS-UBÁ-2026-00007'),
      ('TCS-IND-2026-000003'), ('TCS-CAT-2025-000900');
  `);
  const sql = await readFile(new URL('../supabase/migrations/20261213140000_organization_protocol_codes.sql', import.meta.url), 'utf8');
  await db.exec(sql);

  assert.equal(await activeCode(cat), 'CAT');
  assert.equal(await activeCode(uba), 'UBA');
  // Continua do maior número já emitido para o código/ano, sem olhar os outros.
  assert.equal(await nextSeq(cat), 41);
  assert.equal(await nextSeq(cat), 42);
  assert.equal(await nextSeq(uba), 1);
  // Contas individuais: sequência única entre usuários.
  assert.equal(await nextIndividual(owner), 4);
  await db.exec(`INSERT INTO public.vistorias VALUES ('TCS-IND-2026-000004')`);
  assert.equal(await nextIndividual(developer), 5);

  // Organização nova nasce com letras, sem id técnico e sem repetir código.
  const other = op();
  await db.query('INSERT INTO public.organizations(id, display_name, municipality_name) VALUES ($1, $2, $3)', [other, 'Catas Altas', 'Catas Altas']);
  assert.equal(await activeCode(other), 'CATA');
  await assert.rejects(db.query(`INSERT INTO public.protocol_series(organization_id, code, active) VALUES ($1, 'CAT-2027', false)`, [other]), /invalid_protocol_series_code/);

  await actAs(developer);
  await assert.rejects(rotate(uba, 'UBAX'), /protocol_series_rotation_not_allowed/);
  await actAs(owner, false);
  await assert.rejects(rotate(uba, 'UBAX'), /aal2_required/);
  await actAs(owner);
  for (const invalid of ['AB', 'ABCDEF', 'IND', 'UB1']) await assert.rejects(rotate(uba, invalid), /invalid_protocol_series_code/);
  await assert.rejects(rotate(uba, 'CAT'), /protocol_code_in_use/);
  await rotate(cat, 'CTG');
  assert.equal(await nextSeq(cat), 1);
  await rotate(cat, 'cat'); // volta ao código antigo: continua a numeração
  assert.equal(await activeCode(cat), 'CAT');
  assert.equal(await nextSeq(cat), 43);

  await db.exec(sql); // reaplicar não troca códigos
  assert.equal(await activeCode(cat), 'CAT');
  assert.equal(await activeCode(uba), 'UBA');
  assert.equal(await one(`SELECT count(*)::int FROM public.vistorias WHERE protocolo = 'TCS-CAT-2026-00040'`), 1);

  console.log('organization protocol codes: ok');
} finally {
  await db.close();
}
