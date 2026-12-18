// Baixa o APK da versão nova para o cache do app e abre o instalador do Android.
// O Android confere a assinatura e sempre pede a confirmação da pessoa: nada é instalado sozinho.
import * as FileSystem from 'expo-file-system/legacy';
import { startActivityAsync } from 'expo-intent-launcher';

const PREFIX = 'tcs-update-';
const FLAG_GRANT_READ_URI_PERMISSION = 1;
/** Só as releases do TCS. O próprio GitHub redireciona daqui para o servidor de arquivos dele, sempre em https. */
const RELEASE_URL = /^https:\/\/github\.com\/pedronxp\/(TCS|TCS-apk-releases)\/releases\/download\/[\w.-]+\/[\w.-]+\.apk$/;

export interface DownloadProgress { received: number; total: number }
export interface UpdateDownload {
  /** true = arquivo pronto; false = cancelado. Falha de rede, de espaço ou de tamanho lança erro. */
  finished: Promise<boolean>;
  cancel: () => void;
}

const apkUri = (versionCode: number) => `${FileSystem.cacheDirectory}${PREFIX}${versionCode}.apk`;

/** O arquivo desta versão está completo? Com o tamanho declarado no banco, tem de ser exatamente ele. */
export async function isUpdateDownloaded(versionCode: number, expectedBytes: number | null): Promise<boolean> {
  const info = await FileSystem.getInfoAsync(apkUri(versionCode));
  return info.exists && info.size > 0 && (!expectedBytes || info.size === expectedBytes);
}

/** Apaga APKs baixados que não servem mais e restos de download interrompido. */
export async function cleanOldUpdates(keepVersionCode: number | null): Promise<void> {
  const dir = FileSystem.cacheDirectory;
  if (!dir) return;
  const keep = keepVersionCode === null ? null : `${PREFIX}${keepVersionCode}.apk`;
  const names = await FileSystem.readDirectoryAsync(dir);
  await Promise.all(names
    .filter(name => name.startsWith(PREFIX) && name !== keep)
    .map(name => FileSystem.deleteAsync(`${dir}${name}`, { idempotent: true })));
}

export function downloadUpdate(
  url: string,
  versionCode: number,
  expectedBytes: number | null,
  onProgress: (progress: DownloadProgress) => void,
): UpdateDownload {
  const target = apkUri(versionCode);
  // Só vira .apk depois de completo: um arquivo pela metade nunca chega ao instalador.
  const partial = `${target}.part`;
  let cancelled = false;
  // O tamanho declarado no banco manda; o informado pelo servidor só serve quando não há outro.
  let total = expectedBytes ?? 0;
  const task = FileSystem.createDownloadResumable(url, partial, {}, data => {
    if (!expectedBytes && data.totalBytesExpectedToWrite > 0) total = data.totalBytesExpectedToWrite;
    if (!cancelled) onProgress({ received: data.totalBytesWritten, total });
  });

  const run = async (): Promise<boolean> => {
    let finished = false;
    try {
      if (!RELEASE_URL.test(url)) throw new Error('update_url_not_allowed');
      const result = await task.downloadAsync();
      if (cancelled || !result) return false;
      if (result.status !== 200) throw new Error(`update_http_${result.status}`);
      const info = await FileSystem.getInfoAsync(partial);
      if (!info.exists || !info.size || (total > 0 && info.size !== total)) throw new Error('update_incomplete');
      await FileSystem.deleteAsync(target, { idempotent: true });
      await FileSystem.moveAsync({ from: partial, to: target });
      finished = true;
      return true;
    } catch (error) {
      if (cancelled) return false;
      throw error;
    } finally {
      if (!finished) await FileSystem.deleteAsync(partial, { idempotent: true }).catch(() => null);
    }
  };

  return {
    finished: run(),
    cancel: () => {
      cancelled = true;
      void task.cancelAsync().catch(() => null);
    },
  };
}

export async function installUpdate(versionCode: number): Promise<void> {
  const data = await FileSystem.getContentUriAsync(apkUri(versionCode));
  await startActivityAsync('android.intent.action.VIEW', {
    data,
    type: 'application/vnd.android.package-archive',
    flags: FLAG_GRANT_READ_URI_PERMISSION,
  });
}
