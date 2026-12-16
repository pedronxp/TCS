import React from 'react';
import { Text } from 'react-native';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { AuthProvider, useAuth } from '../AuthContext';

// A primeira renderização de cada suíte carrega o React Native a frio e passa de 5 s.
jest.setTimeout(60000);
const mockRpc = jest.fn();
const mockGetSession = jest.fn();
const mockListener: { current?: (event: string, session: unknown) => void } = {};
const mockCache = new Map<string, string>();
const mockStored = new Map<string, string>();

// Coberto em services/__tests__/DocumentIdentityService.test.ts.
jest.mock('../../services/DocumentIdentityService', () => ({ refreshOwnDocumentIdentity: jest.fn(), getDocumentIdentity: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (key: string) => mockCache.get(key) ?? null,
  setItem: async (key: string, value: string) => { mockCache.set(key, value); },
  removeItem: async (key: string) => { mockCache.delete(key); },
}));
jest.mock('expo-secure-store', () => ({ getItemAsync: async (key: string) => mockStored.get(key) ?? null }));
jest.mock('../../utils/supabase', () => ({
  supabase: {
    rpc: (...args: unknown[]) => mockRpc(...args),
    auth: {
      storageKey: 'sb-test',
      getSession: () => mockGetSession(),
      signOut: jest.fn(async () => ({ error: null })),
      startAutoRefresh: jest.fn(),
      stopAutoRefresh: jest.fn(),
      onAuthStateChange: (callback: (event: string, session: unknown) => void) => {
        mockListener.current = callback;
        return { data: { subscription: { unsubscribe: jest.fn() } } };
      },
    },
  },
}));

const session = { user: { id: 'u1' }, refresh_token: 'refresh', access_token: 'access' };
const profile = { uid: 'u1', name: 'Agente', email: 'agente@exemplo.test', role: 'agent', municipio: 'Teste', isApproved: true };
const offline = { data: null, error: { message: 'TypeError: Network request failed' }, status: 0 };

function Probe() {
  const auth = useAuth();
  return <Text>{auth.loading ? 'carregando' : `${auth.session ? 'com-sessao' : 'sem-sessao'}|${auth.profile?.name ?? 'sem-perfil'}`}</Text>;
}
const renderProvider = () => render(<AuthProvider><Probe /></AuthProvider>);

beforeEach(() => {
  mockRpc.mockReset();
  mockGetSession.mockReset();
  mockCache.clear();
  mockStored.clear();
  mockCache.set('@profile_cache_u1', JSON.stringify(profile));
});

it('abre com o perfil em cache quando as RPCs falham por falta de rede', async () => {
  mockGetSession.mockResolvedValue({ data: { session }, error: null });
  mockRpc.mockResolvedValue(offline);
  renderProvider();
  expect(await screen.findByText('com-sessao|Agente')).toBeTruthy();
  expect(mockRpc).not.toHaveBeenCalledWith('reconcile_customer_identity');
});

it('recupera a sessão guardada quando o token venceu e não há rede', async () => {
  mockStored.set('sb-test', JSON.stringify(session));
  mockGetSession.mockResolvedValue({ data: { session: null }, error: { name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 } });
  renderProvider();
  expect(await screen.findByText('com-sessao|Agente')).toBeTruthy();
});

it('mantém o perfil quando o TOKEN_REFRESHED não consegue consultar o servidor', async () => {
  mockGetSession.mockResolvedValue({ data: { session }, error: null });
  mockRpc.mockImplementation(async (name: string) => name === 'get_my_user_profile' ? { data: profile, error: null, status: 200 } : { data: null, error: null, status: 200 });
  renderProvider();
  await screen.findByText('com-sessao|Agente');
  mockRpc.mockResolvedValue(offline);
  await act(async () => {
    mockListener.current?.('TOKEN_REFRESHED', session);
    await new Promise(resolve => setTimeout(resolve, 20));
  });
  await waitFor(() => expect(mockRpc.mock.calls.length).toBeGreaterThan(2));
  expect(screen.getByText('com-sessao|Agente')).toBeTruthy();
});
