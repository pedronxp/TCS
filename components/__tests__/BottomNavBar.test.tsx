import React from 'react';
import { BackHandler } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { BottomNavBarInner, activeTabKey, getNavTabs, isNavBarVisible, type NavTabsInput } from '../BottomNavBar';

let mockBadge = 0;
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() }, usePathname: () => '/dashboard' }));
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
    expect(router.replace).toHaveBeenCalledWith('/(panel)/mapas');

    render(<BottomNavBarInner role="supervisor" pathname="/supervisor" qualityCount={4} />);
    expect(screen.getByLabelText('Qualidade, 4 não lidos')).toBeTruthy();
  });

  it('troca de aba sem empilhar telas e não repete a aba aberta', () => {
    (router.replace as jest.Mock).mockClear();
    (router.push as jest.Mock).mockClear();
    render(<BottomNavBarInner role="agent" pathname="/dashboard" />);
    fireEvent.press(screen.getByLabelText('Início'));
    expect(router.replace).not.toHaveBeenCalled();
    fireEvent.press(screen.getByLabelText('Vistorias'));
    expect(router.replace).toHaveBeenCalledWith('/(panel)/inspecoes');
    expect(router.push).not.toHaveBeenCalled();
  });

  it('marca "Mais" nas telas abertas a partir dele (Perfil, Relatórios, Estatísticas)', () => {
    const tabs = getNavTabs({ role: 'admin' });
    expect(activeTabKey(tabs, '/perfil')).toBe('modulos');
    expect(activeTabKey(tabs, '/admin/relatorios')).toBe('modulos');
    expect(activeTabKey(tabs, '/admin/estatisticas')).toBe('modulos');
    expect(activeTabKey(tabs, '/mapas')).toBe('mapas');
    render(<BottomNavBarInner role="admin" pathname="/admin/relatorios" />);
    expect(screen.getByLabelText('Mais').props.accessibilityState).toEqual({ selected: true });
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

describe('botão voltar do Android', () => {
  const capture = () => {
    let handler: (() => boolean) | undefined;
    const spy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_e, h: any) => { handler = h; return { remove: jest.fn() } as any; });
    return { spy, press: () => handler?.() };
  };

  it('numa aba que não é o Início leva ao Início, sem empilhar', () => {
    const { spy, press } = capture();
    render(<BottomNavBarInner role="agent" pathname="/inspecoes" />);
    expect(press()).toBe(true);
    expect(router.replace).toHaveBeenCalledWith('/(panel)/dashboard');
    spy.mockRestore();
  });

  it('no Início e fora da barra (formulário) não intercepta: segue o padrão do sistema', () => {
    const { spy, press } = capture();
    render(<BottomNavBarInner role="agent" pathname="/dashboard" />);
    render(<BottomNavBarInner role="agent" pathname="/inspecoes/wizard" />);
    expect(press()).toBeUndefined();
    expect(router.replace).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
