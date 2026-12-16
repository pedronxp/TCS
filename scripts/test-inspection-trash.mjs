// Aplica 20261217100000_inspection_trash.sql num Postgres em memória (PGlite),
// com o mínimo do esquema, e exercita permissões, lixeira, restauração, exclusão definitiva,
// exclusão de usuário e o script de reversão.
// Com tmp/lixeira-banco/funcoes.sql (leitura só-SELECT do banco real, fora do git), usa as
// definições reais das funções; sem ele, usa substitutas com as mesmas assinaturas.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const read = async (name) => (await readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const between = (sql, start, end) => {
  const from = sql.indexOf(start);
  assert.notEqual(from, -1, `trecho não encontrado: ${start}`);
  return sql.slice(from, sql.indexOf(end, from) + end.length);
};

const owner = '11111111-1111-4111-8111-111111111111';
const master = '22222222-2222-4222-8222-222222222222';
const support = '33333333-3333-4333-8333-333333333333';
const agent = '44444444-4444-4444-8444-444444444444';
const other = '55555555-5555-4555-8555-555555555555';
const withDoc = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
const plain = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002';
const laudo = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000003';

const dump = process.env.SEM_LEITURA ? null : await readFile(new URL('../tmp/lixeira-banco/funcoes.sql', import.meta.url), 'utf8').catch(() => null);
const db = new PGlite();
const actAs = async (uid, stepUp = true) => db.exec(`RESET ROLE; SELECT set_config('test.actor', '${uid}', false), set_config('test.step_up', '${stepUp}', false)`);
const asApp = async (uid) => { await actAs(uid); await db.exec('SET ROLE authenticated'); };
const scalar = async (sql, params) => Object.values((await db.query(sql, params)).rows[0])[0];
const fails = async (sql, pattern) => assert.rejects(db.exec(sql), pattern, sql);

try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth; CREATE SCHEMA private;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.actor', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE TABLE public.users(uid uuid PRIMARY KEY, name text, username text, role text, "isApproved" boolean);
    CREATE TABLE public.internal_staff(user_id uuid, role text, status text);
    CREATE TABLE public.organization_members(organization_id uuid, user_id uuid, status text);
    CREATE TABLE public.atribuicoes(supervisor_uid text, agente_uid text);
    CREATE TABLE public.agendamentos(criado_por_uid uuid, agente_uid uuid);
    CREATE TABLE public.invite_tokens("usadoPorUid" uuid);
    CREATE TABLE public.vistorias(id uuid PRIMARY KEY, "agenteUid" text, "agenteNome" text, organization_id uuid,
      municipio text, endereco text, protocolo text, "dataVistoria" timestamptz, "nivelRisco" text, laudo_url text,
      laudo_gerado_em timestamptz, relatorio_gerado_em timestamptz, termo_gerado_em timestamptz,
      owner_archived_at timestamptz, storage_location text DEFAULT 'supabase');
    CREATE TABLE public.generated_documents(vistoria_id uuid REFERENCES public.vistorias(id) ON DELETE RESTRICT);
    CREATE TABLE public.revisoes_qe(vistoria_id uuid REFERENCES public.vistorias(id) ON DELETE CASCADE);
    CREATE TABLE public.inspection_media_waivers(inspection_id uuid REFERENCES public.vistorias(id));
    CREATE TABLE public.protocol_allocation_events(protocol text);
    CREATE TABLE public.individual_protocol_allocation_events(protocol text);
    CREATE TABLE public.audit_logs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), acao text NOT NULL, alvo_id text, alvo_tipo text,
      ator_uid uuid, ator_nome text, ator_role text, organization_id uuid, detalhes jsonb, criado_em timestamptz DEFAULT '2000-01-01');
    CREATE FUNCTION private.is_local_test_account() RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
    CREATE FUNCTION private.has_aal2() RETURNS boolean LANGUAGE sql AS $$ SELECT current_setting('test.step_up', true) = 'true' $$;
    CREATE FUNCTION private.is_active_internal_owner() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$
      SELECT EXISTS (SELECT 1 FROM public.internal_staff WHERE user_id = auth.uid() AND role = 'owner' AND status = 'active') $$;
    CREATE FUNCTION private.current_internal_role(uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER AS $$
      SELECT role FROM public.internal_staff WHERE user_id = $1 AND status = 'active' $$;
    CREATE FUNCTION private.is_active_internal_staff() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$
      SELECT EXISTS (SELECT 1 FROM public.internal_staff WHERE user_id = auth.uid() AND status = 'active') $$;
    CREATE FUNCTION private.can_access_document_scope(uuid, p_owner uuid, p_user uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT p_owner = p_user $$;
    CREATE FUNCTION private.can_manage_own_mobile_field_inspections() RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
    ALTER TABLE public.vistorias ENABLE ROW LEVEL SECURITY;
    CREATE POLICY everyone ON public.vistorias FOR SELECT TO authenticated USING (true);
    CREATE POLICY everyone_update ON public.vistorias FOR UPDATE TO authenticated USING (true);
    CREATE POLICY everyone_insert ON public.vistorias FOR INSERT TO authenticated WITH CHECK (true);
    CREATE POLICY vistorias_portal_delete ON public.vistorias FOR DELETE TO authenticated USING (true);
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.vistorias TO authenticated;

    INSERT INTO public.users(uid, name, role, "isApproved") VALUES ('${owner}','Dona','admin',true),
      ('${master}','Mestre','master_admin',true), ('${support}','Suporte','admin',true),
      ('${agent}','Agente','agente',true), ('${other}','Outro','agente',true);
    INSERT INTO auth.users SELECT uid FROM public.users;
    INSERT INTO public.internal_staff VALUES ('${owner}','owner','active'), ('${support}','support','active');
    INSERT INTO public.vistorias(id, "agenteUid", municipio, endereco, protocolo) VALUES
      ('${withDoc}','${agent}','Cidade','Rua 1','TCS-CAT-2026-000005'),
      ('${plain}','${agent}','Cidade','Rua 2','TCS-CAT-2026-000009'),
      ('${laudo}','${other}','Cidade','Rua 3',NULL);
    INSERT INTO public.generated_documents VALUES ('${withDoc}');
    INSERT INTO public.revisoes_qe VALUES ('${plain}');
    UPDATE public.vistorias SET laudo_url = 'laudos:x.pdf' WHERE id = '${laudo}';
  `);

  // Gatilhos de produção que barrariam a lixeira, das próprias migrações do repositório.
  for (const [file, name] of [
    ['20261112011732_owner_mobile_experience_and_quality_access.sql', 'guard_owner_archived_inspection'],
    ['20260916140000_owner_global_inspections.sql', 'enforce_internal_mobile_field_inspection_scope'],
  ]) {
    await db.exec(between(await read(file), `CREATE OR REPLACE FUNCTION private.${name}()`, '$$;'));
    await db.exec(`CREATE TRIGGER ${name} BEFORE UPDATE ON public.vistorias FOR EACH ROW EXECUTE FUNCTION private.${name}()`);
  }

  const migration = await read('20261217100000_inspection_trash.sql');
  const listed = (name) => [...between(migration, `${name} constant text[] := ARRAY[`, '];').matchAll(/'((?:public|private)\.[^']+)'/g)].map((m) => m[1]);
  const rewritten = listed('v_rewrite');

  // Funções que leem vistorias: as reais (quando há a leitura do banco) ou substitutas.
  await db.exec('SET check_function_bodies = off');
  if (dump) {
    for (const block of dump.replace(/\r\n/g, '\n').split(/^(?=-- (?:public|private) \| )/m)) {
      const head = block.match(/^-- (\w+) \| (.+?) \| secdef=.*? \| acl=\{(.*)\}/);
      if (!head) continue;
      const signature = head[2].includes('.') && head[2].indexOf('.') < head[2].indexOf('(') ? head[2] : `${head[1]}.${head[2]}`;
      await db.exec(block.slice(block.indexOf('CREATE OR REPLACE')).trim().replace(/;?\s*$/, ';'));
      const grantees = head[3].split(',').map((entry) => entry.split('=')[0]);
      if (!grantees.includes('')) await db.exec(`REVOKE ALL ON FUNCTION ${signature} FROM PUBLIC`);
      if (grantees.includes('authenticated')) await db.exec(`GRANT EXECUTE ON FUNCTION ${signature} TO authenticated`);
    }
  } else {
    const named = {
      'public.get_dashboard_kpis_master()': `public.get_dashboard_kpis_master() RETURNS bigint LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$ SELECT count(*) FROM public.vistorias v $$`,
      'public.update_inspection_requester(uuid,text)': `public.update_inspection_requester(uuid, text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$ UPDATE public.vistorias SET municipio = municipio $$`,
    };
    for (const signature of rewritten) {
      await db.exec(`CREATE FUNCTION ${named[signature] ?? `${signature} RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$ BEGIN PERFORM 1 FROM public.vistorias WHERE vistorias.id IS NULL; END $$`}`);
    }
    await db.exec(`
      CREATE FUNCTION public.delete_operational_inspection(p_inspection_id uuid, p_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN DELETE FROM public.vistorias WHERE id = p_inspection_id; END $$;
      CREATE FUNCTION public.master_delete_user(p_target_uid uuid, p_delete_vistorias boolean DEFAULT false) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'auth', 'pg_catalog' AS $$ BEGIN DELETE FROM public.vistorias WHERE "agenteUid" = p_target_uid::text; END $$;
      REVOKE ALL ON FUNCTION public.delete_operational_inspection(uuid, text), public.master_delete_user(uuid, boolean) FROM PUBLIC;
      GRANT EXECUTE ON FUNCTION public.delete_operational_inspection(uuid, text), public.master_delete_user(uuid, boolean) TO authenticated;
    `);
  }
  // Já aplicada em produção depois da leitura do banco: a base do teste parte dela.
  if (dump) await db.exec(await read('20261216140000_owner_analytics_accepts_internal_owner.sql'));
  await db.exec('RESET check_function_bodies');
  const snapshot = async () => (await db.query(`
    SELECT p.oid::regprocedure::text AS name, pg_get_functiondef(p.oid) AS def, p.proacl::text AS acl, p.prosecdef, p.proconfig::text AS config
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname IN ('public', 'private') AND p.prokind = 'f' AND p.proname <> 'protocol_code_max_seq' ORDER BY 1`)).rows;
  const audit = await read('20261216120000_restore_app_audit_logging.sql');
  await db.exec(between(audit, 'CREATE OR REPLACE FUNCTION private.audit_logs_guard()', '$function$;'));
  await db.exec('CREATE TRIGGER audit_logs_guard BEFORE INSERT OR UPDATE OR DELETE ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION private.audit_logs_guard()');

  const before = await snapshot();
  // As funções reais dependem de objetos que o banco local não tem: sem validar corpos.
  const apply = () => db.exec(`BEGIN; SET LOCAL check_function_bodies = off; ${migration}; COMMIT;`);

  // Função desconhecida que leia ou apague vistorias aborta, dizendo o nome.
  await db.exec(`CREATE FUNCTION public.surpresa() RETURNS void LANGUAGE sql SECURITY DEFINER AS $$ UPDATE public.vistorias SET municipio = municipio $$`);
  await assert.rejects(apply(), /funcao_le_vistorias_fora_da_lista: surpresa\(\)/);
  await db.exec('ROLLBACK; DROP FUNCTION public.surpresa()');

  await apply();
  await apply(); // reaplicável

  // A visão tem sempre as colunas da tabela. Migração que cria coluna chama a função.
  const columns = async (schema) => (await db.query(`SELECT attname FROM pg_attribute
     WHERE attrelid = '${schema}.vistorias'::regclass AND attnum > 0 AND NOT attisdropped ORDER BY attnum`)).rows.map((row) => row.attname);
  const later = (await readdir(new URL('../supabase/migrations/', import.meta.url))).filter((name) => name > '20261217100000_inspection_trash.sql').sort();
  for (const name of later) {
    const sql = await read(name);
    const added = [...sql.matchAll(/ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(?:public\.)?"?vistorias"?\s[^;]*?ADD\s+COLUMN[^;]*;/gi)];
    if (!added.length) continue;
    assert.ok(sql.includes('private.refresh_vistorias_ativas()'), `${name} cria coluna em vistorias sem chamar private.refresh_vistorias_ativas()`);
    for (const [statement] of added) await db.exec(statement);
    await db.exec('SELECT private.refresh_vistorias_ativas()');
  }
  assert.deepEqual(await columns('vistorias_ativas'), await columns('public'), 'visão e tabela com as mesmas colunas');
  await db.exec('ALTER VIEW vistorias_ativas.vistorias SET (security_invoker = false)');
  const viewMeta = () => scalar(`SELECT coalesce(relacl::text, '') || coalesce(reloptions::text, '') FROM pg_class WHERE oid = 'vistorias_ativas.vistorias'::regclass`);
  const metaBefore = await viewMeta();
  await db.exec('ALTER TABLE public.vistorias ADD COLUMN coluna_de_teste text');
  assert.notDeepEqual(await columns('vistorias_ativas'), await columns('public'), 'sem a função, a visão fica para trás');
  await db.exec('SELECT private.refresh_vistorias_ativas()');
  assert.deepEqual(await columns('vistorias_ativas'), await columns('public'));
  assert.equal(await viewMeta(), metaBefore, 'permissões e opções preservadas');
  await db.exec('ALTER VIEW vistorias_ativas.vistorias RESET (security_invoker)');
  const kpis = async () => {
    const value = await scalar('SELECT public.get_dashboard_kpis_master()');
    return Number(typeof value === 'object' ? value.totalVistorias : value);
  };
  // As funções reais de KPI exigem master_admin.
  const countActive = async () => { await actAs(master); return kpis(); };

  // Permissões, senha e motivo
  await actAs(support);
  await fails(`SELECT public.trash_inspection('${plain}','motivo válido')`, /inspection_trash_forbidden/);
  await fails('SELECT public.list_trashed_inspections()', /inspection_trash_forbidden/);
  await actAs(agent);
  await fails(`SELECT public.trash_inspection('${plain}','motivo válido')`, /inspection_trash_forbidden/);
  await actAs(owner, false);
  await fails(`SELECT public.trash_inspection('${plain}','motivo válido')`, /aal2_required/);
  await actAs(owner);
  await fails(`SELECT public.trash_inspection('${plain}','oi')`, /reason_required/);

  // Lixeira
  await db.exec(`SELECT public.trash_inspection('${plain}','duplicada em campo')`);
  await actAs(master);
  await db.exec(`SELECT public.trash_inspection('${withDoc}','teste indevido')`);
  await asApp(owner);
  assert.equal(await scalar('SELECT count(*)::int FROM public.vistorias'), 1, 'leitura direta esconde a lixeira');
  assert.equal(await countActive(), 1, 'função SECURITY DEFINER esconde a lixeira');
  await actAs(owner);
  assert.equal((await scalar('SELECT public.list_trashed_inspections()')).length, 2);
  const log = (await db.query(`SELECT * FROM public.audit_logs WHERE alvo_id = '${plain}'`)).rows[0];
  assert.equal(log.acao, 'vistoria_excluida');
  assert.equal(log.ator_uid, owner);
  assert.equal(log.ator_nome, 'Dona');
  assert.equal(log.detalhes.protocolo, 'TCS-CAT-2026-000009');
  assert.equal(log.detalhes.motivo, 'duplicada em campo');
  assert.ok(new Date(log.criado_em).getFullYear() > 2020, 'hora do servidor');

  // O aparelho do vistoriador não altera nem recria
  await asApp(agent);
  await db.exec(`UPDATE public.vistorias SET endereco = 'outro' WHERE id = '${plain}'`);
  await fails(`INSERT INTO public.vistorias(id) VALUES ('${plain}')`, /duplicate key|inspection_deleted/);
  await fails(`DELETE FROM public.vistorias WHERE id = '${laudo}'`, /permission denied/);
  await fails(`SELECT public.delete_operational_inspection('${laudo}','motivo')`, /permission denied/);
  await actAs(agent);
  await fails(`UPDATE public.vistorias SET endereco = 'outro' WHERE id = '${plain}'`, /inspection_deleted/);
  await fails(`UPDATE public.vistorias SET deleted_at = now() WHERE id = '${laudo}'`, /inspection_deleted/);
  await fails(`INSERT INTO public.generated_documents VALUES ('${plain}')`, /inspection_deleted/);
  assert.equal(await scalar('SELECT endereco FROM public.vistorias WHERE id = $1', [plain]), 'Rua 2');
  assert.deepEqual((await db.query(`SELECT * FROM public.deleted_inspection_ids(ARRAY['${plain}','${laudo}']::uuid[])`)).rows.map((r) => r.deleted_inspection_ids), [plain]);
  await actAs(other);
  assert.equal((await db.query(`SELECT * FROM public.deleted_inspection_ids(ARRAY['${plain}']::uuid[])`)).rows.length, 0);

  // Restaurar
  await actAs(owner);
  await db.exec(`SELECT public.restore_inspection('${plain}','excluída por engano')`);
  assert.equal(await countActive(), 2);
  await actAs(owner);
  await fails(`SELECT public.restore_inspection('${plain}','de novo aqui')`, /inspection_not_in_trash/);
  await fails(`SELECT public.purge_inspection('${plain}','fora da lixeira','TCS-CAT-2026-000009')`, /inspection_not_in_trash/);

  // Exclusão definitiva
  await db.exec(`SELECT public.trash_inspection('${plain}','duplicada em campo'); SELECT public.trash_inspection('${laudo}','laudo de teste')`);
  await fails(`SELECT public.purge_inspection('${withDoc}','apagar de vez','TCS-CAT-2026-000005')`, /inspection_has_documents/);
  await fails(`SELECT public.purge_inspection('${laudo}','apagar de vez','')`, /inspection_has_documents/);
  await fails(`SELECT public.purge_inspection('${plain}','apagar de vez','TCS-CAT-2026-000001')`, /protocol_confirmation_mismatch/);
  await db.exec(`SELECT public.purge_inspection('${plain}','apagar de vez','TCS-CAT-2026-000009')`);
  assert.equal(await scalar(`SELECT count(*)::int FROM public.vistorias WHERE id = '${plain}'`), 0);
  assert.equal(await scalar(`SELECT count(*)::int FROM public.audit_logs WHERE acao = 'vistoria_excluida_definitivamente'`), 1);
  assert.equal(Number(await scalar(`SELECT private.protocol_code_max_seq('CAT', 2026)`)), 9, 'protocolo nunca é reutilizado');
  await asApp(agent);
  await fails(`INSERT INTO public.vistorias(id, "agenteUid") VALUES ('${plain}','${agent}')`, /inspection_deleted/);

  // Rotinas do sistema (sem usuário) continuam funcionando
  await db.exec(`RESET ROLE; SELECT set_config('test.actor', '', false)`);
  await db.exec(`UPDATE public.vistorias SET endereco = 'sistema' WHERE id = '${withDoc}'`);

  // Arquivada também vai para a lixeira e volta (o gatilho de arquivo não barra).
  await actAs(owner);
  await db.exec(`INSERT INTO public.vistorias(id, "agenteUid", owner_archived_at) VALUES ('${plain.replace(/2$/, '7')}','${other}', now())`);
  await actAs(master);
  await db.exec(`SELECT public.trash_inspection('${plain.replace(/2$/, '7')}','arquivada de teste'); SELECT public.restore_inspection('${plain.replace(/2$/, '7')}','voltou atrás')`);

  // Vínculo de conta acompanha a excluída; arquivos dela não são movidos nem pelo sistema.
  await db.exec(`RESET ROLE; SELECT set_config('test.actor', '', false)`);
  await fails(`UPDATE public.vistorias SET storage_location = 'drive' WHERE id = '${laudo}'`, /inspection_deleted/);
  await actAs(owner);
  await db.exec(`UPDATE public.vistorias SET organization_id = '${master}' WHERE id = '${laudo}'`);

  // Excluir usuário com vistorias: vão para a lixeira, nada é apagado.
  await actAs(master);
  await db.exec(`SELECT public.master_delete_user('${agent}', true)`);
  await db.exec('RESET ROLE');
  assert.equal(await scalar(`SELECT count(*)::int FROM public.vistorias WHERE "agenteUid" = '${agent}' AND deleted_at IS NULL`), 0);
  assert.equal(await scalar(`SELECT count(*)::int FROM public.vistorias WHERE id = '${withDoc}'`), 1, 'com documento: permanece na lixeira');
  assert.equal(await scalar(`SELECT count(*)::int FROM public.users WHERE uid = '${agent}'`), 0);
  await actAs(owner);
  const gone = (await scalar('SELECT public.list_trashed_inspections()')).find((item) => item.id === withDoc);
  assert.equal(gone.deleted_by_name, 'Mestre');
  // Quem excluiu some depois: o nome continua.
  await db.exec(`RESET ROLE; DELETE FROM public.users WHERE uid = '${master}'`);
  await actAs(owner);
  assert.equal((await scalar('SELECT public.list_trashed_inspections()')).find((item) => item.id === withDoc).deleted_by_name, 'Mestre');

  // Reversão: recusa com a lixeira cheia; vazia, devolve funções, política e permissão.
  const rollback = (await readFile(new URL('./rollback-inspection-trash.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  await db.exec('RESET ROLE');
  await assert.rejects(db.exec(rollback), /restaure_ou_exclua_a_lixeira_antes/);
  await db.exec('ROLLBACK');
  await actAs(owner);
  for (const item of await scalar('SELECT public.list_trashed_inspections()')) {
    await db.exec(`SELECT public.restore_inspection('${item.id}','preparar reversão')`);
  }
  await db.exec('RESET ROLE; SET check_function_bodies = off');
  const redefine = async (signature) => {
    const def = await scalar(`SELECT pg_get_functiondef('${signature}'::regprocedure)`);
    const changed = def.replace(/\bBEGIN\b/i, 'BEGIN\n  -- correção posterior');
    assert.notEqual(changed, def, signature);
    await db.exec(changed);
    return def;
  };
  // Gatilho alterado depois: não dá para adivinhar; aborta dizendo qual, sem mudar nada.
  const bypass = 'private.guard_owner_archived_inspection()';
  const original = await redefine(bypass);
  await assert.rejects(db.exec(rollback), /funcao_alterada_depois_da_lixeira: private\.guard_owner_archived_inspection\(\)/);
  await db.exec('ROLLBACK; SET check_function_bodies = off');
  await db.exec(original);
  // Função só reescrita e corrigida depois: a correção fica e volta a ler a tabela.
  const fixed = dump ? 'public.get_owner_analytics()' : 'public.get_dashboard_kpis_admin(text)';
  await redefine(fixed);
  await db.exec(rollback);
  const after = await snapshot();
  const fixedName = after.find((fn) => fn.def.includes('-- correção posterior'));
  assert.ok(fixedName, 'a correção posterior sobreviveu à reversão');
  assert.doesNotMatch(fixedName.def, /vistorias_ativas/);
  if (dump) assert.match(fixedName.def, /is_active_internal_owner/);
  assert.deepEqual(after.filter((fn) => fn.name !== fixedName.name), before.filter((fn) => fn.name !== fixedName.name), 'as demais voltam idênticas, com as mesmas permissões');
  assert.equal(await scalar(`SELECT has_table_privilege('authenticated', 'public.vistorias', 'DELETE')`), true);
  assert.equal(await scalar(`SELECT count(*)::int FROM pg_policies WHERE policyname IN ('vistorias_portal_delete','vistorias_hide_trashed')`), 1);
  assert.equal(Number(await scalar(`SELECT private.protocol_code_max_seq('CAT', 2026)`)), 9);

  console.log(`ok - lixeira de vistorias e reversão (${dump ? 'funções reais lidas do banco' : 'funções substitutas'})`);
} finally {
  await db.close();
}
