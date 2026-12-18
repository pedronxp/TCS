import * as FileSystem from 'expo-file-system/legacy';
import { startActivityAsync } from 'expo-intent-launcher';
import { cleanOldUpdates, downloadUpdate, installUpdate } from '../AppUpdateInstaller';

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
const URL = 'https://example.com/app.apk';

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
  });

  it('recusa endereço sem https', async () => {
    task({ status: 200 });
    await expect(downloadUpdate('http://example.com/app.apk', 86, null, jest.fn()).finished).rejects.toThrow('update_url_not_https');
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
