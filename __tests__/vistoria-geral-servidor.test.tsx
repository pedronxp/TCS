/**
 * O mesmo modelo publicado no catálogo do servidor: id UUID + código de sistema.
 */
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import WizardAvaliacaoScreen from '../app/(panel)/inspecoes/wizard';
import SelecaoFormularioScreen from '../app/(panel)/inspecoes/selecao-formulario';
import LaudoScreen from '../app/(panel)/inspecoes/laudo';
import modelo from '../assets/formularios/vistoria_geral_v1.json';
import { getFormularioCacheById, getFormulariosCache, insertVistoria } from '../utils/database';
import { serializarClassificacaoCache } from '../utils/formularioCache';
import { FORM_SVGS } from '../utils/formularioSvgs';
import { buildLaudoHtml } from '../utils/laudoPdfBuilder';

const UUID = '00000000-0000-4000-8000-000000000001';
const mockEstado = { online: true, params: {} as Record<string, string>, vistoria: null as any };
jest.setTimeout(60_000);

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => mockEstado.params,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null, MaterialCommunityIcons: () => null }));
jest.mock('expo-image-picker', () => ({}));
jest.mock('expo-print', () => ({}));
jest.mock('expo-sharing', () => ({}));
jest.mock('expo-file-system', () => ({ File: class {}, Paths: { cache: { uri: 'file:///cache' } } }));
jest.mock('react-native-svg', () => {
  const { Text } = require('react-native');
  return { SvgXml: ({ xml }: { xml: string }) => <Text testID="desenho">{xml}</Text> };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
}));
jest.mock('../context/AuthContext', () => ({ useAuth: () => ({ profile: { uid: 'agente-1', name: 'Agente', municipio: 'Cidade', role: 'agent' } }) }));
jest.mock('../context/ConnectivityContext', () => ({ useConnectivity: () => ({ isOnlineReal: mockEstado.online }) }));
jest.mock('../context/TrainingContext', () => ({ useTraining: () => ({ isTrainingActive: false }) }));
jest.mock('../context/SubscriptionContext', () => ({ useSubscription: () => ({ hasFeature: () => true }) }));
jest.mock('../context/ThemeContext', () => ({ useTheme: () => ({ theme: {} }) }));
jest.mock('../context/DocumentTermsContext', () => ({
  useDocumentTerms: () => ({ interdiction_term: {}, inspection_report: {}, technical_report: {}, acknowledgement_receipt: {} }),
}));
jest.mock('../utils/supabase', () => {
  const modeloServidor = () => JSON.parse(JSON.stringify(require('../assets/formularios/vistoria_geral_v1.json')));
  const linha = () => ({
    id: '00000000-0000-4000-8000-000000000001', codigoSistema: 'vistoria_geral_v1', titulo: 'Vistoria Geral da Defesa Civil',
    versao: 1, status: 'publicado', perguntas: [], classificacao: modeloServidor().classificacao,
    fases: modeloServidor().fases, tipoCalculo: 'soma_total',
  });
  const consulta = (tabela: string) => {
    const q: any = {
      select: () => q, eq: () => q, or: () => q,
      order: () => Promise.resolve({ data: [linha()], error: null }),
      single: () => Promise.resolve({ data: tabela === 'vistorias' ? { ...mockEstado.vistoria } : linha(), error: null }),
    };
    return q;
  };
  return { supabase: { from: consulta, rpc: () => Promise.resolve({ data: [], error: null }) } };
});
jest.mock('../utils/database', () => ({
  insertVistoria: jest.fn(), insertTrainingVistoria: jest.fn(), markErroSync: jest.fn(), markSincronizado: jest.fn(),
  storeOfficialProtocol: jest.fn(), updateAgendamentoVistoriaId: jest.fn(), getFormularioCacheById: jest.fn(), updateVistoriaMedia: jest.fn(),
  getVistoriaById: jest.fn(), getFormulariosCache: jest.fn(() => []), upsertFormulariosCache: jest.fn(),
  getInactiveSystemFormCodes: jest.fn(() => []), replaceSystemFormCatalog: jest.fn(),
}));
jest.mock('../services/SyncService', () => ({ withInspectionSyncLock: jest.fn(() => Promise.resolve()), syncPendentes: jest.fn() }));
jest.mock('../utils/rateLimitUtils', () => ({ checkRateLimit: jest.fn(() => Promise.resolve({ allowed: true })) }));
jest.mock('../services/InspectionMediaService', () => ({ prepareInspectionMedia: jest.fn(() => Promise.resolve([])), finishInspectionMedia: jest.fn() }));
jest.mock('../services/NotificationService', () => ({ notificarVistoriaSalva: jest.fn(() => Promise.resolve()), notificarDocumentoGerado: jest.fn() }));
jest.mock('../services/StorageService', () => ({ uploadImageFromLocalUri: jest.fn(), getSignedUrl: jest.fn(), uploadLaudoPdf: jest.fn() }));
jest.mock('../services/InspectionDocumentService', () => ({}));
jest.mock('../services/georeferencedPhotoService', () => ({}));
jest.mock('../utils/auditLogger', () => ({ registrarAuditoria: jest.fn() }));
jest.mock('../utils/logger', () => ({ logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
jest.mock('../utils/uuid', () => ({ generateUUID: () => 'id-fixo' }));
jest.mock('../components/InspectionPhotoGallery', () => ({ InspectionPhotoGallery: () => null }));
jest.mock('../components/TermoInterdicaoModal', () => ({ TermoInterdicaoModal: () => null }));
jest.mock('../components/ui/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../components/ui', () => {
  const { Text, View } = require('react-native');
  const Nada = () => null;
  const Caixa = ({ children }: { children?: React.ReactNode }) => <View>{children}</View>;
  return {
    AppHeader: Nada, ConfirmSheet: Nada, EmptyState: Nada, ErrorState: Nada, FlowProgress: Nada, LoadingState: Nada, RiskBadge: Nada,
    RiskPill: Nada, Badge: Nada, IconTile: Nada, StateBanner: Nada, SectionHeader: Nada, FormField: Nada, InsetRow: Nada,
    InsetGroup: Caixa,
    Button: ({ label, onPress }: { label: string; onPress: () => void }) => <Text onPress={onPress}>{label}</Text>,
  };
});

const paramsDoServidor = {
  formularioId: UUID, formularioSystemCode: 'vistoria_geral_v1', isBuiltin: 'false', rua: 'Rua Fictícia', numero: '10',
};
const proxima = () => fireEvent.press(screen.getByText('Próxima'));

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockEstado.online = true;
  mockEstado.params = { ...paramsDoServidor };
});

it.each([
  ['do servidor', true],
  ['do cache, sem internet', false],
])('modelo %s: várias marcas, desenhos, sem pontos, e o PDF e o laudo completos', async (_origem, online) => {
  mockEstado.online = online;
  const copia = JSON.parse(JSON.stringify(modelo));
  (getFormularioCacheById as jest.Mock).mockReturnValue({
    perguntas_json: '[]', fases_json: JSON.stringify(copia.fases), tipo_calculo: 'soma_total',
    classificacao_json: serializarClassificacaoCache(copia.classificacao, 'vistoria_geral_v1'),
  });

  const wizard = render(<WizardAvaliacaoScreen />);
  fireEvent.press(await screen.findByText('Queimada'));
  fireEvent.press(screen.getByText('Inundação'));
  expect(screen.getByRole('checkbox', { name: 'Queimada' }).props.accessibilityState.checked).toBe(true);
  expect(screen.getByRole('checkbox', { name: 'Inundação' }).props.accessibilityState.checked).toBe(true);
  const desenhos = screen.getAllByTestId('desenho').map(no => no.props.children);
  expect(desenhos).toHaveLength(16);
  expect(desenhos).toContain(FORM_SVGS.vg_queimada);
  expect(getFormularioCacheById).toHaveBeenCalledTimes(online ? 0 : 1);

  proxima(); // parecer
  fireEvent.changeText(screen.getByPlaceholderText(/Escreva do seu jeito/), 'Texto fictício do parecer.');
  for (let i = 0; i < 5; i++) proxima(); // fotos, engenheiro, CREA, coordenador, risco
  fireEvent.press(screen.getByText('R4 — Risco muito alto'));
  expect(screen.getByText('Classificação do vistoriador')).toBeTruthy();
  expect(screen.queryByText(/pontos/)).toBeNull();
  await act(async () => { fireEvent.press(screen.getByText('Ver resultado')); });
  await waitFor(() => expect(router.replace).toHaveBeenCalled());
  wizard.unmount();

  const gravada = (insertVistoria as jest.Mock).mock.calls[0][0];
  expect(gravada.formulario_id).toBe(UUID);
  expect(gravada.nivel_risco).toBe('r4');
  expect(JSON.parse(gravada.respostas_json).vg_ocorrencias).toBe('inundacao,queimada');
  expect(JSON.parse(gravada.calculo_json).formularioSystemCode).toBe('vistoria_geral_v1');

  const pdf = await buildLaudoHtml({
    id: gravada.id, nivelRisco: gravada.nivel_risco, pontuacaoTotal: gravada.pontuacao_total,
    endereco: 'Rua Fictícia, 10', municipio: 'Cidade', dataVistoria: gravada.data_vistoria, agenteNome: 'Agente',
    formularioId: gravada.formulario_id, respostasJson: gravada.respostas_json, calculoRisco: gravada.calculo_json,
  });
  for (const trecho of ['Defesa Civil de Cidade', '( X ) Inundação', '( X ) Queimada', 'Texto fictício do parecer.']) {
    expect(pdf).toContain(trecho);
  }
  expect(pdf).not.toMatch(/Pontua|pontos|pts|R4 — /);

  // Laudo na tela, a partir da mesma vistoria.
  mockEstado.params = { id: gravada.id };
  mockEstado.vistoria = {
    id: gravada.id, formularioId: UUID, nivelRisco: 'r4', pontuacaoTotal: gravada.pontuacao_total,
    calculoRisco: JSON.parse(gravada.calculo_json), respostasJson: gravada.respostas_json, endereco: 'Rua Fictícia, 10',
  };
  render(<LaudoScreen />);
  expect(await screen.findByText('Inundação; Queimada')).toBeTruthy();
  expect(screen.getByText('Texto fictício do parecer.')).toBeTruthy();
  expect(screen.getByText('CLASSIFICAÇÃO DO VISTORIADOR')).toBeTruthy();
  expect(screen.queryByText(/pontos|pts/)).toBeNull();
});

it('não duplica o modelo na seleção quando o servidor já o publicou', async () => {
  mockEstado.params = {};
  (getFormulariosCache as jest.Mock).mockReturnValue([]);
  render(<SelecaoFormularioScreen />);
  await waitFor(() => expect(screen.getAllByRole('radio', { name: /Vistoria Geral/ }).length).toBeGreaterThan(0));
  await waitFor(() => expect(screen.getByText('Modelo publicado pela sua equipe.')).toBeTruthy());
  expect(screen.getAllByText('Vistoria Geral da Defesa Civil')).toHaveLength(1);
  fireEvent.press(screen.getByText('Vistoria Geral da Defesa Civil'));
  fireEvent.press(screen.getByText(/Continuar|Avançar|Iniciar/));
  expect(router.push).toHaveBeenCalledWith(expect.objectContaining({
    params: expect.objectContaining({ formularioId: UUID, formularioSystemCode: 'vistoria_geral_v1', isBuiltin: 'false' }),
  }));
});

it('local sem endereço: só a Vistoria Geral pode ser escolhida', async () => {
  mockEstado.params = { referenciaLocal: 'Estrada rural', lat: '-10', lng: '-50' };
  render(<SelecaoFormularioScreen />);
  await waitFor(() => expect(screen.getByText('Modelo publicado pela sua equipe.')).toBeTruthy());
  expect(screen.getAllByRole('radio')).toHaveLength(1);
  expect(screen.getByText(/só a Vistoria Geral está disponível/)).toBeTruthy();
});
