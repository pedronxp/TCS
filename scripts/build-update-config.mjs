// Monta a linha de app_update_config que o workflow grava ao publicar um APK.
// O piso exigido (min_required_version_code) nunca desce sozinho: só uma publicação obrigatória mexe nele, e para cima.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** current: linha atual da configuração, ou null na primeira publicação. */
export function buildUpdateConfig({ current, mandatory, version, versionCode, previousVersionCode, apkUrl }) {
  const floor = current ? Number(current.min_required_version_code) : previousVersionCode;
  for (const value of [versionCode, floor]) {
    if (!Number.isInteger(value) || value < 1) throw new Error(`versionCode inválido: ${value}`);
  }
  const minimum = mandatory ? Math.max(floor, versionCode) : floor;
  // Um piso acima do APK publicado bloquearia até quem acabou de instalá-lo.
  if (minimum > versionCode) {
    throw new Error(`O mínimo exigido no banco (${floor}) é maior que o versionCode publicado (${versionCode}). Corrija min_required_version_code em app_update_config ou publique um versionCode maior. Nada foi gravado.`);
  }
  return {
    platform: 'android',
    // Desligar a regra no banco é a saída de emergência: uma publicação comum não a religa.
    enabled: mandatory || current?.enabled !== false,
    mandatory: mandatory || Boolean(current?.mandatory),
    latest_version: version,
    latest_version_code: versionCode,
    min_required_version_code: minimum,
    apk_url: apkUrl,
    message: 'Existe uma nova versão do aplicativo. Atualize para continuar usando o sistema.',
  };
}

// Uso: node scripts/build-update-config.mjs <resposta-atual.json>, com os dados da versão em variáveis de ambiente.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rows = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  // Sem saber a regra atual é melhor parar do que gravar uma mais fraca.
  if (!Array.isArray(rows)) throw new Error('Não foi possível ler a configuração atual');
  const env = process.env;
  process.stdout.write(JSON.stringify(buildUpdateConfig({
    current: rows[0] ?? null,
    mandatory: String(env.MANDATORY_UPDATE).toLowerCase() === 'true',
    version: env.VERSION,
    versionCode: Number(env.VERSION_CODE),
    previousVersionCode: Number(env.PREVIOUS_VERSION_CODE),
    apkUrl: env.APK_URL,
  })));
}
