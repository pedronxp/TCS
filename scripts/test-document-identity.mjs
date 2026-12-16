// Aplica 20261218100000_organization_document_identity.sql num Postgres em memória
// (PGlite), com o mínimo do esquema, e exercita permissões, validação da imagem,
// auditoria, leitura por vistoria, cache por versão e reversão.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const read = async (path) => (await readFile(new URL(path, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const migration = (name) => read(`../supabase/migrations/${name}`);
const between = (sql, start, end) => {
  const from = sql.indexOf(start);
  assert.notEqual(from, -1, `trecho não encontrado: ${start}`);
  return sql.slice(from, sql.indexOf(end, from) + end.length);
};

const [owner, admin, agent, outsider, support] = [1, 2, 3, 4, 5].map((n) => `${n}0000000-0000-4000-8000-000000000000`);
const [org, otherOrg] = ['a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002'];
const [inOrg, noOrg] = ['b0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002'];

// WebP de 64×64 montado à mão (só o cabeçalho VP8X importa para a conferência).
const webp = (width = 64, height = 64, flags = 0x10) => {
  const bytes = Buffer.alloc(48);
  bytes.write('RIFF', 0); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WEBPVP8X', 8);
  bytes.writeUInt32LE(10, 16); bytes[20] = flags;
  bytes.writeUIntLE(width - 1, 24, 3); bytes.writeUIntLE(height - 1, 27, 3);
  return bytes.toString('base64');
};

const db = new PGlite();
const actAs = (uid, stepUp = true) => db.exec(`RESET ROLE; SELECT set_config('test.actor', '${uid}', false), set_config('test.step_up', '${stepUp}', false); SET ROLE authenticated`);
const value = async (sql) => Object.values((await db.query(sql)).rows[0])[0];
const fails = (sql, pattern) => assert.rejects(db.exec(sql), pattern, sql);
const save = (orgId, { use = false, crest = null, remove = false, title = 'Defesa Civil de Cidade Exemplo', reason = 'cadastro inicial', version = 0 } = {}) =>
  `SELECT public.save_organization_document_identity('${orgId}', ${use}, ${crest ? `'${crest}'` : 'NULL'}, ${remove}, '${title}', 'Frase de exemplo', 'Prefeitura de Cidade Exemplo - COMPDEC', '${reason}', ${version})`;

try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE SCHEMA auth; CREATE SCHEMA private;
    -- Como em produção: authenticated não tem USAGE em private.
    GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.actor', true), '')::uuid $$;
    CREATE TABLE public.users(uid uuid PRIMARY KEY, name text, role text, "isApproved" boolean);
    CREATE TABLE public.internal_staff(user_id uuid, role text, status text);
    CREATE TABLE public.organizations(id uuid PRIMARY KEY, display_name text, municipality_name text);
    CREATE TABLE public.organization_members(organization_id uuid, user_id uuid, role text, status text);
    CREATE TABLE public.vistorias(id uuid PRIMARY KEY, organization_id uuid, "agenteUid" text, municipio text);
    CREATE TABLE public.audit_logs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), acao text NOT NULL, alvo_id text, alvo_tipo text,
      ator_uid uuid, ator_nome text, ator_role text, organization_id uuid, detalhes jsonb, criado_em timestamptz DEFAULT now());
    CREATE FUNCTION private.is_local_test_account() RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
    CREATE FUNCTION private.has_aal2() RETURNS boolean LANGUAGE sql AS $$ SELECT current_setting('test.step_up', true) = 'true' $$;
    CREATE FUNCTION private.is_active_internal_owner() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$
      SELECT EXISTS (SELECT 1 FROM public.internal_staff WHERE user_id = auth.uid() AND role = 'owner' AND status = 'active') $$;
    CREATE FUNCTION private.is_active_internal_staff() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$
      SELECT EXISTS (SELECT 1 FROM public.internal_staff WHERE user_id = auth.uid() AND status = 'active') $$;
  `);
  const platform = await migration('20260716141609_subscription_platform.sql');
  for (const name of ['current_organization_id', 'organization_role']) {
    await db.exec(between(platform, `CREATE OR REPLACE FUNCTION private.${name}(`, '$$;'));
  }
  const audit = await migration('20261216120000_restore_app_audit_logging.sql');
  await db.exec(between(audit, 'CREATE OR REPLACE FUNCTION private.audit_logs_guard()', '$function$;'));
  await db.exec(`
    CREATE TRIGGER audit_logs_guard BEFORE INSERT OR UPDATE OR DELETE ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION private.audit_logs_guard();
    INSERT INTO public.users VALUES ('${owner}','Dona','admin',true), ('${admin}','Gestora','admin',true),
      ('${agent}','Agente','agente',true), ('${outsider}','Fora','admin',true), ('${support}','Suporte','admin',true);
    INSERT INTO public.internal_staff VALUES ('${owner}','owner','active'), ('${support}','support','active');
    INSERT INTO public.organizations VALUES ('${org}','Cidade Exemplo','Cidade Exemplo'), ('${otherOrg}','Outra Exemplo','Cidade Exemplo');
    INSERT INTO public.organization_members VALUES ('${org}','${admin}','admin','active'), ('${org}','${agent}','agent','active'),
      ('${otherOrg}','${outsider}','admin','active');
    INSERT INTO public.vistorias VALUES ('${inOrg}','${org}','${agent}','Cidade Exemplo'), ('${noOrg}',NULL,'${agent}','Cidade Exemplo');
    ALTER TABLE public.vistorias ENABLE ROW LEVEL SECURITY;
    CREATE POLICY own ON public.vistorias FOR SELECT TO authenticated USING ("agenteUid" = auth.uid()::text);
    GRANT SELECT ON public.vistorias TO authenticated;
  `);
  const sql = await migration('20261218100000_organization_document_identity.sql');
  await db.exec(sql);
  await db.exec(sql); // reaplicável

  // Quem edita: dono e admin da própria organização. Agente e suporte só leem.
  await actAs(agent);
  await fails(save(org), /document_identity_forbidden/);
  assert.equal((await value(`SELECT public.get_organization_document_identity()`)).can_edit, false);
  await actAs(support);
  await fails(save(org), /document_identity_forbidden/);
  assert.equal((await value(`SELECT public.get_organization_document_identity('${org}')`)).can_edit, false);
  await actAs(outsider);
  await fails(save(org), /document_identity_forbidden/);
  await fails(`SELECT public.get_organization_document_identity('${org}')`, /document_identity_forbidden/);
  await fails('SELECT * FROM public.organization_document_identity', /permission denied/);
  await actAs(admin, false);
  await fails(save(org), /aal2_required/);
  await actAs(admin);
  await fails(save(otherOrg), /document_identity_forbidden/);
  await fails(save(org, { reason: 'curto' }), /reason_required/);
  await fails(save(org, { title: 'x'.repeat(121) }), /text_too_long/);

  // Imagem: só WebP de verdade, parado e de tamanho razoável.
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"/>').toString('base64');
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(60)]).toString('base64');
  for (const bad of [svg, png, webp(2000, 2000), webp(8, 8), webp(64, 64, 0x02), 'não é base64']) {
    await fails(save(org, { crest: bad, use: true }), /invalid_crest_image/);
  }
  await fails(save(org, { use: true }), /crest_image_required/);

  await db.exec(save(org, { use: true, crest: webp() }));
  await fails(save(org, { version: 0 }), /document_identity_changed/);
  const stored = await value(`SELECT public.get_organization_document_identity()`);
  assert.equal(stored.crest, webp());
  assert.equal(stored.version, 1);
  assert.equal(stored.can_edit, true);

  // Auditoria: quem, quando, o que mudou, sem a imagem.
  await db.exec('RESET ROLE');
  const log = (await db.query('SELECT * FROM public.audit_logs')).rows[0];
  assert.equal(log.acao, 'identidade_documentos_alterada');
  assert.equal(log.ator_uid, admin);
  assert.equal(log.ator_nome, 'Gestora');
  assert.deepEqual(log.detalhes.mudancas.titulo, [null, 'Defesa Civil de Cidade Exemplo']);
  assert.ok(!JSON.stringify(log.detalhes).includes(webp()), 'imagem fora do log');

  // Leitura por vistoria: a organização da vistoria, só para quem a lê.
  await actAs(agent);
  const first = await value(`SELECT public.get_inspection_document_identity('${inOrg}')`);
  assert.equal(first.version, `${org}:1`);
  assert.equal(first.identity.crest, webp());
  assert.equal((await value(`SELECT public.get_inspection_document_identity('${inOrg}','${first.version}')`)).unchanged, true);
  assert.equal((await value(`SELECT public.get_inspection_document_identity('${noOrg}')`)).identity, null);
  await actAs(outsider);
  assert.deepEqual(await value(`SELECT public.get_inspection_document_identity('${inOrg}')`), { found: false });
  assert.equal(Number(await value('SELECT count(organization_id) FROM public.organization_document_identity')), 0);
  await fails(`UPDATE public.organization_document_identity SET title = 'x'`, /permission denied/);
  await fails('SELECT updated_by FROM public.organization_document_identity', /permission denied/);

  // Voltar ao brasão do sistema: a imagem fica guardada, mas não vai para o documento.
  await actAs(owner);
  await db.exec(save(org, { use: false, version: 1, reason: 'voltar ao padrão' }));
  await actAs(agent);
  assert.equal((await value(`SELECT public.get_inspection_document_identity('${inOrg}','${first.version}')`)).identity.crest, null);
  await actAs(owner);
  await db.exec(save(org, { remove: true, version: 2, reason: 'retirar a imagem' }));
  assert.equal((await value(`SELECT public.get_organization_document_identity('${org}')`)).crest, null);

  // Reversão: recusa com cadastro; vazia, remove tudo.
  const rollback = await read('./rollback-organization-document-identity.sql');
  await db.exec('RESET ROLE');
  await assert.rejects(db.exec(rollback), /ha_cabecalhos_cadastrados/);
  await db.exec('ROLLBACK; DELETE FROM public.organization_document_identity');
  await db.exec(rollback);
  assert.equal(await value(`SELECT to_regclass('public.organization_document_identity')`), null);

  console.log('ok - brasão e cabeçalho: permissões, imagem, auditoria, leitura por vistoria e reversão');
} finally {
  await db.close();
}
