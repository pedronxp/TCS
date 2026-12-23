import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import React from 'react';
import { AppState, Platform, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { ForceUpdateGate } from '../components/ForceUpdateGate';
import { AppUpdateBanner, AppUpdateProfileGroup } from '../components/update/AppUpdateBanner';
import { AppUpdateSheet } from '../components/update/AppUpdateSheet';
import { AppUpdateProvider } from '../context/AppUpdateContext';
import { cleanOldUpdates, downloadUpdate, installUpdate, isUpdateDownloaded } from '../services/AppUpdateInstaller';

let mockRow: Record<string, unknown> | null = null;
let mockFails = false;
let mockOnline = true;
let mockPath = '/dashboard';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.3.79', android: { versionCode: 85 } } } }));
jest.mock('expo-haptics', () => ({ impactAsync: async () => undefined, selectionAsync: async () => undefined, ImpactFeedbackStyle: {} }));
jest.mock('expo-router', () => ({ usePathname: () => mockPath }));
jest.mock('expo-notifications', () => ({
  getLastNotificationResponse: jest.fn(() => null),
  clearLastNotificationResponse: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../components/brand', () => ({ OpeningBoot: () => null, ProductIdentity: () => null }));
jest.mock('../utils/logger', () => ({ logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
jest.mock('../context/ConnectivityContext', () => ({ useConnectivity: () => ({ isConnected: mockOnline, isOnlineReal: mockOnline }) }));
jest.mock('../utils/supabase', () => ({
  supabase: { from: () => {
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => (mockFails ? { data: null, error: new Error('offline') } : { data: mockRow, error: null }),
    };
    return query;
  } },
}));
jest.mock('../services/AppUpdateInstaller', () => ({
  cleanOldUpdates: jest.fn(async () => undefined),
  isUpdateDownloaded: jest.fn(async () => false),
  downloadUpdate: jest.fn(),
  installUpdate: jest.fn(async () => undefined),
}));

const row = (over: Record<string, unknown> = {}) => ({
  platform: 'android', enabled: true, mandatory: false, latest_version: '1.3.80', latest_version_code: 86,
  min_required_version_code: 85, apk_url: 'https://example.com/app.apk', message: null,
  release_notes: 'Novo: mapa mais rápido.\nCorreção: fotos voltam a subir.', apk_size_bytes: 86_000_000, details_version_code: 86, ...over,
});
const mandatory = { mandatory: true, min_required_version_code: 86 };

const tree = () => (
  <AppUpdateProvider>
    <ForceUpdateGate>
      <Text>App aberto</Text>
      <AppUpdateBanner />
      <AppUpdateProfileGroup />
      <AppUpdateSheet />
    </ForceUpdateGate>
  </AppUpdateProvider>
);
const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });

describe('atualização do app', () => {
  const originalOs = Platform.OS;
  beforeAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' }); });
  afterAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOs }); });
  beforeEach(async () => {
    jest.clearAllMocks();
    (Notifications.getLastNotificationResponse as jest.Mock).mockReturnValue(null);
    (isUpdateDownloaded as jest.Mock).mockResolvedValue(false);
    await AsyncStorage.clear();
    mockRow = row();
    mockFails = false;
    mockOnline = true;
    mockPath = '/dashboard';
  });

  it('opcional: mostra a faixa, abre a folha com as novidades e não bloqueia', async () => {
    const screen = render(tree());
    await screen.findByText('Nova versão disponível');
    expect(screen.getByText('App aberto')).toBeTruthy();
    fireEvent.press(screen.getByText('Atualizar'));
    expect(screen.getByText('Mapa mais rápido.')).toBeTruthy();
    expect(screen.getByText('Você usa a 1.3.79 · 86 MB')).toBeTruthy();
  });

  it('o X esconde a faixa só desta versão; o Perfil continua avisando', async () => {
    const screen = render(tree());
    await screen.findByText('Nova versão disponível');
    fireEvent.press(screen.getByLabelText('Dispensar aviso'));
    expect(screen.queryByText('Nova versão disponível')).toBeNull();
    expect(screen.getByText('Versão 1.3.80 disponível')).toBeTruthy();
    screen.unmount();

    const again = render(tree());
    await again.findByText('Versão 1.3.80 disponível');
    await flush();
    expect(again.queryByText('Nova versão disponível')).toBeNull();
    again.unmount();

    mockRow = row({ latest_version: '1.3.81', latest_version_code: 87 });
    const next = render(tree());
    await next.findByText('Nova versão disponível');
  });

  it('não mostra novidades de outra versão nem quebra sem as colunas novas', async () => {
    mockRow = row({ details_version_code: 85 });
    const screen = render(tree());
    fireEvent.press(await screen.findByText('Atualizar'));
    expect(screen.queryByText('Mapa mais rápido.')).toBeNull();
    expect(screen.getByText('Você usa a 1.3.79')).toBeTruthy();
  });

  it('o toque na notificação abre a folha, mesmo com o app fechado', async () => {
    (Notifications.getLastNotificationResponse as jest.Mock).mockReturnValue({ notification: { request: { content: { data: { tipo: 'app_update' } } } } });
    mockRow = row({ latest_version: '1.3.79', latest_version_code: 85 });
    const screen = render(tree());
    await screen.findByText('O app está atualizado');
    expect(Notifications.clearLastNotificationResponse).toHaveBeenCalled();
  });

  it('baixa, mostra o andamento e abre o instalador', async () => {
    let finish: (ok: boolean) => void = () => undefined;
    (downloadUpdate as jest.Mock).mockImplementation((_url, _code, _size, onProgress) => {
      onProgress({ received: 34_000_000, total: 86_000_000 });
      return { finished: new Promise(resolve => { finish = resolve; }), cancel: jest.fn() };
    });
    const screen = render(tree());
    fireEvent.press(await screen.findByText('Atualizar'));
    await flush();
    fireEvent.press(screen.getByText('Baixar atualização'));
    await waitFor(() => expect(screen.getAllByText('34 de 86 MB').length).toBe(2)); // folha e faixa
    (isUpdateDownloaded as jest.Mock).mockResolvedValue(true);
    await act(async () => finish(true));
    expect(screen.getByText('Download concluído')).toBeTruthy();
    await act(async () => { fireEvent.press(screen.getAllByText('Instalar')[0]); });
    expect(installUpdate).toHaveBeenCalledWith(86);
  });

  it('falha no download oferece tentar de novo e o navegador', async () => {
    (downloadUpdate as jest.Mock).mockImplementation(() => ({ finished: Promise.reject(new Error('network')), cancel: jest.fn() }));
    const screen = render(tree());
    fireEvent.press(await screen.findByText('Atualizar'));
    await flush();
    await act(async () => { fireEvent.press(screen.getByText('Baixar atualização')); });
    expect(screen.getByText('Baixar pelo navegador')).toBeTruthy();
    expect(screen.getAllByText('Tentar de novo').length).toBe(2);
  });

  it('com a regra já valendo, abrir direto numa etapa da vistoria também é bloqueado', async () => {
    mockRow = row(mandatory);
    mockPath = '/inspecoes/dados-iniciais';
    const screen = render(tree());
    await screen.findByText('Atualização necessária');
    expect(screen.queryByText('App aberto')).toBeNull();
  });

  it('obrigatória sem internet deixa continuar e volta a bloquear com a conexão', async () => {
    mockRow = row(mandatory);
    const online = render(tree());
    await online.findByText('Atualização necessária');
    online.unmount();

    mockFails = true;
    mockOnline = false;
    const screen = render(tree());
    fireEvent.press(await screen.findByText('Continuar sem internet'));
    expect(screen.getByText('App aberto')).toBeTruthy();

    mockFails = false;
    mockOnline = true;
    screen.rerender(tree());
    await screen.findByText('Atualização necessária');
  });

  describe('saídas da tela obrigatória', () => {
    const blocked = async () => {
      mockRow = row(mandatory);
      const screen = render(tree());
      await screen.findByText('Atualização necessária');
      await flush();
      return screen;
    };
    /** Abre já sem resposta do servidor, com a regra salva de uma abertura anterior. A rede parece boa. */
    const blockedFromCache = async () => {
      (await blocked()).unmount();
      mockFails = true;
      return blocked();
    };
    /** Volta do segundo plano. */
    const resume = () => act(async () => {
      const listeners = (AppState.addEventListener as jest.Mock).mock.calls.filter(call => call[0] === 'change').map(call => call[1]);
      listeners.forEach(listener => listener('background'));
      listeners.forEach(listener => listener('active'));
    });

    it('o instalador voltou sem instalar: baixar de novo ou pelo navegador', async () => {
      (isUpdateDownloaded as jest.Mock).mockResolvedValue(true);
      (downloadUpdate as jest.Mock).mockReturnValue({ finished: new Promise(() => undefined), cancel: jest.fn() });
      const screen = await blocked();
      expect(screen.getByText('Download concluído')).toBeTruthy();
      expect(screen.getByText('Baixar de novo')).toBeTruthy();
      expect(screen.getByText('Baixar pelo navegador')).toBeTruthy();
      expect(screen.queryByText('Continuar sem internet')).toBeNull();
      await act(async () => { fireEvent.press(screen.getByText('Instalar')); });
      expect(screen.getByText('A atualização não foi instalada')).toBeTruthy();
      expect(screen.getByText('Baixar pelo navegador')).toBeTruthy();
      await act(async () => { fireEvent.press(screen.getByText('Baixar de novo')); });
      expect(downloadUpdate).toHaveBeenCalledTimes(1);
    });

    it('com o arquivo pronto e sem internet, também dá para continuar', async () => {
      (isUpdateDownloaded as jest.Mock).mockResolvedValue(true);
      (await blocked()).unmount();
      mockFails = true;
      mockOnline = false;
      const screen = await blocked();
      expect(screen.getByText('Instalar')).toBeTruthy();
      expect(screen.getByText('Continuar sem internet')).toBeTruthy();
      await act(async () => { fireEvent.press(screen.getByText('Instalar')); });
      expect(screen.getByText('Continuar sem internet')).toBeTruthy();
    });

    it('com o arquivo pronto e o servidor mudo, oferece todas as saídas', async () => {
      (isUpdateDownloaded as jest.Mock).mockResolvedValue(true);
      const screen = await blockedFromCache();
      for (const label of ['Instalar', 'Baixar de novo', 'Baixar pelo navegador', 'Continuar sem internet']) {
        expect(screen.getByText(label)).toBeTruthy();
      }
    });

    describe('ritmo do download', () => {
      /** Recebe bytes a cada segundo, no ritmo pedido, e devolve a tela. */
      const downloading = async (run: (screen: Awaited<ReturnType<typeof blocked>>, receive: (bytesPerSecond: number, seconds: number) => void) => Promise<void> | void) => {
        let onProgress: (progress: { received: number; total: number }) => void = () => undefined;
        let stop: (done: boolean) => void = () => undefined;
        (downloadUpdate as jest.Mock).mockImplementation((_url, _code, _size, listener) => {
          onProgress = listener;
          return { finished: new Promise(resolve => { stop = resolve; }), cancel: () => stop(false) };
        });
        const screen = await blocked();
        jest.useFakeTimers();
        let received = 0;
        try {
          await act(async () => { fireEvent.press(screen.getByText('Baixar atualização')); });
          await run(screen, (bytesPerSecond, seconds) => {
            for (let i = 0; i < seconds; i += 1) {
              act(() => { jest.advanceTimersByTime(1_000); received += bytesPerSecond; onProgress({ received, total: 86_000_000 }); });
            }
          });
        } finally {
          screen.unmount();
          jest.useRealTimers();
        }
      };

      it('lento por 20 segundos oferece as saídas, mesmo sem parar, e elas somem se acelerar', () => downloading((screen, receive) => {
        receive(5_000, 19);
        expect(screen.queryByText('Continuar sem internet')).toBeNull();
        receive(5_000, 1);
        expect(screen.getByText('Download lento')).toBeTruthy();
        expect(screen.getByText('Baixar pelo navegador')).toBeTruthy();
        expect(screen.getByText('Continuar sem internet')).toBeTruthy();
        receive(1_000_000, 20);
        expect(screen.queryByText('Download lento')).toBeNull();
      }));

      it('cancelar um download lento mantém as saídas, sem esperar os 20 segundos', () => downloading(async (screen, receive) => {
        receive(5_000, 4);
        await act(async () => { fireEvent.press(screen.getByText('Cancelar')); });
        expect(screen.getByText('Baixar atualização')).toBeTruthy();
        expect(screen.getByText('Baixar pelo navegador')).toBeTruthy();
        fireEvent.press(screen.getByText('Continuar sem internet'));
        expect(screen.getByText('App aberto')).toBeTruthy();
      }));

      it('cancelar um download rápido oferece só o navegador: não é atalho para pular a atualização', () => downloading(async (screen, receive) => {
        receive(1_000_000, 25);
        await act(async () => { fireEvent.press(screen.getByText('Cancelar')); });
        expect(screen.getByText('Baixar pelo navegador')).toBeTruthy();
        expect(screen.queryByText('Continuar sem internet')).toBeNull();
      }));
    });

    it('sinal fraco: sem resposta do servidor, oferece navegador e continuar sem esperar o teste de conexão', async () => {
      const screen = await blockedFromCache();
      expect(screen.getByText('Conexão instável')).toBeTruthy();
      expect(screen.getByText('Baixar pelo navegador')).toBeTruthy();
      expect(screen.getByText('Continuar sem internet')).toBeTruthy();
    });

    it('com internet boa, não oferece continuar', async () => {
      const screen = await blocked();
      expect(screen.queryByText('Continuar sem internet')).toBeNull();
    });

    it('download que falhou deixa continuar', async () => {
      (downloadUpdate as jest.Mock).mockImplementation(() => ({ finished: Promise.reject(new Error('network')), cancel: jest.fn() }));
      const screen = await blocked();
      await act(async () => { fireEvent.press(screen.getByText('Baixar atualização')); });
      expect(screen.getByText('Baixar pelo navegador')).toBeTruthy();
      fireEvent.press(screen.getByText('Continuar sem internet'));
      expect(screen.getByText('App aberto')).toBeTruthy();
    });

    it('download parado por 10 segundos oferece as saídas, e elas somem quando ele volta a andar', async () => {
      let onProgress: (progress: { received: number; total: number }) => void = () => undefined;
      (downloadUpdate as jest.Mock).mockImplementation((_url, _code, _size, listener) => {
        onProgress = listener;
        return { finished: new Promise(() => undefined), cancel: jest.fn() };
      });
      const screen = await blocked();
      jest.useFakeTimers();
      try {
        await act(async () => { fireEvent.press(screen.getByText('Baixar atualização')); });
        act(() => { jest.advanceTimersByTime(9_000); });
        expect(screen.queryByText('Continuar sem internet')).toBeNull();
        act(() => { jest.advanceTimersByTime(1_000); });
        expect(screen.getByText('O download parou')).toBeTruthy();
        expect(screen.getByText('Baixar pelo navegador')).toBeTruthy();
        expect(screen.getByText('Continuar sem internet')).toBeTruthy();
        act(() => onProgress({ received: 1_000_000, total: 86_000_000 }));
        expect(screen.queryByText('O download parou')).toBeNull();
      } finally {
        screen.unmount();
        jest.useRealTimers();
      }
    });

    it('a escolha de continuar vale até uma consulta dar certo, e então o bloqueio volta', async () => {
      const screen = await blockedFromCache(); // a rede ainda parece boa, como nos segundos após a queda
      fireEvent.press(screen.getByText('Continuar sem internet'));
      await flush();
      expect(screen.getByText('App aberto')).toBeTruthy();

      await resume(); // consulta falha: continua liberado
      await flush();
      expect(screen.getByText('App aberto')).toBeTruthy();

      mockFails = false;
      await resume(); // consulta deu certo, sem o teste de conexão mudar
      await screen.findByText('Atualização necessária');
    });

    it('a consulta se repete sozinha enquanto o servidor não responde', async () => {
      (await blocked()).unmount();
      mockFails = true;
      jest.useFakeTimers();
      const screen = render(tree());
      try {
        await act(async () => { await jest.advanceTimersByTimeAsync(10); });
        fireEvent.press(screen.getByText('Continuar sem internet'));
        expect(screen.getByText('App aberto')).toBeTruthy();
        mockFails = false;
        await act(async () => { await jest.advanceTimersByTimeAsync(61_000); });
        expect(screen.getByText('Atualização necessária')).toBeTruthy();
      } finally {
        screen.unmount();
        jest.useRealTimers();
      }
    });

    it('versão nova durante o download descarta o arquivo da antiga', async () => {
      let finish: (ok: boolean) => void = () => undefined;
      const cancel = jest.fn();
      (downloadUpdate as jest.Mock).mockImplementation(() => ({ finished: new Promise(resolve => { finish = resolve; }), cancel }));
      const screen = await blocked();
      await act(async () => { fireEvent.press(screen.getByText('Baixar atualização')); });
      mockRow = row({ ...mandatory, latest_version: '1.3.81', latest_version_code: 87, min_required_version_code: 87 });
      await resume();
      await flush();
      expect(cancel).toHaveBeenCalled();
      await act(async () => finish(true)); // mesmo que o antigo termine antes de cancelar
      expect(screen.queryByText('Download concluído')).toBeNull();
      await act(async () => { fireEvent.press(screen.getByText('Baixar atualização')); });
      expect((downloadUpdate as jest.Mock).mock.calls.map(call => call[1])).toEqual([86, 87]);
    });

    it('o download espera a limpeza em andamento terminar', async () => {
      let cleaned: () => void = () => undefined;
      (cleanOldUpdates as jest.Mock).mockImplementationOnce(() => new Promise<void>(resolve => { cleaned = resolve; }));
      (downloadUpdate as jest.Mock).mockReturnValue({ finished: new Promise(() => undefined), cancel: jest.fn() });
      const screen = await blocked();
      expect(cleanOldUpdates).toHaveBeenCalledTimes(1);
      await act(async () => { fireEvent.press(screen.getByText('Baixar atualização')); });
      expect(screen.getByText('Baixando…')).toBeTruthy();
      expect(downloadUpdate).not.toHaveBeenCalled();
      await act(async () => cleaned());
      expect(downloadUpdate).toHaveBeenCalledTimes(1);
      expect(cleanOldUpdates).toHaveBeenCalledTimes(1);
    });
  });

  it('sem internet e sem regra salva, o app abre normalmente', async () => {
    mockFails = true;
    mockOnline = false;
    const screen = render(tree());
    await screen.findByText('App aberto');
    expect(screen.queryByText('Atualização necessária')).toBeNull();
  });
});
