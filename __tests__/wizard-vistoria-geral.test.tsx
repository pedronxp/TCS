import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import WizardAvaliacaoScreen from '../app/(panel)/inspecoes/wizard';
import { insertVistoria } from '../utils/database';

const mockRpc = jest.fn();
jest.setTimeout(60_000);

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({ formularioId: 'vistoria_geral_v1', isBuiltin: 'true', rua: 'Rua Fictícia', numero: '10' }),
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('expo-image-picker', () => ({}));
jest.mock('react-native-svg', () => ({ SvgXml: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
}));
jest.mock('../context/AuthContext', () => ({ useAuth: () => ({ profile: { uid: 'agente-1', name: 'Agente', municipio: 'Cidade', role: 'agente' } }) }));
// Sem internet: o modelo é nativo e a vistoria fica gravada no aparelho.
jest.mock('../context/ConnectivityContext', () => ({ useConnectivity: () => ({ isOnlineReal: false }) }));
jest.mock('../context/TrainingContext', () => ({ useTraining: () => ({ isTrainingActive: false }) }));
jest.mock('../context/ThemeContext', () => ({ useTheme: () => ({ theme: {} }) }));
jest.mock('../utils/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => mockRpc(...args) } }));
jest.mock('../utils/database', () => ({
  insertVistoria: jest.fn(), insertTrainingVistoria: jest.fn(), markErroSync: jest.fn(), markSincronizado: jest.fn(),
  storeOfficialProtocol: jest.fn(), updateAgendamentoVistoriaId: jest.fn(), getFormularioCacheById: jest.fn(), updateVistoriaMedia: jest.fn(),
  getVistoriaById: jest.fn(),
}));
jest.mock('../services/SyncService', () => ({ withInspectionSyncLock: jest.fn((_id: string, task: () => Promise<unknown>) => task()) }));
jest.mock('../utils/rateLimitUtils', () => ({ checkRateLimit: jest.fn() }));
jest.mock('../services/InspectionMediaService', () => ({ prepareInspectionMedia: jest.fn(() => Promise.resolve([])), finishInspectionMedia: jest.fn() }));
jest.mock('../services/NotificationService', () => ({ notificarVistoriaSalva: jest.fn(() => Promise.resolve()) }));
jest.mock('../services/StorageService', () => ({ uploadImageFromLocalUri: jest.fn() }));
jest.mock('../services/georeferencedPhotoService', () => ({}));
jest.mock('../utils/auditLogger', () => ({ registrarAuditoria: jest.fn() }));
jest.mock('../utils/logger', () => ({ logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
jest.mock('../utils/uuid', () => ({ generateUUID: () => 'id-fixo' }));
jest.mock('../components/InspectionPhotoGallery', () => ({ InspectionPhotoGallery: () => null }));
jest.mock('../components/ui', () => {
  const { Text } = require('react-native');
  return {
    AppHeader: () => null, ConfirmSheet: () => null, EmptyState: () => null, FlowProgress: () => null, LoadingState: () => null, RiskBadge: () => null,
    Button: ({ label, onPress }: { label: string; onPress: () => void }) => <Text onPress={onPress}>{label}</Text>,
  };
});

const marcado = (nome: string) => screen.getByRole('checkbox', { name: nome }).props.accessibilityState.checked;
const proxima = () => fireEvent.press(screen.getByText('Próxima'));

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

it('marca e desmarca várias ocorrências e guarda no rascunho na ordem do modelo', async () => {
  render(<WizardAvaliacaoScreen />);
  fireEvent.press(await screen.findByText('Queimada'));
  fireEvent.press(screen.getByText('Inundação'));
  fireEvent.press(screen.getByText('Alagamento'));
  fireEvent.press(screen.getByText('Alagamento'));
  expect(marcado('Inundação')).toBe(true);
  expect(marcado('Queimada')).toBe(true);
  expect(marcado('Alagamento')).toBe(false);
  screen.unmount();
  expect(AsyncStorage.setItem).toHaveBeenCalledWith(
    expect.stringContaining('@draft_wizard_agente-1_vistoria_geral_v1'),
    expect.stringContaining('"vg_ocorrencias":"inundacao,queimada"'),
  );
});

it('reabre o rascunho com as marcas e conclui sem internet com a classificação do vistoriador', async () => {
  (AsyncStorage.getItem as jest.Mock).mockResolvedValueOnce(JSON.stringify({
    respostas: { vg_ocorrencias: 'inundacao,outros' }, step: 0,
  }));
  render(<WizardAvaliacaoScreen />);
  await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('Rascunho encontrado', expect.anything(), expect.anything()));
  const botoes = (Alert.alert as jest.Mock).mock.calls[0][2] as Array<{ text: string; onPress?: () => void }>;
  await screen.findByText('Inundação');
  act(() => botoes.find(botao => botao.text === 'Continuar')!.onPress!());
  expect(marcado('Inundação')).toBe(true);
  expect(marcado('Outros')).toBe(true);
  expect(screen.queryByText(/Classificação do vistoriador/)).toBeNull();

  proxima(); // "Outros" abre o campo de texto
  fireEvent.changeText(screen.getByPlaceholderText('Descreva em poucas palavras.'), 'Queda de poste');
  proxima(); // fotos (opcionais)
  proxima(); // situação encontrada
  proxima(); // obrigatória: não avança em branco
  expect(Alert.alert).toHaveBeenLastCalledWith('Revise a resposta', expect.any(String));
  fireEvent.changeText(screen.getByPlaceholderText(/Descreva o imóvel/), 'Imóvel fictício com água no piso.');
  for (let i = 0; i < 6; i++) proxima(); // situação + cinco campos opcionais
  fireEvent.press(screen.getByText('R3 — Risco médio'));
  expect(screen.getByText('Classificação do vistoriador')).toBeTruthy();
  expect(screen.queryByText(/pontos/)).toBeNull();
  proxima(); // recomendação
  await act(async () => { fireEvent.press(screen.getByText('Ver resultado')); });
  await waitFor(() => expect(router.replace).toHaveBeenCalled());

  const gravada = (insertVistoria as jest.Mock).mock.calls[0][0];
  expect(gravada.nivel_risco).toBe('r3');
  expect(JSON.parse(gravada.respostas_json)).toMatchObject({
    vg_ocorrencias: 'inundacao,outros',
    vg_ocorrencias_outros: 'Queda de poste',
    vg_risco: 'r3',
  });
  expect(mockRpc).not.toHaveBeenCalled();
});

it('desmarcar "Outros" tira o campo de texto do que é gravado', async () => {
  render(<WizardAvaliacaoScreen />);
  fireEvent.press(await screen.findByText('Outros'));
  expect(screen.getByText(/Pergunta 1 de 11/)).toBeTruthy();
  fireEvent.press(screen.getByText('Outros'));
  expect(screen.getByText(/Pergunta 1 de 10/)).toBeTruthy();
  expect(marcado('Outros')).toBe(false);
});
