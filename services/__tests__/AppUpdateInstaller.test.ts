import * as FileSystem from 'expo-file-system/legacy';
import { startActivityAsync } from 'expo-intent-launcher';
import { cleanOldUpdates, downloadUpdate, installUpdate, isUpdateDownloaded } from '../AppUpdateInstaller';

jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  createDownloadResumable: jest.fn(),
  getInfoAsync: jest.fn(),
  deleteAsync: jest.fn(async () => undefined),
  moveAsync: jest.fn(async () => undefined),
  readDirectoryAsync: jest.fn(),
  getContentUriAsync: jest.fn(async () => 'content://tcs/update.apk'),
}));
jest.mock('expo-intent-launcher', () => ({ startActivityAsync: jest.fn(async () => ({ resultCode: 0 })) }));

const fs = FileSystem as jest.Mocked<typeof FileSystem>;
const URL = 'https://github.com/pedronxp/TCS/releases/download/v1.3.80/TCS-Relatorio-de-Risco-1.3.80-vc86.apk';

function task(result: unknown, total = 100) {
  fs.createDownloadResumable.mockImplementation(((_url: string, _file: string, _options: unknown, onData: (data: unknown) => void) => ({
    downloadAsync: async () => {
      onData({ totalBytesWritten: 50, totalBytesExpectedToWrite: total });
      if (result instanceof Error) throw result;
      return result;
    },
    cancelAsync: async () => undefined,
  })) as never);
}

describe('AppUpdateInstaller', () => {
  beforeEach(() => jest.clearAllMocks());

  it('só entrega o .apk depois do download completo', async () => {
    task({ status: 200 });
    fs.getInfoAsync.mockResolvedValue({ exists: true, size: 100 } as never);
    const onProgress = jest.fn();
    await expect(downloadUpdate(URL, 86, null, onProgress).finished).resolves.toBe(true);
    expect(onProgress).toHaveBeenCalledWith({ received: 50, total: 100 });
    expect(fs.moveAsync).toHaveBeenCalledWith({ from: 'file:///cache/tcs-update-86.apk.part', to: 'file:///cache/tcs-update-86.apk' });
  });

  it.each([
    ['arquivo incompleto', { status: 200 }, 60],
    ['erro do servidor', { status: 404 }, 100],
    ['queda da conexão', new Error('network'), 60],
  ])('falha e apaga o pedaço baixado: %s', async (_name, result, size) => {
    task(result);
    fs.getInfoAsync.mockResolvedValue({ exists: true, size } as never);
    await expect(downloadUpdate(URL, 86, null, jest.fn()).finished).rejects.toThrow();
    expect(fs.moveAsync).not.toHaveBeenCalled();
    expect(fs.deleteAsync).toHaveBeenCalledWith('file:///cache/tcs-update-86.apk.part', { idempotent: true });
  });

  it('cancelar não vira erro', async () => {
    task(new Error('canceled'));
    const download = downloadUpdate(URL, 86, null, jest.fn());
    download.cancel();
    await expect(download.finished).resolves.toBe(false);
    expect(fs.deleteAsync).toHaveBeenCalledWith('file:///cache/tcs-update-86.apk.part', { idempotent: true });
  });

  it.each([
    'http://github.com/pedronxp/TCS/releases/download/v1/a.apk',
    'https://example.com/pedronxp/TCS/releases/download/v1/a.apk',
    'https://github.com.example.com/pedronxp/TCS/releases/download/v1/a.apk',
    'https://github.com/outro/TCS/releases/download/v1/a.apk',
    'https://github.com/pedronxp/TCS/releases/download/../../../../outro/a.apk',
  ])('só baixa das releases do TCS: recusa %s', async url => {
    task({ status: 200 });
    fs.getInfoAsync.mockResolvedValue({ exists: true, size: 100 } as never);
    await expect(downloadUpdate(url, 86, null, jest.fn()).finished).rejects.toThrow('update_url_not_allowed');
    expect(fs.moveAsync).not.toHaveBeenCalled();
  });

  it('o tamanho declarado no banco vale mais que o informado pelo servidor', async () => {
    task({ status: 200 }, 60);
    fs.getInfoAsync.mockResolvedValue({ exists: true, size: 60 } as never);
    const onProgress = jest.fn();
    await expect(downloadUpdate(URL, 86, 100, onProgress).finished).rejects.toThrow('update_incomplete');
    expect(onProgress).toHaveBeenCalledWith({ received: 50, total: 100 });
    expect(fs.moveAsync).not.toHaveBeenCalled();
    await expect(isUpdateDownloaded(86, 100)).resolves.toBe(false);
    await expect(isUpdateDownloaded(86, 60)).resolves.toBe(true);
    await expect(isUpdateDownloaded(86, null)).resolves.toBe(true);
  });

  it('apaga só os APKs antigos', async () => {
    fs.readDirectoryAsync.mockResolvedValue(['tcs-update-85.apk', 'tcs-update-86.apk', 'tcs-update-86.apk.part', 'foto.webp']);
    await cleanOldUpdates(86);
    expect(fs.deleteAsync.mock.calls.map(call => call[0])).toEqual(['file:///cache/tcs-update-85.apk', 'file:///cache/tcs-update-86.apk.part']);
  });

  it('abre o instalador com permissão de leitura do arquivo', async () => {
    await installUpdate(86);
    expect(startActivityAsync).toHaveBeenCalledWith('android.intent.action.VIEW', {
      data: 'content://tcs/update.apk', type: 'application/vnd.android.package-archive', flags: 1,
    });
  });
});
