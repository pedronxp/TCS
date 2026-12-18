import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import React from 'react';
import { Platform, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { ForceUpdateGate } from '../components/ForceUpdateGate';
import { AppUpdateBanner, AppUpdateProfileGroup } from '../components/update/AppUpdateBanner';
import { AppUpdateSheet } from '../components/update/AppUpdateSheet';
import { AppUpdateProvider } from '../context/AppUpdateContext';
import { downloadUpdate, installUpdate, isUpdateDownloaded } from '../services/AppUpdateInstaller';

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

  it('obrigatória bloqueia, mas espera a pessoa sair da vistoria aberta', async () => {
    mockRow = row(mandatory);
    mockPath = '/inspecoes/wizard';
    const screen = render(tree());
    await screen.findByText('App aberto');
    mockPath = '/dashboard';
    screen.rerender(tree());
    expect(screen.getByText('Atualização necessária')).toBeTruthy();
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

  it('sem internet e sem regra salva, o app abre normalmente', async () => {
    mockFails = true;
    mockOnline = false;
    const screen = render(tree());
    await screen.findByText('App aberto');
    expect(screen.queryByText('Atualização necessária')).toBeNull();
  });
});
