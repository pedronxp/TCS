// Aplica 20261213100000_console_account_links.sql num Postgres em memória (PGlite),
// com o mínimo do esquema, e exercita as regras de vínculo.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const read = async (name) => (await readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const between = (sql, start, end) => {
  const from = sql.indexOf(start);
  assert.notEqual(from, -1, `trecho não encontrado: ${start}`);
  return sql.slice(from, sql.indexOf(end, from) + end.length);
};

const owner = '11111111-1111-4111-8111-111111111111';
const developer = '22222222-2222-4222-8222-222222222222';
const member = '33333333-3333-4333-8333-333333333333';
const individual = '44444444-4444-4444-8444-444444444444';
const org = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const op = () => crypto.randomUUID();

const db = new PGlite();
const actAs = (uid, stepUp = true) => db.exec(`SELECT set_config('test.actor', '${uid}', false), set_config('test.step_up', '${stepUp}', false)`);
const json = async (sql, params) => Object.values((await db.query(sql, params)).rows[0])[0];

try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE SCHEMA auth; CREATE SCHEMA private;
    CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, created_at timestamptz DEFAULT now(), last_sign_in_at timestamptz);
    CREATE TABLE auth.sessions(user_id uuid);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.actor', true), '')::uuid $$;
    CREATE TABLE public.users(uid uuid PRIMARY KEY, name text, username text, email text, role text, "isApproved" boolean,
      municipio text, phone text, organization_id uuid, "createdAt" timestamptz DEFAULT now());
    CREATE TABLE public.internal_staff(user_id uuid, role text, status text);
    CREATE TABLE public.organizations(id uuid PRIMARY KEY, display_name text, municipality_name text, status text);
    CREATE TABLE public.organization_members(organization_id uuid, user_id uuid, role text, status text,
      joined_at timestamptz, updated_at timestamptz DEFAULT now(), PRIMARY KEY (organization_id, user_id));
    CREATE TABLE public.plans(id uuid PRIMARY KEY, name text);
    CREATE TABLE public.subscriptions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, plan_id uuid, status text,
      trial_ends_at timestamptz, current_period_end timestamptz, grace_ends_at timestamptz, created_at timestamptz DEFAULT now());
    CREATE TABLE public.vistorias(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "agenteUid" text, organization_id uuid,
      municipio text, endereco text, protocolo text, "dataVistoria" timestamptz, "criadoEm" timestamptz DEFAULT now(), owner_archived_at timestamptz);
    CREATE TABLE public.revisoes_qe(vistoria_id uuid, organization_id uuid);
    CREATE TABLE public.active_sessions(user_id uuid, status text, ended_at timestamptz, ended_by uuid, end_reason text);
    CREATE TABLE private.customer_affiliation_states(user_id uuid PRIMARY KEY, state text, updated_at timestamptz);
    CREATE TABLE public.subscription_audit_events(organization_id uuid, actor_id uuid, event_type text, entity_type text, entity_id text, metadata jsonb);
    CREATE TABLE public.internal_operations(operation_id uuid, actor_id uuid, action text, request_hash text,
      status text DEFAULT 'processing', result jsonb, completed_at timestamptz, UNIQUE(actor_id, operation_id));
    CREATE TABLE public.internal_access_events(actor_id uuid, actor_role text, action text, target_type text, target_id text,
      result text, reason text, metadata jsonb);

    CREATE FUNCTION private.current_internal_role(p uuid) RETURNS text LANGUAGE sql AS $$
      SELECT role FROM public.internal_staff WHERE user_id = p AND status = 'active' $$;
    CREATE FUNCTION private.is_owner_or_developer(p uuid) RETURNS boolean LANGUAGE sql AS $$
      SELECT coalesce(private.current_internal_role(p) IN ('owner','developer'), false) $$;
    CREATE FUNCTION private.has_internal_permission(perm text, p uuid) RETURNS boolean LANGUAGE sql AS $$
      SELECT perm = 'customer.write' AND coalesce(private.current_internal_role(p) = 'owner', false) $$;
    CREATE FUNCTION private.is_owner_admin(p uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
    CREATE FUNCTION private.has_aal2() RETURNS boolean LANGUAGE sql AS $$
      SELECT private.is_owner_or_developer(auth.uid()) AND current_setting('test.step_up', true) = 'true' $$;
    CREATE FUNCTION private.is_active_internal_staff() RETURNS boolean LANGUAGE sql AS $$
      SELECT private.current_internal_role(auth.uid()) IS NOT NULL $$;
    CREATE FUNCTION private.is_active_internal_owner() RETURNS boolean LANGUAGE sql AS $$
      SELECT coalesce(private.current_internal_role(auth.uid()) = 'owner', false) $$;
    CREATE FUNCTION private.can_manage_own_mobile_field_inspections() RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
  `);

  // As funções do repositório de que a migration depende, com o texto real.
  const transfer = await read('20260824203000_protocol_filters_and_inspection_transfer.sql');
  await db.exec(between(transfer, 'CREATE OR REPLACE FUNCTION private.import_individual_inspections(', '\n$$;'));
  await db.exec(between(transfer, 'CREATE OR REPLACE FUNCTION public.internal_assign_customer_to_organization(', '\n$$;'));
  const mobile = await read('20260916140000_owner_global_inspections.sql');
  await db.exec(between(mobile, 'CREATE OR REPLACE FUNCTION private.enforce_internal_mobile_field_inspection_scope()', '\n$$;'));
  await db.exec(`CREATE TRIGGER zy_scope BEFORE INSERT OR UPDATE OR DELETE ON public.vistorias
    FOR EACH ROW EXECUTE FUNCTION private.enforce_internal_mobile_field_inspection_scope()`);
  await db.exec('ALTER TABLE public.organization_members ADD COLUMN scope jsonb');
  const portal = await read('20260813120000_portal_roles_affiliation_and_privacy.sql');
  await db.exec(between(portal, 'CREATE OR REPLACE FUNCTION private.portal_agent_allowed(', '\n$$;'));

  const migration = await read('20261213100000_console_account_links.sql');
  await db.exec(migration);
  await db.exec(migration); // idempotente

  await db.exec(`
    INSERT INTO auth.users(id, email) VALUES ('${owner}','o@x'),('${developer}','d@x'),('${member}','m@x'),('${individual}','i@x');
    INSERT INTO public.internal_staff VALUES ('${owner}','owner','active'),('${developer}','developer','active');
    INSERT INTO public.users(uid, name, role, "isApproved") VALUES ('${member}','Membro','agent',true),('${individual}','Individual','agent',false);
    INSERT INTO public.organizations VALUES ('${org}','Prefeitura','São João','active');
    INSERT INTO public.organization_members(organization_id, user_id, role, status) VALUES ('${org}','${member}','agent','active');
  `);
  await actAs(owner);
  await db.exec(`
    INSERT INTO public.vistorias("agenteUid", municipio) VALUES ('${individual}','sao joao'),('${individual}','Outra');
    ALTER TABLE public.vistorias DISABLE TRIGGER vistorias_fill_member_organization;
    INSERT INTO public.vistorias("agenteUid", municipio) VALUES ('${member}','São João'),('${member}','Outra');
    ALTER TABLE public.vistorias ENABLE TRIGGER vistorias_fill_member_organization;
  `);

  // Gatilho: vistoria nova de membro nasce na organização; a de conta individual, não.
  const filled = await json(`INSERT INTO public.vistorias("agenteUid", municipio) VALUES ('${member}','Outra') RETURNING organization_id`);
  assert.equal(filled, org);
  assert.equal(await json(`SELECT organization_id FROM public.vistorias WHERE "agenteUid" = '${individual}' LIMIT 1`), null);

  const overview = await json('SELECT public.internal_account_links_overview()');
  const by = Object.fromEntries(overview.accounts.map((a) => [a.user_id, a]));
  assert.equal(by[owner].situation, 'internal');
  assert.equal(by[member].situation, 'member');
  assert.equal(by[individual].situation, 'unapproved');
  assert.equal(by[individual].orphan_count, 2);
  assert.deepEqual(overview.member_orphans.map((o) => [o.name, o.total, o.same_city]), [['Membro', 2, 1]]);
  assert.deepEqual(by[individual].duplicate_ids, []);
  // Mesmo nome (com acento e complemento) ou mesmo telefone marcam possível duplicada.
  await db.exec(`UPDATE public.users SET name = 'Indivídual (antiga)' WHERE uid = '${member}'`);
  const byName = await json('SELECT public.internal_account_links_overview()');
  assert.deepEqual(byName.accounts.find((a) => a.user_id === individual).duplicate_ids, [member]);
  await db.exec(`UPDATE public.users SET name = 'Membro', phone = '+55 (32) 99999-0000'`);
  const byPhone = await json('SELECT public.internal_account_links_overview()');
  assert.deepEqual(byPhone.accounts.find((a) => a.user_id === member).duplicate_ids, [individual]);
  const preview = await json('SELECT public.internal_preview_account_link($1, $2)', [individual, org]);
  assert.equal(preview.total, 2);
  assert.equal(preview.same_city, 1);

  // Programador lê, mas não age (não tem customer.write); owner precisa da senha.
  await actAs(developer);
  await json('SELECT public.internal_account_links_overview()');
  await assert.rejects(json('SELECT public.internal_link_account($1,$2,$3,$4,$5,$6)', [individual, org, 'agent', 'city', 'motivo de teste', op()]), /account_links_write_not_allowed/);
  await actAs(owner, false);
  await assert.rejects(json('SELECT public.internal_link_account($1,$2,$3,$4,$5,$6)', [individual, org, 'agent', 'city', 'motivo de teste', op()]), /aal2_required/);
  await actAs(owner);
  const linkOp = op();
  const args = [individual, org, 'agent', 'city', 'motivo de teste', linkOp];
  const linked = await json('SELECT public.internal_link_account($1,$2,$3,$4,$5,$6)', args);
  assert.equal(linked.imported_inspections, 1);
  assert.deepEqual(await json('SELECT public.internal_link_account($1,$2,$3,$4,$5,$6)', args), linked);
  assert.equal(await json(`SELECT count(*)::int FROM public.vistorias WHERE "agenteUid" = '${individual}' AND organization_id IS NULL`), 1);
  assert.equal(await json(`SELECT "isApproved" FROM public.users WHERE uid = '${individual}'`), true);
  await assert.rejects(json('SELECT public.internal_link_account($1,$2,$3,$4,$5,$6)', [developer, org, 'agent', 'none', 'motivo de teste', op()]), /internal_staff_cannot_be_linked/);

  // Correção em lote: os órfãos do membro e o que ficou de fora do vínculo.
  const backfill = (users) => json('SELECT public.internal_backfill_member_inspections($1,$2,$3,$4)', [users, 'all', 'corrigir histórico', op()]);
  await assert.rejects(backfill([member, owner]), /member_selection_changed/);
  assert.equal((await backfill([member, individual])).moved, 3);

  // Dono: atribui vistorias à organização sem virar membro, e a prefeitura passa a ver.
  await db.exec(`INSERT INTO public.organization_members(organization_id, user_id, role, status) VALUES ('${org}','${developer}','admin','invited')`);
  await db.exec(`INSERT INTO public.vistorias("agenteUid", municipio) VALUES ('${owner}','São João'),('${owner}','Outra')`);
  const mine = await json('SELECT public.internal_list_orphan_inspections($1)', [owner]);
  assert.equal(mine.length, 2);
  const chosen = [mine.find((i) => i.city === 'São João').id];
  assert.equal(await json(`SELECT private.portal_agent_allowed('${org}', '${owner}', '${individual}')`), false);
  await db.exec(`UPDATE public.organization_members SET role = 'admin' WHERE user_id = '${member}'`);
  assert.equal(await json(`SELECT private.portal_agent_allowed('${org}', '${owner}', '${member}')`), true);
  await assert.rejects(json('SELECT public.internal_assign_inspections($1,$2,$3,$4,$5)', [member, org, chosen, 'motivo de teste', op()]), /internal_author_required/);
  const assigned = await json('SELECT public.internal_assign_inspections($1,$2,$3,$4,$5)', [owner, org, chosen, 'motivo de teste', op()]);
  assert.equal(assigned.moved, 1);
  assert.equal(await json(`SELECT count(*)::int FROM public.organization_members WHERE user_id = '${owner}'`), 0);
  await assert.rejects(json('SELECT public.internal_assign_inspections($1,$2,$3,$4,$5)', [owner, org, chosen, 'outra tentativa', op()]), /inspection_selection_changed/);

  // Bloquear, arquivar e marcar como teste são destinos distintos e reversíveis.
  const access = (action) => json('SELECT public.internal_set_account_access($1,$2,$3,$4)', [individual, action, 'conta de teste', op()]);
  const situation = async () => (await json('SELECT public.internal_account_links_overview()'))
    .accounts.find((a) => a.user_id === individual);
  await access('block');
  assert.equal((await situation()).situation, 'blocked');
  await access('archive');
  assert.equal((await situation()).situation, 'archived');

  // Teste: as vistorias saem da organização e do ar; desfazer devolve.
  const inOrg = `SELECT count(*)::int FROM public.vistorias WHERE "agenteUid" = '${individual}' AND organization_id IS NOT NULL`;
  const hidden = `SELECT count(*)::int FROM public.vistorias WHERE "agenteUid" = '${individual}' AND owner_archived_at IS NOT NULL`;
  const before = await json(inOrg);
  assert.ok(before > 0);
  assert.equal((await access('archive_test')).inspections, 2);
  assert.equal(await json(inOrg), 0);
  assert.equal(await json(hidden), 2);
  const tested = await situation();
  assert.deepEqual([tested.situation, tested.inspection_count, tested.test_inspection_count], ['test', 0, 2]);
  await assert.rejects(json('SELECT public.internal_link_account($1,$2,$3,$4,$5,$6)', [individual, org, 'agent', 'all', 'motivo de teste', op()]), /account_flagged/);
  assert.equal((await access('unblock')).inspections, 2);
  assert.equal(await json(inOrg), before);
  assert.equal(await json(hidden), 0);
  await assert.rejects(json('SELECT public.internal_set_account_access($1,$2,$3,$4)', [owner, 'block', 'nao pode', op()]), /internal_staff_protected/);

  // Fora da equipe owner/developer, nada responde.
  await actAs(member);
  await assert.rejects(json('SELECT public.internal_account_links_overview()'), /account_links_not_allowed/);

  console.log('console account links: ok');
} finally {
  await db.close();
}
