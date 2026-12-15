import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { BottomNavBarInner, getNavTabs, isNavBarVisible, type NavTabsInput } from '../BottomNavBar';

let mockBadge = 0;
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, usePathname: () => '/dashboard' }));
jest.mock('../../context/AuthContext', () => ({ useAuth: () => ({ profile: null }) }));
jest.mock('../../context/SubscriptionContext', () => ({ useSubscription: () => ({ context: null, hasFeature: () => true }) }));
jest.mock('../../context/OwnerExperienceContext', () => ({ useOwnerExperience: () => ({ mode: null }) }));
jest.mock('../../context/NotificationContext', () => ({ useNotifications: () => ({ badgeCount: mockBadge }) }));
jest.mock('../../utils/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../../context/ThemeContext', () => ({ useTheme: () => ({ theme: {}, isDark: false }) }));

const labels = (input: NavTabsInput) => getNavTabs(input).map(tab => tab.label);
const FIELD = ['mobile.inspection.manage', 'mobile.map.read'];

beforeEach(() => { mockBadge = 0; jest.clearAllMocks(); });

describe('abas por papel (navegação aprovada)', () => {
  it.each<[string, NavTabsInput, string[]]>([
    ['agente', { role: 'agent' }, ['Início', 'Vistorias', 'Mapa', 'Avisos', 'Mais']],
    ['supervisor', { role: 'supervisor' }, ['Início', 'Vistorias', 'Mapa', 'Qualidade', 'Mais']],
    ['admin municipal', { role: 'admin' }, ['Início', 'Mapa', 'Avisos', 'Mais']],
    ['master', { role: 'master_admin' }, ['Início', 'Municípios', 'Mapa', 'Avisos', 'Mais']],
    ['proprietário', { role: 'owner', ownerMode: 'follow' }, ['Início', 'Municípios', 'Mapa', 'Qualidade', 'Mais']],
    ['proprietário operando', { role: 'owner', ownerMode: 'operate' }, ['Início', 'Vistorias', 'Mapa', 'Mais']],
    ['programador sem mapa', { role: 'developer' }, ['Início', 'Mais']],
    ['programador com campo', { role: 'developer', permissions: FIELD }, ['Início', 'Mapa', 'Mais']],
    ['suporte', { role: 'support' }, ['Início', 'Perfil', 'Mais']],
    ['auditor com campo', { role: 'auditor', permissions: FIELD }, ['Início', 'Vistorias', 'Mapa', 'Mais']],
  ])('%s', (_nome, input, esperado) => {
    expect(labels(input)).toEqual(esperado);
  });

  it('troca Avisos por Perfil sem organização ou com avisos desligados', () => {
    expect(labels({ role: 'agent', hasOrganization: false })).toEqual(['Início', 'Vistorias', 'Mapa', 'Perfil', 'Mais']);
    expect(labels({ role: 'admin', noticesEnabled: false })).toEqual(['Início', 'Mapa', 'Perfil', 'Mais']);
  });

  it('nunca passa de cinco abas', () => {
    for (const role of ['agent', 'supervisor', 'admin', 'master_admin', 'owner', 'developer', 'support']) {
      expect(getNavTabs({ role, permissions: FIELD }).length).toBeLessThanOrEqual(5);
    }
  });
});

describe('barra', () => {
  it('mostra os selos de Avisos e Qualidade e abre a rota da aba', () => {
    mockBadge = 3;
    render(<BottomNavBarInner role="agent" pathname="/dashboard" />);
    expect(screen.getByLabelText('Avisos, 3 não lidos')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Mapa'));
    expect(router.push).toHaveBeenCalledWith('/(panel)/mapas');

    render(<BottomNavBarInner role="supervisor" pathname="/supervisor" qualityCount={4} />);
    expect(screen.getByLabelText('Qualidade, 4 não lidos')).toBeTruthy();
  });

  it('some nas telas de fluxo e marca a aba atual', () => {
    expect(isNavBarVisible('/inspecoes/wizard')).toBe(false);
    expect(isNavBarVisible('/inspecoes/resultado')).toBe(false);
    expect(isNavBarVisible('/qe/123')).toBe(false);
    render(<BottomNavBarInner role="master_admin" pathname="/master/municipios" />);
    expect(screen.getByLabelText('Municípios').props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByLabelText('Início').props.accessibilityState).toEqual({ selected: false });
  });
});
