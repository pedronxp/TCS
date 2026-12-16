import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import * as Location from 'expo-location';
import DadosIniciaisScreen from '../app/(panel)/inspecoes/dados-iniciais';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() }, useLocalSearchParams: () => ({}) }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('expo-location', () => ({
  Accuracy: { BestForNavigation: 6 },
  requestForegroundPermissionsAsync: jest.fn(),
  watchPositionAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('react-native-maps', () => ({ __esModule: true, default: ({ onRegionChangeComplete }: any) => {
  const { Text } = require('react-native');
  return <Text onPress={() => onRegionChangeComplete({ latitude: -10.001, longitude: -50.001 })}>mover mapa</Text>;
}, Circle: () => null }));
jest.mock('../context/AuthContext', () => ({ useAuth: () => ({ profile: { uid: 'agente-1', municipio: 'Cidade', role: 'agent' } }) }));
jest.mock('../context/TrainingContext', () => ({ useTraining: () => ({ trainingProfile: null }) }));
jest.mock('../context/ThemeContext', () => ({ useTheme: () => ({ theme: {} }) }));
jest.mock('../components/ui', () => {
  const { Text, TextInput, View } = require('react-native');
  const Nada = () => null;
  return {
    AppHeader: Nada, Badge: ({ label }: { label: string }) => <Text>{label}</Text>, ConfirmSheet: Nada, FlowProgress: Nada, IconTile: Nada, SectionHeader: Nada, StateBanner: ({ title }: { title: string }) => <Text>{title}</Text>,
    InsetGroup: ({ children }: { children?: React.ReactNode }) => <View>{children}</View>,
    InsetRow: ({ title, value, trailing, onPress }: any) => <View><Text onPress={onPress}>{title}</Text>{value ? <Text>{value}</Text> : null}{trailing}</View>,
    FormField: ({ label, value, onChangeText, maxLength }: any) => (
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText} maxLength={maxLength} />
    ),
    Button: ({ label, onPress }: { label: string; onPress: () => void }) => <Text onPress={onPress}>{label}</Text>,
  };
});

const remove = jest.fn();
let emitir: (accuracy: number) => void;
const permissao = (extra: Record<string, unknown> = {}) =>
  (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({ status: 'granted', ...extra });

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = jest.fn(() => Promise.reject(new Error('sem rede'))) as unknown as typeof fetch;
  (Location.watchPositionAsync as jest.Mock).mockImplementation(async (_opcoes, receber) => {
    emitir = accuracy => receber({ coords: { latitude: -10, longitude: -50, accuracy }, timestamp: Date.now() });
    return { remove };
  });
  (Location.getLastKnownPositionAsync as jest.Mock).mockResolvedValue(null);
});

const abrir = async () => {
  const tela = render(<DadosIniciaisScreen />);
  await waitFor(() => expect(Location.watchPositionAsync).toHaveBeenCalled());
  return tela;
};

it('mostra a precisão melhorando e deixa usar o ponto sem esperar', async () => {
  permissao();
  await abrir();
  act(() => emitir(40));
  expect(screen.getByText('Precisão (melhorando…)')).toBeTruthy();
  expect(screen.getByText('±40 m')).toBeTruthy();
  act(() => emitir(25));
  expect(screen.getByText('±25 m')).toBeTruthy();
  await act(async () => { fireEvent.press(screen.getByText('Usar este ponto agora')); });
  expect(remove).toHaveBeenCalled();
  expect(screen.getByText('Precisão baixa (±25 m)')).toBeTruthy();
  expect(screen.getByText('Medir de novo')).toBeTruthy();
});

it('sair da tela encerra a escuta', async () => {
  permissao();
  const tela = await abrir();
  tela.unmount();
  expect(remove).toHaveBeenCalled();
});

it('permissão aproximada é explicada e o ponto não é tratado como exato', async () => {
  permissao({ ios: { accuracy: 'reduced' } });
  await abrir();
  act(() => emitir(5));
  await waitFor(() => expect(screen.getByText('Precisão (aproximada)')).toBeTruthy());
  expect(screen.getByText('Localização aproximada')).toBeTruthy();
});

it('ponto ajustado no mapa deixa de mostrar a precisão do GPS e segue como ajustado', async () => {
  permissao();
  await abrir();
  await act(async () => { emitir(4); });
  fireEvent.press(screen.getByText('Ajustar no mapa'));
  fireEvent.press(screen.getByText('mover mapa'));
  await act(async () => { fireEvent.press(screen.getByText('Usar este local')); });
  expect(screen.getByText('Ajustado no mapa')).toBeTruthy();
  expect(screen.queryByText('±4 m')).toBeNull();
  fireEvent.press(screen.getByText('Local sem endereço (zona rural, estrada)'));
  fireEvent.changeText(screen.getByLabelText('Referência'), 'Estrada rural');
  fireEvent.changeText(screen.getByLabelText('Nome'), 'Comunidade Exemplo');
  fireEvent.press(screen.getByText('Escolher formulário'));
  expect((router.push as jest.Mock).mock.calls[0][0].params).toMatchObject({
    lat: '-10.001', lng: '-50.001', coordOrigem: 'ajustado', coordPrecisao: '',
  });
});

it('endereço automático que chega depois não troca o município digitado', async () => {
  permissao();
  let responder!: (valor: unknown) => void;
  global.fetch = jest.fn(() => new Promise(resolve => { responder = resolve; })) as unknown as typeof fetch;
  await abrir();
  await act(async () => { emitir(4); });
  fireEvent.changeText(screen.getByLabelText('Município'), 'Município Digitado');
  await act(async () => { responder({ json: async () => ({ address: { city: 'Outra Cidade', road: 'Rua Fictícia' } }) }); });
  expect(screen.getByLabelText('Município').props.value).toBe('Município Digitado');
  expect(screen.getByLabelText('Logradouro').props.value).toBe('Rua Fictícia');
});
