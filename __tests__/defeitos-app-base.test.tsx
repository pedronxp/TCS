import React from 'react';
import { render, screen } from '@testing-library/react-native';
import ContractRequestsScreen from '../app/(panel)/master/contratacoes';
import ProtocoloDocScreen from '../app/(panel)/admin/protocolo-doc';
import { supabase } from '../utils/supabase';

let mockRole = 'owner';

jest.mock('expo-router', () => {
  const React = require('react');
  return {
    router: { back: jest.fn(), replace: jest.fn(), push: jest.fn() },
    useFocusEffect: (callback: () => void | (() => void)) => {
      React.useEffect(() => { const cleanup = callback(); return typeof cleanup === 'function' ? cleanup : undefined; }, [callback]);
    },
  };
});
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../utils/useBottomTabPadding', () => ({ useBottomTabPadding: () => 0 }));
jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: require('../constants/Colors').Colors.light, isDark: false, themeMode: 'light' }),
}));
jest.mock('../context/AuthContext', () => ({ useAuth: () => ({ profile: { role: mockRole, uid: 'u1' } }) }));
jest.mock('../context/SubscriptionContext', () => ({ useSubscription: () => ({ context: null }) }));
jest.mock('../utils/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));

// Teste de tela: em máquina carregada o primeiro render passa dos 5 s padrão.
jest.setTimeout(60_000);

describe('defeitos corrigidos na base do app', () => {
  it('B1: Contratações para quem não é master não fica em "Carregando…" e não abre dados', () => {
    mockRole = 'owner';
    render(<ContractRequestsScreen />);
    expect(screen.queryByText('Carregando solicitações...')).toBeNull();
    expect(screen.getByText('Nenhuma solicitação')).toBeTruthy();
    // O acesso continua o mesmo: nenhuma consulta é feita para quem não é master.
    expect(supabase.from).not.toHaveBeenCalled();
  });

  it('Protocolo documental ensina a série do município, o ano e 6 dígitos (não o formato antigo)', () => {
    render(<ProtocoloDocScreen />);
    // O exemplo vem do dado real do município; sem dado, a anatomia mostra só os nomes das partes.
    expect(screen.queryByText('TCS-CAT-2026-000001')).toBeNull();
    expect(screen.getAllByText('SÉRIE').length).toBeGreaterThan(0);
    expect(screen.getAllByText('NÚMERO').length).toBeGreaterThan(0);
    expect(screen.getByText(/6 dígitos/)).toBeTruthy();
    expect(screen.getByText(/não são renumerados/)).toBeTruthy();
    expect(screen.queryByText(/AAAAMMDD/)).toBeNull();
    expect(screen.queryByText('HASH')).toBeNull();
    expect(screen.queryByText(/CAMPINAS/)).toBeNull();
  });
});
