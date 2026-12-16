// Aplica, nesta ordem, a lixeira, o brasão e 20261219100000_preliminary_keeps_final.sql
// num Postgres em memória (PGlite) e exercita a substituição de versões e a reversão.
// Reaproveita a montagem de test-inspection-trash.mjs, para partir das mesmas
// funções e da mesma reescrita. Precisa de tmp/lixeira-banco/funcoes.sql.
import { rmSync } from 'node:fs';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
try {
  await access(new URL('tmp/lixeira-banco/funcoes.sql', root));
} catch {
  console.log('pulado: falta tmp/lixeira-banco/funcoes.sql (definições reais das funções)');
  process.exit(0);
}
const harness = (await readFile(new URL('scripts/test-inspection-trash.mjs', root), 'utf8')).replace(/\r\n/g, '\n');
const marker = '  await apply(); // reaplicável\n';
if (!harness.includes(marker)) throw new Error('a montagem da lixeira mudou: ajuste o marcador');

const steps = `{
  const platform = await read('20260716141609_subscription_platform.sql');
  await db.exec(\`
    CREATE TABLE public.organizations(id uuid PRIMARY KEY, display_name text, municipality_name text);
    ALTER TABLE public.organization_members ADD COLUMN IF NOT EXISTS role text;
  \`);
  for (const name of ['current_organization_id', 'organization_role']) {
    await db.exec(between(platform, 'CREATE OR REPLACE FUNCTION private.' + name + '(', '$$;'));
  }
  await db.exec('BEGIN; SET LOCAL check_function_bodies = off; ' + await read('20261218100000_organization_document_identity.sql') + '; COMMIT;');

  const guarded = ['private.register_generated_document_before_issuance(jsonb)', 'private.finalize_document_acknowledgement(jsonb)'];
  const definition = (signature) => scalar('SELECT pg_get_functiondef(to_regprocedure($1))', [signature]);
  const original = await Promise.all(guarded.map(definition));
  for (const sql of original) assert.match(sql, /vistorias_ativas\\.vistorias/, 'a lixeira já reescreveu a função');

  const acknowledgement = await read('20260717233426_electronic_document_acknowledgement.sql');
  await db.exec('ALTER TABLE public.generated_documents ADD COLUMN id uuid UNIQUE');
  await db.exec(between(acknowledgement, 'CREATE TABLE public.document_acknowledgement_events (', '\\n);'));
  const migrationSql = await read('20261219100000_preliminary_keeps_final.sql');
  await db.exec(migrationSql);
  await db.exec(migrationSql); // reaplicável
  for (const signature of guarded) {
    const sql = await definition(signature);
    assert.equal(sql.match(/preliminar não substitui final/g).length, 1);
    assert.match(sql, /vistorias_ativas\\.vistorias/, 'a reescrita da lixeira continua');
  }

  await db.exec(\`
    CREATE SCHEMA storage; CREATE TABLE storage.objects(bucket_id text, name text);
    ALTER TABLE public.generated_documents
      ADD COLUMN organization_id uuid, ADD COLUMN owner_user_id uuid, ADD COLUMN document_type text,
      ADD COLUMN document_version integer, ADD COLUMN template_version text, ADD COLUMN content_snapshot jsonb,
      ADD COLUMN content_hash text, ADD COLUMN pdf_hash text, ADD COLUMN storage_path text, ADD COLUMN byte_size bigint,
      ADD COLUMN supersedes_id uuid, ADD COLUMN training_mode boolean, ADD COLUMN created_by uuid,
      ADD COLUMN created_at_device timestamptz, ADD COLUMN status text NOT NULL DEFAULT 'available',
      ADD COLUMN issuance_status text NOT NULL DEFAULT 'legacy';
  \`);
  await db.exec("INSERT INTO storage.objects VALUES ('document-evidence', '" + agent + "/doc.pdf')");
  let version = 0;
  const register = async (status) => {
    version += 1;
    const id = 'dddddddd-dddd-4ddd-8ddd-' + String(version).padStart(12, '0');
    await actAs(agent);
    await db.query('SELECT private.register_generated_document_before_issuance($1::jsonb)', [JSON.stringify({
      document_id: id, vistoria_id: withDoc, document_type: 'report', document_version: version, template_version: 't',
      content_snapshot: { payload: { documentStatus: status } }, content_hash: 'a'.repeat(64), pdf_hash: 'b'.repeat(64),
      storage_path: agent + '/doc.pdf', byte_size: 10, training_mode: false, document_created_at_device: '2026-12-16T10:00:00Z',
    })]);
    // Como a função pública faz depois do registro.
    await db.query('UPDATE public.generated_documents SET issuance_status = $2 WHERE id = $1', [id, status]);
    return id;
  };
  const statusOf = (id) => scalar('SELECT status FROM public.generated_documents WHERE id = $1', [id]);

  const preliminar1 = await register('preliminary');
  const final1 = await register('final');
  assert.equal(await statusOf(preliminar1), 'superseded', 'final substitui preliminar');
  const preliminar2 = await register('preliminary');
  assert.equal(await statusOf(final1), 'available', 'preliminar não derruba final');
  const preliminar3 = await register('preliminary');
  assert.equal(await statusOf(preliminar2), 'superseded', 'preliminar ainda substitui preliminar');
  assert.equal(await statusOf(final1), 'available');
  const final2 = await register('final');
  assert.equal(await statusOf(final1), 'superseded', 'final substitui final');
  assert.equal(await statusOf(preliminar3), 'superseded');
  assert.equal(await statusOf(final2), 'available');

  // A ciência marca as anteriores por conta própria: mesma regra.
  await db.exec('CREATE SCHEMA extensions; CREATE FUNCTION extensions.digest(bytea, text) RETURNS bytea LANGUAGE sql AS \$\$ SELECT sha256($1) \$\$');
  const solto = 'eeeeeeee-eeee-4eee-8eee-000000000001';
  await db.query(\`INSERT INTO public.generated_documents(id, vistoria_id, owner_user_id, document_type, document_version, template_version,
      content_snapshot, content_hash, pdf_hash, storage_path, created_by, issuance_status)
    VALUES ($1, $2, $3, 'report', 50, 't', '{"payload":{"documentStatus":"preliminary"}}', repeat('a', 64), repeat('b', 64), $4, $3, 'preliminary')\`,
    [solto, withDoc, agent, agent + '/doc.pdf']);
  await actAs(agent);
  const declaration = 'Declaro que recebi este documento de exemplo.';
  const declarationHash = await scalar("SELECT encode(sha256(convert_to('{\\\"text\\\":' || to_jsonb($1::text)::text || ',\\\"version\\\":' || to_jsonb('v1'::text)::text || '}', 'UTF8')), 'hex')", [declaration]);
  await db.query('SELECT private.finalize_document_acknowledgement($1::jsonb)', [JSON.stringify({
    event_id: 'ffffffff-ffff-4fff-8fff-000000000001', client_event_id: 'ffffffff-ffff-4fff-8fff-000000000002',
    document_id: solto, vistoria_id: withDoc, document_type: 'report', document_version: 50, template_version: 't',
    content_snapshot: { payload: { documentStatus: 'preliminary' } }, content_hash: 'a'.repeat(64), pdf_hash: 'b'.repeat(64),
    storage_path: agent + '/doc.pdf', byte_size: 10, training_mode: false, outcome: 'refused', reason: 'motivo de exemplo',
    recipient_name: 'Morador Exemplo', recipient_relationship: 'Morador', declaration_version: 'v1',
    declaration_text: declaration, declaration_hash: declarationHash, occurred_at_device: '2026-12-16T11:00:00Z',
  })]);
  assert.equal(await statusOf(final2), 'available', 'ciência de preliminar não derruba final');
  assert.equal(await statusOf(preliminar3), 'superseded');

  await actAs(owner);
  await db.exec('RESET ROLE');
  await db.exec(await readFile(new URL('../scripts/rollback-preliminary-keeps-final.sql', import.meta.url), 'utf8'));
  assert.deepEqual(await Promise.all(guarded.map(definition)), original, 'reversão devolve as funções como estavam');
  await register('preliminary');
  assert.equal(await statusOf(final2), 'superseded', 'sem a migração, o preliminar derrubava o final');
  console.log('ok - preliminar não substitui final (depois da lixeira e do brasão)');
  process.exit(0);
}
`;
await mkdir(new URL('tmp/', root), { recursive: true });
const generated = new URL('tmp/_preliminary-keeps-final.gerado.mjs', root);
await writeFile(generated, harness.replace(marker, () => marker + steps));
// Os passos encerram o processo; o arquivo gerado sai junto.
process.on('exit', () => rmSync(generated, { force: true }));
await import(generated.href);
