import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import ShowcaseScreen from '../app/showcase';
import { ToastProvider } from '../components/ui';

jest.mock('expo-router', () => ({ router: { back: jest.fn(), replace: jest.fn() } }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn().mockResolvedValue(undefined), ImpactFeedbackStyle: { Light: 'light' } }));
jest.mock('../components/brand', () => ({ ProductIdentity: () => null, RiskBar: () => null }));
jest.mock('@expo/vector-icons', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return { Feather: ({ name }: { name: string }) => React.createElement(Text, null, name) };
});
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});
jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: require('../constants/Colors').Colors.light, isDark: false, themeMode: 'light' }),
}));

// Teste de tela: em máquina carregada o primeiro render passa dos 5 s padrão.
jest.setTimeout(60_000);

describe('showcase da base do app', () => {
  it('mostra os componentes novos e abre folha, menu e aviso', () => {
    render(<ToastProvider><ShowcaseScreen /></ToastProvider>);
    expect(screen.getByText('BASE DO APLICATIVO')).toBeTruthy();
    expect(screen.getByLabelText('Voltar para Vistorias')).toBeTruthy();
    expect(screen.getAllByText('Risco muito alto').length).toBeGreaterThanOrEqual(2);

    fireEvent.press(screen.getByRole('button', { name: 'Mostrar aviso' }));
    expect(screen.getByRole('alert')).toBeTruthy();
    fireEvent.press(screen.getByRole('alert'));

    fireEvent.press(screen.getByRole('button', { name: 'Menu ⋯' }));
    expect(screen.getByLabelText('Excluir')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Cancelar'));

    fireEvent.press(screen.getByRole('button', { name: 'Abrir formulário em folha' }));
    // O confirmar da folha fica desligado enquanto o título obrigatório está vazio.
    fireEvent.press(screen.getByLabelText('Salvar'));
    expect(screen.queryByText('Tarefa criada')).toBeNull();
  });
});
