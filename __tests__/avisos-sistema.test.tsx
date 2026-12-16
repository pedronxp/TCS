import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import AvisosScreen from '../app/(panel)/avisos';
import { supabase } from '../utils/supabase';
import { destinoDoAviso, ehAvisoDeCobranca } from '../utils/inboxAvisos';

const mockAtualizarBadge = jest.fn(() => Promise.resolve());

jest.mock('expo-router', () => {
  const React = require('react');
  return {
    router: { push: jest.fn(), back: jest.fn() },
    useFocusEffect: (efeito: () => void | (() => void)) => React.useEffect(efeito, []),
  };
});
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: require('react-native').View }));
jest.mock('@react-native-async-storage/async-storage', () => {
  const memoria = new Map<string, string>();
  return {
    getItem: jest.fn(async (k: string) => memoria.get(k) ?? null),
    setItem: jest.fn(async (k: string, v: string) => { memoria.set(k, v); }),
    removeItem: jest.fn(async (k: string) => { memoria.delete(k); }),
  };
});
jest.mock('../utils/useBottomTabPadding', () => ({ useBottomTabPadding: () => 0 }));
jest.mock('../context/ThemeContext', () => ({ useTheme: () => ({ theme: {} }) }));
jest.mock('../context/AuthContext', () => ({
  useAuth: () => ({ profile: { uid: 'u-ana', role: 'agent', organizationId: 'org-1', name: 'Ana' } }),
}));
jest.mock('../context/ConnectivityContext', () => ({ useConnectivity: () => ({ isOnlineReal: true }) }));
jest.mock('../context/NotificationContext', () => ({
  useNotifications: () => ({
    atualizarBadge: mockAtualizarBadge,
    hasPermission: true,
    pushSupported: true,
    solicitarPermissao: jest.fn(),
  }),
}));
jest.mock('../context/SubscriptionContext', () => ({
  useSubscription: () => ({ context: null, loading: false, hasFeature: () => true }),
}));
jest.mock('../services/MobileAccessService', () => ({
  resolveMobileOrganizationAccess: () => ({ organizationId: 'org-1', requiresOrganizationLink: false }),
}));
jest.mock('../components/BottomNavBar', () => ({ getNavTabs: () => [{ key: 'avisos' }], useNavTabsInput: () => null }));
jest.mock('../utils/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('../components/ui', () => {
  const { Text, View } = require('react-native');
  const Passa = ({ children }: { children?: React.ReactNode }) => <View>{children}</View>;
  return {
    ActionMenu: () => null,
    Badge: ({ label }: { label: string }) => <Text>{label}</Text>,
    Button: () => null,
    EmptyState: ({ title }: { title: string }) => <Text>{title}</Text>,
    IconTile: () => null,
    InsetGroup: ({ header, children }: { header?: string; children?: React.ReactNode }) => (
      <View>{header ? <Text>{header}</Text> : null}{children}</View>
    ),
    LargeTitle: ({ subtitle }: { subtitle?: string }) => <Text>{subtitle}</Text>,
    LoadingState: () => null,
    Segmented: ({ options }: { options: Array<{ label: string }> }) => <Passa>{options.map((o) => <Text key={o.label}>{o.label}</Text>)}</Passa>,
    StateBanner: () => null,
  };
});

const INBOX = {
  unread_count: 3,
  items: [
    {
      id: 'ev-qe', module_key: 'qe', event_type: 'qe.review_returned', severity: 'warning',
      title: 'Vistoria devolvida para correção', body: 'Sua vistoria em Rua A, 10 precisa de correção.',
      created_at: '2026-12-15T10:00:00Z', read_at: null, entity_type: 'qe_review', entity_id: 'rev-1',
      payload: { vistoria_id: 'vis-9', revisao_id: 'rev-1' },
    },
    {
      id: 'ev-sup', module_key: 'support', event_type: 'support.ticket_reply', severity: 'info',
      title: 'Resposta no seu chamado', body: 'TCS-12 — Acesso: toque para acompanhar.',
      created_at: '2026-12-14T09:00:00Z', read_at: '2026-12-14T09:30:00Z', entity_type: 'support_ticket', entity_id: 'tk-3',
      payload: { ticket_id: 'tk-3' },
    },
    {
      id: 'ev-bill', module_key: 'billing', event_type: 'billing.notice', severity: 'warning',
      title: 'Fatura disponível', body: 'Sua fatura vence amanhã.',
      created_at: '2026-12-15T08:00:00Z', read_at: null,
    },
  ],
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(supabase.rpc).mockImplementation(((nome: string) => {
    if (nome === 'portal_list_comunicados') return Promise.resolve({ data: [], error: null });
    if (nome === 'get_my_inbox') return Promise.resolve({ data: INBOX, error: null });
    return Promise.resolve({ data: null, error: null });
  }) as never);
});

describe('avisos do sistema', () => {
  it('mostra QE e suporte em "Do sistema", sem cobrança, e o selo conta o mesmo que a tela', async () => {
    render(<AvisosScreen />);
    expect(await screen.findByText('Do sistema · 2')).toBeTruthy();
    expect(screen.getByText('Vistoria devolvida para correção')).toBeTruthy();
    expect(screen.getByText('Resposta no seu chamado')).toBeTruthy();
    expect(screen.queryByText('Fatura disponível')).toBeNull();
    // Um não lido visível (a devolução); a cobrança não conta.
    expect(screen.getByText('Não lidos 1')).toBeTruthy();
    await waitFor(() => expect(mockAtualizarBadge).toHaveBeenLastCalledWith(1));
  });

  it('ao tocar, abre a vistoria e registra a leitura pela RPC do inbox', async () => {
    render(<AvisosScreen />);
    fireEvent.press(await screen.findByLabelText(/Vistoria devolvida para correção/));
    expect(router.push).toHaveBeenCalledWith('/(panel)/inspecoes/vis-9');
    await waitFor(() => expect(supabase.rpc).toHaveBeenCalledWith('mark_inbox_message_read', {
      p_event_id: 'ev-qe',
      p_workspace_kind: 'organization',
    }));
    await waitFor(() => expect(mockAtualizarBadge).toHaveBeenLastCalledWith(0));
  });

  it('a resposta do suporte abre o chamado', async () => {
    render(<AvisosScreen />);
    fireEvent.press(await screen.findByLabelText(/Resposta no seu chamado/));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/(panel)/suporte/[id]', params: { id: 'tk-3' } });
  });
});

describe('regras do inbox', () => {
  it('reconhece aviso de cobrança pelo módulo ou pelo evento', () => {
    expect(ehAvisoDeCobranca({ module_key: 'billing' })).toBe(true);
    expect(ehAvisoDeCobranca({ module_key: 'system', event_type: 'billing.overdue' })).toBe(true);
    expect(ehAvisoDeCobranca({ module_key: 'qe', event_type: 'qe.review_returned' })).toBe(false);
  });

  it('sem id no aviso não há destino', () => {
    expect(destinoDoAviso({ module_key: 'notifications', payload: {} })).toBeNull();
  });
});
