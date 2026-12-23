// O bloqueio obrigatório com o roteador de verdade: o que a pessoa digitou não pode se perder.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, Stack } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import React, { useState } from 'react';
import { AppState, Platform, Text, TextInput } from 'react-native';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { ForceUpdateGate } from '../components/ForceUpdateGate';
import { AppUpdateProvider } from '../context/AppUpdateContext';

let mockMandatory = false;
let mockFails = false;

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('expo-constants', () => ({
  ...jest.requireActual('expo-constants'),
  __esModule: true,
  default: { expoConfig: { version: '1.3.79', android: { versionCode: 85 } } },
}));
jest.mock('expo-haptics', () => ({ impactAsync: async () => undefined, selectionAsync: async () => undefined, ImpactFeedbackStyle: {} }));
jest.mock('expo-notifications', () => ({
  getLastNotificationResponse: () => null,
  clearLastNotificationResponse: () => undefined,
  addNotificationResponseReceivedListener: () => ({ remove: () => undefined }),
}));
jest.mock('../components/brand', () => ({ OpeningBoot: () => null, ProductIdentity: () => null }));
jest.mock('../utils/logger', () => ({ logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
jest.mock('../context/ConnectivityContext', () => ({ useConnectivity: () => ({ isConnected: true, isOnlineReal: true }) }));
jest.mock('../services/AppUpdateInstaller', () => ({
  cleanOldUpdates: async () => undefined,
  isUpdateDownloaded: async () => false,
  downloadUpdate: jest.fn(),
  installUpdate: jest.fn(),
}));
jest.mock('../utils/supabase', () => ({
  supabase: { from: () => {
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => (mockFails ? { data: null, error: new Error('offline') } : {
        data: {
          platform: 'android', enabled: true, mandatory: mockMandatory, latest_version: '1.3.80', latest_version_code: 86,
          min_required_version_code: 86, apk_url: 'https://github.com/pedronxp/TCS/releases/download/v1.3.80/a.apk',
        },
        error: null,
      }),
    };
    return query;
  } },
}));

function Layout() {
  return <AppUpdateProvider><ForceUpdateGate><Stack /></ForceUpdateGate></AppUpdateProvider>;
}
function InitialData() {
  const [value, setValue] = useState('');
  return <TextInput accessibilityLabel="Endereço" value={value} onChangeText={setValue} />;
}
const page = (name: string) => () => <Text>{name}</Text>;

const settle = () => act(async () => { await jest.advanceTimersByTimeAsync(20); }); // renderRouter liga os temporizadores falsos
const go = async (action: () => void) => { act(action); await settle(); };
/** Volta do segundo plano: o app consulta o servidor de novo. */
const resume = async () => {
  act(() => {
    const listeners = (AppState.addEventListener as jest.Mock).mock.calls.filter(call => call[0] === 'change').map(call => call[1]);
    listeners.forEach(listener => listener('background'));
    listeners.forEach(listener => listener('active'));
  });
  await settle();
};
const open = async () => {
  renderRouter({
    _layout: Layout,
    index: page('Início'),
    'inspecoes/dados-iniciais': InitialData,
    'inspecoes/selecao-formulario': page('Seleção'),
    'inspecoes/wizard': page('Formulário'),
    'inspecoes/resultado': page('Resultado'),
    'inspecoes/relatorio': page('Termo'),
    'inspecoes/ciencia': page('Ciência'),
  }, { initialUrl: '/' });
  await settle();
};
const isBlocked = () => screen.queryByText('Atualização necessária') !== null;

describe('atualização obrigatória durante a navegação', () => {
  const originalOs = Platform.OS;
  beforeAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' }); });
  afterAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOs }); });
  beforeEach(async () => {
    await AsyncStorage.clear();
    (AppState.addEventListener as jest.Mock).mockClear();
    mockMandatory = false;
    mockFails = false;
  });

  it('nos dados iniciais, depois de continuar sem internet: a consulta que dá certo não apaga o que foi digitado', async () => {
    mockMandatory = true;
    await open();
    mockFails = true;
    await resume();
    fireEvent.press(screen.getByText('Continuar sem internet'));
    await settle();
    await go(() => router.push('/inspecoes/dados-iniciais'));
    fireEvent.changeText(screen.getByLabelText('Endereço'), 'Rua das Flores, 10');
    mockFails = false;
    await resume();
    expect(isBlocked()).toBe(false);
    expect(screen.getByLabelText('Endereço').props.value).toBe('Rua das Flores, 10');
  });

  it('a vistoria em andamento vai até a ciência do morador, e o bloqueio aparece no Início', async () => {
    await open();
    await go(() => router.push('/inspecoes/dados-iniciais'));
    mockMandatory = true;
    await resume();
    for (const step of ['selecao-formulario', 'wizard'] as const) await go(() => router.push(`/inspecoes/${step}`));
    await go(() => router.replace('/inspecoes/resultado'));
    for (const step of ['relatorio', 'ciencia'] as const) await go(() => router.push(`/inspecoes/${step}`));
    expect(isBlocked()).toBe(false);
    expect(screen.getByText('Ciência')).toBeTruthy();
    await go(() => router.replace('/'));
    expect(isBlocked()).toBe(true);
  });

  it('terminada uma vistoria, abrir os dados iniciais de outra mostra o bloqueio', async () => {
    await open();
    await go(() => router.push('/inspecoes/wizard'));
    mockMandatory = true;
    await resume();
    await go(() => router.replace('/inspecoes/resultado'));
    expect(isBlocked()).toBe(false);
    await go(() => router.push('/inspecoes/dados-iniciais'));
    expect(isBlocked()).toBe(true);
    expect(screen.queryByLabelText('Endereço')).toBeNull();
  });
});
