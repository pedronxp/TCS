// A publicação de um APK não pode afrouxar a atualização obrigatória que já está valendo.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildUpdateConfig } from './build-update-config.mjs';

const release = { version: '1.3.81', versionCode: 87, previousVersionCode: 86, apkUrl: 'https://github.com/pedronxp/TCS/releases/download/v1.3.81/app.apk' };
const rule = (current, mandatory) => {
  const row = buildUpdateConfig({ ...release, current, mandatory });
  assert.equal(row.latest_version_code, 87);
  return [row.mandatory, row.min_required_version_code];
};

// Produção hoje: obrigatória, piso 86. Um APK comum mantém as duas coisas.
assert.deepEqual(rule({ mandatory: true, min_required_version_code: 86 }, false), [true, 86]);
assert.deepEqual(rule({ mandatory: true, min_required_version_code: 80 }, false), [true, 80], 'o piso também não sobe sozinho');
assert.deepEqual(rule({ mandatory: false, min_required_version_code: 85 }, false), [false, 85]);
assert.deepEqual(rule({ mandatory: false, min_required_version_code: 85 }, true), [true, 87], 'a obrigatória sobe o piso');
// Piso acima do APK publicado: para com explicação, em vez de bloquear quem instala a versão nova.
for (const mandatory of [true, false]) {
  assert.throws(() => rule({ mandatory: true, min_required_version_code: 90 }, mandatory), /\(90\) é maior que o versionCode publicado \(87\).*Nada foi gravado/);
}
// Regra desligada à mão no banco: só uma publicação obrigatória a religa.
const enabled = (current, mandatory) => buildUpdateConfig({ ...release, current, mandatory }).enabled;
assert.equal(enabled({ enabled: false, mandatory: true, min_required_version_code: 86 }, false), false);
assert.equal(enabled({ enabled: false, mandatory: true, min_required_version_code: 86 }, true), true);
assert.equal(enabled({ enabled: true, mandatory: true, min_required_version_code: 86 }, false), true);
assert.equal(enabled(null, false), true);
assert.deepEqual(rule(null, false), [false, 86], 'primeira publicação');
assert.throws(() => rule({ mandatory: true, min_required_version_code: null }, false), /versionCode inválido/);

// Como o workflow chama.
const script = fileURLToPath(new URL('./build-update-config.mjs', import.meta.url));
const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-config-')), 'atual.json');
const env = { ...process.env, MANDATORY_UPDATE: 'false', VERSION: '1.3.81', VERSION_CODE: '87', PREVIOUS_VERSION_CODE: '86', APK_URL: release.apkUrl };
const run = (content) => {
  fs.writeFileSync(file, content);
  return JSON.parse(execFileSync(process.execPath, [script, file], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
};
const row = run('[{"mandatory":true,"min_required_version_code":86}]');
assert.equal(row.mandatory, true);
assert.equal(row.min_required_version_code, 86);
assert.match(row.message, /versão/);
assert.equal(run('[{"enabled":false,"mandatory":true,"min_required_version_code":86}]').enabled, false);
assert.throws(() => run('{"message":"erro"}'), /configuração atual/);
fs.rmSync(path.dirname(file), { recursive: true });
console.log('ok - configuração de atualização: publicação comum mantém a regra obrigatória, o piso nunca desce');
