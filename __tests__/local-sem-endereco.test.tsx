import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import * as Location from 'expo-location';
import DadosIniciaisScreen from '../app/(panel)/inspecoes/dados-iniciais';
import { EscolhaFuncaoAssinante } from '../components/EscolhaFuncaoAssinante';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() }, useLocalSearchParams: () => ({}) }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('expo-location', () => ({
  Accuracy: { BestForNavigation: 6 },
  requestForegroundPermissionsAsync: jest.fn(),
  watchPositionAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('react-native-maps', () => ({ __esModule: true, default: () => null, Circle: () => null }));
jest.mock('../context/AuthContext', () => ({ useAuth: () => ({ profile: { uid: 'agente-1', municipio: 'Cidade', role: 'agent' } }) }));
jest.mock('../context/TrainingContext', () => ({ useTraining: () => ({ trainingProfile: null }) }));
jest.mock('../context/ThemeContext', () => ({ useTheme: () => ({ theme: {} }) }));
jest.mock('../components/ui', () => {
  const { Text, TextInput, View } = require('react-native');
  const Nada = () => null;
  return {
    AppHeader: Nada, Badge: Nada, ConfirmSheet: Nada, FlowProgress: Nada, IconTile: Nada, SectionHeader: Nada, StateBanner: Nada,
    InsetGroup: ({ children }: { children?: React.ReactNode }) => <View>{children}</View>,
    InsetRow: ({ title, onPress }: { title: string; onPress?: () => void }) => <Text onPress={onPress}>{title}</Text>,
    FormField: ({ label, value, onChangeText, maxLength }: any) => (
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText} maxLength={maxLength} />
    ),
    Button: ({ label, onPress }: { label: string; onPress: () => void }) => <Text onPress={onPress}>{label}</Text>,
  };
});

const gps = (concedido: boolean) => {
  (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({ status: concedido ? 'granted' : 'denied' });
  (Location.watchPositionAsync as jest.Mock).mockImplementation(async (_opcoes, receber) => {
    receber({ coords: { latitude: -10, longitude: -50, accuracy: 5 }, timestamp: Date.now() });
    return { remove: jest.fn() };
  });
};
const marcar = () => fireEvent.press(screen.getByText('Local sem endereço (zona rural, estrada)'));
const avancar = () => fireEvent.press(screen.getByText('Escolher formulário'));

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  global.fetch = jest.fn(() => Promise.reject(new Error('sem rede'))) as unknown as typeof fetch;
});

it('sem coordenada não avança', async () => {
  gps(false);
  render(<DadosIniciaisScreen />);
  await waitFor(() => expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalled());
  marcar();
  fireEvent.changeText(screen.getByLabelText('Referência'), 'Estrada rural');
  fireEvent.changeText(screen.getByLabelText('Nome'), 'Comunidade Exemplo');
  avancar();
  expect(Alert.alert).toHaveBeenCalledWith('Localização necessária', expect.any(String));
  expect(router.push).not.toHaveBeenCalled();
});

it('com coordenada exige a referência e dispensa rua, número e bairro', async () => {
  gps(true);
  render(<DadosIniciaisScreen />);
  await waitFor(() => expect(Location.watchPositionAsync).toHaveBeenCalled());
  marcar();
  expect(screen.queryByLabelText('Logradouro')).toBeNull();
  fireEvent.changeText(screen.getByLabelText('Nome'), 'Comunidade Exemplo');
  avancar();
  expect(router.push).not.toHaveBeenCalled();
  fireEvent.changeText(screen.getByLabelText('Referência'), 'Estrada rural, após a ponte');
  await waitFor(() => { avancar(); expect(router.push).toHaveBeenCalled(); });
  expect((router.push as jest.Mock).mock.calls[0][0].params).toMatchObject({
    rua: '', numero: '', bairro: '', referenciaLocal: 'Estrada rural, após a ponte', lat: '-10', lng: '-50',
  });
});

it('"Você assina como" troca a função e avisa quando o nome digitado é de outra pessoa', () => {
  const onChange = jest.fn();
  const props = { onChange, onCreaChange: jest.fn(), assinanteNome: 'Agente Exemplo', respostasJson: '{"vg_engenheiro_nome":"Engenheira Fictícia","vg_engenheiro_crea":"UF-000000"}' };
  const tela = render(<EscolhaFuncaoAssinante {...props} funcao="vistoriador" />);
  fireEvent.press(screen.getByRole('radio', { name: 'Engenheiro' }));
  expect(onChange).toHaveBeenCalledWith('engenheiro');
  tela.rerender(<EscolhaFuncaoAssinante {...props} funcao="engenheiro" />);
  expect(screen.getByText(/"Engenheira Fictícia".*não será usado/)).toBeTruthy();
  expect(screen.getByText(/Digite o seu CREA abaixo/)).toBeTruthy();
  // O CREA da vistoria só vem preenchido para a própria pessoa digitada nela.
  tela.rerender(<EscolhaFuncaoAssinante {...props} assinanteNome="Engenheira Fictícia" funcao="engenheiro" />);
  expect(screen.getByLabelText('CREA de quem assina').props.value).toBe('UF-000000');
  tela.rerender(<EscolhaFuncaoAssinante {...props} funcao="engenheiro" />);
  const campo = screen.getByLabelText('CREA de quem assina');
  expect(campo.props.value).toBe('');
  fireEvent.changeText(campo, 'UF-333333');
  expect(props.onCreaChange).toHaveBeenCalledWith('UF-333333');
});
