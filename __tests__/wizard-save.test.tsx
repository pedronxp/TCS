import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import WizardAvaliacaoScreen from '../app/(panel)/inspecoes/wizard';
import { insertVistoria, markErroSync, getVistoriaById } from '../utils/database';
import { withInspectionSyncLock } from '../services/SyncService';
import { checkRateLimit } from '../utils/rateLimitUtils';

const mockRpc = jest.fn();
jest.setTimeout(60_000);

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({ formularioId: 'form-1', isBuiltin: 'false', rua: 'Rua A', numero: '1' }),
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
jest.mock('../context/ConnectivityContext', () => ({ useConnectivity: () => ({ isOnlineReal: true }) }));
jest.mock('../context/TrainingContext', () => ({ useTraining: () => ({ isTrainingActive: false }) }));
jest.mock('../context/ThemeContext', () => ({ useTheme: () => ({ theme: {} }) }));
jest.mock('../utils/supabase', () => ({
  supabase: {
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: () => ({ select: () => ({ eq: () => ({ single: () => Promise.resolve({
      data: {
        perguntas: [{ id: 'p1', texto: 'Há trincas?', tipo: 'cards', obrigatoria: true, opcoes: [{ id: 'sim', texto: 'Sim', pesoRisco: 3 }] }],
        classificacao: null, fases: null, tipoCalculo: 'soma_total',
      },
      error: null,
    }) }) }) }),
  },
}));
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

async function responderEFinalizar() {
  render(<WizardAvaliacaoScreen />);
  fireEvent.press(await screen.findByText('Sim'));
  await act(async () => { fireEvent.press(screen.getByText('Ver resultado')); });
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  (checkRateLimit as jest.Mock).mockResolvedValue({ allowed: true });
  mockRpc.mockResolvedValue({ data: {}, error: null });
});

it('grava a vistoria no aparelho mesmo com o limite de envio atingido (B5)', async () => {
  (checkRateLimit as jest.Mock).mockResolvedValue({ allowed: false, reason: 'limit', message: 'Limite de 30 vistorias por dia atingido.' });
  await responderEFinalizar();
  await waitFor(() => expect(router.replace).toHaveBeenCalled());
  expect(insertVistoria).toHaveBeenCalledTimes(1);
  expect(markErroSync).toHaveBeenCalledWith('id-fixo', expect.stringContaining('Limite'));
  expect(mockRpc).not.toHaveBeenCalledWith('sync_finalized_inspection', expect.anything());
});

it('não pede nova tentativa nem mantém rascunho quando o envio falha depois de salvar (B6)', async () => {
  mockRpc.mockRejectedValue(new Error('rede caiu'));
  await responderEFinalizar();
  await waitFor(() => expect(router.replace).toHaveBeenCalled());
  expect(AsyncStorage.removeItem).toHaveBeenCalledWith(expect.stringContaining('@draft_wizard_'));
  expect(Alert.alert).not.toHaveBeenCalledWith('Erro ao salvar', expect.anything());
  await act(async () => { fireEvent.press(screen.getByText('Ver resultado')); });
  expect(insertVistoria).toHaveBeenCalledTimes(1);
});

it('mostra erro e permite repetir quando a gravação local falha', async () => {
  (insertVistoria as jest.Mock).mockImplementationOnce(() => { throw new Error('disco cheio'); });
  await responderEFinalizar();
  expect(router.replace).not.toHaveBeenCalled();
  expect(AsyncStorage.removeItem).not.toHaveBeenCalled();
  await act(async () => { fireEvent.press(screen.getByText('Ver resultado')); });
  await waitFor(() => expect(router.replace).toHaveBeenCalled());
});

it('envia sob a trava da vistoria, sem rodar junto com a fila (B8)', async () => {
  let liberar: () => void = () => undefined;
  const filaOcupada = new Promise<void>(resolve => { liberar = resolve; });
  (withInspectionSyncLock as jest.Mock).mockImplementationOnce(async (_id: string, task: () => Promise<unknown>) => {
    await filaOcupada;
    return task();
  });
  await responderEFinalizar();
  expect(withInspectionSyncLock).toHaveBeenCalledWith('id-fixo', expect.any(Function));
  expect(mockRpc).not.toHaveBeenCalledWith('sync_finalized_inspection', expect.anything());
  await act(async () => { liberar(); });
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('sync_finalized_inspection', expect.anything()));
});

it('não reenvia o que a fila já concluiu enquanto esperava a trava (B8)', async () => {
  (getVistoriaById as jest.Mock).mockReturnValueOnce({ sincronizado: 1 });
  await responderEFinalizar();
  await waitFor(() => expect(router.replace).toHaveBeenCalled());
  expect(mockRpc).not.toHaveBeenCalledWith('sync_finalized_inspection', expect.anything());
});

it('grava o rascunho do atendimento mesmo saindo antes do intervalo (B7)', async () => {
  render(<WizardAvaliacaoScreen />);
  fireEvent.press(await screen.findByText('Sim'));
  screen.unmount();
  expect(AsyncStorage.setItem).toHaveBeenCalledWith(
    '@draft_wizard_agente-1_form-1_v1_|rua a|1||',
    expect.stringContaining('"p1":"sim"'),
  );
});
