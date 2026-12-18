/**
 * Testes unitários: services/SyncService.ts
 * Foco: concorrência, batch logic, tentativas esgotadas,
 *       internet real check, file:// guard, appointment sync
 *
 * Estratégia de mock: jest.mock() no topo + referências compartilhadas.
 * NÃO usamos jest.resetModules() para preservar as referências dos mocks
 * entre o módulo SyncService e os testes.
 */

// ─── Mocks globais (declarados antes de qualquer import) ──────────────────────

// Coberto em services/__tests__/DocumentIdentityService.test.ts.
jest.mock('../DocumentIdentityService', () => ({ refreshOwnDocumentIdentity: jest.fn(), getDocumentIdentity: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../services/StorageService', () => ({
  uploadImageFromLocalUri: jest.fn().mockResolvedValue('https://storage.example.com/foto.jpg'),
  uploadLaudoPdf: jest.fn().mockResolvedValue('https://storage.example.com/laudo.pdf'),
}));

jest.mock('../../services/OfficialCopyService', () => ({
  PRELIMINARY_QUEUE_SUFFIX: '-preliminar.pdf',
  officialCopyIsFinal: jest.fn().mockResolvedValue(false),
}));

let mockLaudoExiste = true;
jest.mock('expo-file-system', () => ({
  File: jest.fn().mockImplementation(() => ({ get exists() { return mockLaudoExiste; }, delete: jest.fn() })),
}));

jest.mock('expo-task-manager', () => ({
  defineTask: jest.fn(),
}));

jest.mock('expo-background-fetch', () => ({
  registerTaskAsync: jest.fn(),
  BackgroundFetchResult: { NewData: 'NEW_DATA', NoData: 'NO_DATA', Failed: 'FAILED' },
}));

// supabase mock: definido com factory pura (sem fechar sobre variáveis externas,
// pois jest.mock() é hoistado antes das declarações de const/let)
jest.mock('../../utils/supabase', () => ({
  supabase: {
    from: jest.fn(() => ({
      upsert: jest.fn().mockResolvedValue({ error: null }),
      delete: jest.fn(() => ({ eq: jest.fn().mockResolvedValue({ error: null }) })),
    })),
  },
}));

// Referências obtidas APÓS o mock estar registrado (via requireMock — não hoistado)
let mockSupabase: any;
let mockUpsertFn: jest.Mock;
let mockRpcFn: jest.Mock;
let mockFromFn: jest.Mock;

jest.mock('../../services/NotificationService', () => ({
  notificarSincronizacao: jest.fn().mockResolvedValue(undefined),
  notificarSyncFalha: jest.fn().mockResolvedValue(undefined),
  notificarSyncRetrying: jest.fn().mockResolvedValue(undefined),
  notificarSyncDesistiu: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../services/DocumentAcknowledgementService', () => ({
  syncPreparedGeneratedDocuments: jest.fn().mockResolvedValue({ success: 0, failed: 0 }),
  syncPendingDocumentAcknowledgements: jest.fn().mockResolvedValue({ success: 0, failed: 0 }),
}));

jest.mock('expo-sqlite', () => ({
  openDatabaseSync: jest.fn(() => ({
    runSync: jest.fn(),
    getFirstSync: jest.fn(() => ({ value: '12' })),
    getAllSync: jest.fn(() => []),
    withTransactionSync: jest.fn((cb: () => void) => cb()),
  })),
}));

// Mock checkRealInternet — factory pura com jest.fn() inline
jest.mock('../../context/ConnectivityContext', () => ({
  checkRealInternet: jest.fn().mockResolvedValue(true),
}));

// Mock database — factory pura com jest.fn() inline
// Referências obtidas via jest.requireMock() no beforeEach (após hoisting)
jest.mock('../../utils/database', () => ({
  getVistoriasNaoSincronizadas: jest.fn().mockReturnValue([]),
  markSincronizado: jest.fn(),
  storeOfficialProtocol: jest.fn(),
  markErroSync: jest.fn(),
  incrementTentativasSync: jest.fn(),
  resetTentativasSync: jest.fn(),
  getDb: jest.fn(() => ({ runSync: jest.fn() })),
  getVistoriaById: jest.fn().mockReturnValue(null),
  getAgendamentosNaoSincronizados: jest.fn().mockReturnValue([]),
  markAgendamentoSincronizado: jest.fn(),
  deleteAgendamento: jest.fn(),
}));

// Referências obtidas APÓS hoisting (não podem ser declaradas antes de jest.mock)
let mockCheckRealInternet: jest.Mock;
let mockMarkSincronizado: jest.Mock;
let mockMarkErroSync: jest.Mock;
let mockIncrementTentativas: jest.Mock;
let mockResetTentativas: jest.Mock;
let mockGetVistoriasNaoSincronizadas: jest.Mock;
let mockGetAgendamentosNaoSincronizados: jest.Mock;
let mockMarkAgendamentoSincronizado: jest.Mock;
let mockDeleteAgendamento: jest.Mock;
let mockSyncPreparedGeneratedDocuments: jest.Mock;
let mockSyncPendingDocumentAcknowledgements: jest.Mock;

// ─── Import do módulo em teste (uma única vez) ────────────────────────────────

import { syncPendentes, forceSyncAll, cancelAutoRetry, withInspectionSyncLock, LIMITE_ENVIO_VISTORIA_MS } from '../SyncService';

// ─── Helpers ─────────────────────────────────────────────────────────────────

const makeVistoria = (overrides: Partial<any> = {}) => ({
  id: 'v-1',
  agente_uid: 'uid-1',
  agente_nome: 'Agente',
  municipio: 'SP',
  endereco_rua: 'Rua A',
  endereco_numero: '1',
  endereco_bairro: 'Bairro',
  endereco_cep: null,
  responsavel_nome: null,
  latitude: -23.5,
  longitude: -46.6,
  data_vistoria: new Date().toISOString(),
  formulario_id: 'f1',
  formulario_versao: 1,
  respostas_json: '{}',
  calculo_json: null,
  nivel_risco: 'r2',
  pontuacao_total: 35,
  foto_url: null,
  fotos_urls: null,
  laudo_url: null,
  laudo_gerado_em: null,
  laudo_local_uri: null,
  sincronizado: 0,
  erro_sync: null,
  tentativas_sync: 0,
  criado_em: new Date().toISOString(),
  ...overrides,
});

const makeAgendamento = (overrides: Partial<any> = {}) => ({
  id: 'ag-1',
  titulo: 'Vistoria Rua X',
  endereco: 'Rua X, 10',
  municipio: 'SP',
  data_agendada: new Date().toISOString(),
  criado_por_uid: 'uid-supervisor',
  criado_por_nome: 'Supervisor',
  agente_uid: 'uid-1',
  agente_nome: 'Agente',
  lat: -23.5,
  lng: -46.6,
  observacoes: null,
  status: 'pendente',
  criado_em: new Date().toISOString(),
  sincronizado: 0,
  vistoria_id: null,
  ...overrides,
});

// ─── Setup / Teardown ─────────────────────────────────────────────────────────

beforeEach(() => {
  // Obter referências ao mock do supabase a cada teste
  mockSupabase = jest.requireMock('../../utils/supabase').supabase;
  mockSupabase.auth = { getSession: jest.fn().mockResolvedValue({ data: { session: { user: { id: 'uid-1' } } }, error: null }) };
  mockUpsertFn = jest.fn().mockResolvedValue({ error: null });
  mockFromFn = jest.fn(() => ({ upsert: mockUpsertFn }));
  mockSupabase.from = mockFromFn;
  mockRpcFn = jest.fn((name, params = {}) => {
    if (name === 'sync_finalized_inspection') return mockUpsertFn(params.p_inspection);
    if (name === 'upsert_operational_appointment') return mockUpsertFn(params.p_payload);
    return Promise.resolve({ error: null });
  });
  mockSupabase.rpc = mockRpcFn;

  // Obter referências aos mocks de database via requireMock (evita TDZ com const)
  const dbMock = jest.requireMock('../../utils/database');
  mockMarkSincronizado = dbMock.markSincronizado as jest.Mock;
  mockMarkErroSync = dbMock.markErroSync as jest.Mock;
  mockIncrementTentativas = dbMock.incrementTentativasSync as jest.Mock;
  mockResetTentativas = dbMock.resetTentativasSync as jest.Mock;
  mockGetVistoriasNaoSincronizadas = dbMock.getVistoriasNaoSincronizadas as jest.Mock;
  mockGetAgendamentosNaoSincronizados = dbMock.getAgendamentosNaoSincronizados as jest.Mock;
  mockMarkAgendamentoSincronizado = dbMock.markAgendamentoSincronizado as jest.Mock;
  mockDeleteAgendamento = dbMock.deleteAgendamento as jest.Mock;

  // Obter referência ao mock de checkRealInternet
  mockCheckRealInternet = jest.requireMock('../../context/ConnectivityContext').checkRealInternet as jest.Mock;
  const documentAcknowledgementMock = jest.requireMock('../../services/DocumentAcknowledgementService');
  mockSyncPreparedGeneratedDocuments = documentAcknowledgementMock.syncPreparedGeneratedDocuments as jest.Mock;
  mockSyncPendingDocumentAcknowledgements = documentAcknowledgementMock.syncPendingDocumentAcknowledgements as jest.Mock;
  mockSyncPreparedGeneratedDocuments.mockReset();
  mockSyncPreparedGeneratedDocuments.mockResolvedValue({ success: 0, failed: 0 });
  mockSyncPendingDocumentAcknowledgements.mockReset();
  mockSyncPendingDocumentAcknowledgements.mockResolvedValue({ success: 0, failed: 0 });
  const storageMock = jest.requireMock('../../services/StorageService');
  storageMock.uploadImageFromLocalUri.mockReset();
  storageMock.uploadImageFromLocalUri.mockResolvedValue('https://storage.example.com/foto.jpg');
  storageMock.uploadLaudoPdf.mockReset();
  storageMock.uploadLaudoPdf.mockResolvedValue('https://storage.example.com/laudo.pdf');

  // Limpar contadores de chamadas dos mocks de database
  mockMarkSincronizado.mockClear();
  mockMarkErroSync.mockClear();
  mockIncrementTentativas.mockClear();
  mockResetTentativas.mockClear();
  mockGetVistoriasNaoSincronizadas.mockClear();
  mockGetVistoriasNaoSincronizadas.mockReturnValue([]);
  mockGetAgendamentosNaoSincronizados.mockClear();
  mockGetAgendamentosNaoSincronizados.mockReturnValue([]);
  mockMarkAgendamentoSincronizado.mockClear();
  mockDeleteAgendamento.mockClear();
  mockCheckRealInternet.mockClear();
  mockCheckRealInternet.mockResolvedValue(true);
});

afterEach(() => {
  // Cancelar qualquer retry timer pendente para evitar open handles
  cancelAutoRetry();
  jest.clearAllTimers();
});

// ─── Suite principal ──────────────────────────────────────────────────────────

describe('syncPendentes', () => {
  it('manual retry renews exhausted attempts without deleting the local inspection', async () => {
    const exhausted = makeVistoria({ tentativas_sync: 5, erro_sync: 'network error' });
    const runSync = jest.fn((sql: string) => {
      if (sql.includes('UPDATE vistorias_offline')) exhausted.tentativas_sync = 0;
    });
    const getDb = jest.requireMock('../../utils/database').getDb as jest.Mock;
    getDb.mockReturnValueOnce({ runSync }).mockReturnValueOnce({ runSync });
    mockGetVistoriasNaoSincronizadas.mockReturnValue([exhausted]);
    expect(await forceSyncAll()).toEqual({ sucesso: 1, falha: 0 });
    expect(runSync).toHaveBeenCalledWith(expect.stringContaining('SET tentativas_sync = 0'), ['uid-1']);
    expect(runSync).toHaveBeenCalledWith(expect.stringContaining('AND agente_uid = ?'), ['uid-1']);
    expect(runSync).toHaveBeenCalledWith(expect.stringContaining('AND created_by = ?'), ['uid-1']);
    expect(runSync.mock.calls.every(([sql]) => !/DELETE|DROP/.test(sql))).toBe(true);
    expect(mockMarkSincronizado).toHaveBeenCalledWith(exhausted.id);
  });
  it('sends only the current actor inspections and preserves the other actor attempts', async () => {
    mockGetVistoriasNaoSincronizadas.mockReturnValue([
      makeVistoria({ id: 'other', agente_uid: 'uid-2', tentativas_sync: 5, erro_sync: 'Could not find calculoRisco schema cache' }),
      makeVistoria(),
    ]);
    expect(await syncPendentes()).toEqual({ sucesso: 1, falha: 0 });
    expect(mockMarkSincronizado).toHaveBeenCalledWith('v-1');
    expect(mockResetTentativas).not.toHaveBeenCalledWith('other');
    expect(mockUpsertFn.mock.calls.every(([payload]) => payload.agenteUid === 'uid-1')).toBe(true);
  });
  it('does not read, reset or write queues without an authenticated actor', async () => {
    mockSupabase.auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    const getDb = jest.requireMock('../../utils/database').getDb as jest.Mock;
    const runSync = jest.fn();
    getDb.mockReturnValue({ runSync });
    expect(await syncPendentes()).toEqual({ sucesso: 0, falha: 0 });
    expect(await forceSyncAll()).toEqual({ sucesso: 0, falha: 0 });
    expect(mockGetVistoriasNaoSincronizadas).not.toHaveBeenCalled();
    expect(runSync.mock.calls.filter(([sql]) => /vistorias_offline|document_ack_events_local/.test(sql))).toEqual([]);
    getDb.mockImplementation(() => ({ runSync: jest.fn() }));
    expect(mockRpcFn).not.toHaveBeenCalled();
  });

  // ── Critério 1: sem internet real, NÃO consome fila ────────────────────────

  it('retorna { sucesso:0, falha:0 } sem tocar na fila quando não há internet real', async () => {
    mockCheckRealInternet.mockResolvedValue(false);
    mockGetVistoriasNaoSincronizadas.mockReturnValue([makeVistoria()]);

    const resultado = await syncPendentes();

    expect(resultado).toEqual({ sucesso: 0, falha: 0 });
    // Fila NÃO deve ter sido consultada
    expect(mockGetVistoriasNaoSincronizadas).not.toHaveBeenCalled();
    // Tentativas NÃO devem ter sido incrementadas
    expect(mockIncrementTentativas).not.toHaveBeenCalled();
  });

  it('NÃO agenda retry quando early-exit por falta de internet real', async () => {
    jest.useFakeTimers();
    try {
      mockCheckRealInternet.mockResolvedValue(false);
      mockGetVistoriasNaoSincronizadas.mockReturnValue([makeVistoria()]);

      await syncPendentes();

      // Avançar 35s — nenhum retry deve ter sido agendado
      await jest.advanceTimersByTimeAsync(35_000);
      expect(mockGetVistoriasNaoSincronizadas).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  // ── Critério 2: nunca envia file:// ao Supabase ────────────────────────────

  it('payload upsert nunca contém file:// quando upload falhou', async () => {
    const { uploadImageFromLocalUri } = require('../../services/StorageService');
    uploadImageFromLocalUri.mockRejectedValueOnce(new Error('network error'));

    // Foto local que NÃO foi uploadada (upload falhou)
    mockGetVistoriasNaoSincronizadas.mockReturnValue([
      makeVistoria({ foto_url: 'file:///local/foto.jpg' }),
    ]);

    const resultado = await syncPendentes();

    // Se upsert foi chamado (em algum fallback), não deve conter file://
    expect(resultado).toEqual({ sucesso: 0, falha: 1 });
    expect(mockUpsertFn).toHaveBeenCalled();
    expect(mockMarkSincronizado).not.toHaveBeenCalledWith('v-1');
    expect(mockMarkErroSync).toHaveBeenCalledWith('v-1', 'Dados enviados; mídia local pendente de upload.');

    for (const call of mockUpsertFn.mock.calls) {
      const payload = Array.isArray(call[0]) ? call[0][0] : call[0];
      if (!payload) continue;
      expect(payload.fotoUrl).toBeNull();
      expect(payload.media_manifest).toMatchObject({ version: 1, expected: 1, available: 0 });
      expect(JSON.stringify(payload.media_manifest)).not.toContain('file:');
    }
  });

  it('remove fotosUrls file:// do payload quando upload de evidencia falha', async () => {
    const { uploadImageFromLocalUri } = require('../../services/StorageService');
    uploadImageFromLocalUri.mockRejectedValueOnce(new Error('network error'));

    mockGetVistoriasNaoSincronizadas.mockReturnValue([
      makeVistoria({
        fotos_urls: JSON.stringify([
          'file:///local/evidencia.jpg',
          'https://cdn.example.com/evidencia-ok.jpg',
        ]),
      }),
    ]);

    const resultado = await syncPendentes();

    expect(resultado).toEqual({ sucesso: 0, falha: 1 });
    expect(mockUpsertFn).toHaveBeenCalled();
    const payload = mockUpsertFn.mock.calls[0][0];
    const fotosUrls = Array.isArray(payload) ? payload[0].fotosUrls : payload.fotosUrls;
    expect(fotosUrls).toEqual(['https://cdn.example.com/evidencia-ok.jpg']);
    expect(mockMarkSincronizado).not.toHaveBeenCalledWith('v-1');
    expect(mockMarkErroSync).toHaveBeenCalledWith('v-1', 'Dados enviados; mídia local pendente de upload.');
  });

  it('buildSupabasePayload passa fotoUrl https:// corretamente', async () => {
    mockGetVistoriasNaoSincronizadas.mockReturnValue([
      makeVistoria({ foto_url: 'https://cdn.example.com/foto.jpg' }),
    ]);

    await syncPendentes();

    expect(mockUpsertFn).toHaveBeenCalledTimes(1);
    const payload = mockUpsertFn.mock.calls[0][0];
    const fotoUrl = Array.isArray(payload) ? payload[0].fotoUrl : payload.fotoUrl;
    expect(fotoUrl).toBe('https://cdn.example.com/foto.jpg');
  });

  // ── Critério 5: status contract ────────────────────────────────────────────

  it('buildSupabasePayload usa status concluida (não sincronizado)', async () => {
    mockGetVistoriasNaoSincronizadas.mockReturnValue([makeVistoria()]);

    await syncPendentes();

    expect(mockUpsertFn).toHaveBeenCalledTimes(1);
    const payload = mockUpsertFn.mock.calls[0][0];
    const status = Array.isArray(payload) ? payload[0].status : payload.status;
    expect(status).toBe('concluida');
  });

  // ── Critério 4: appointment sync ───────────────────────────────────────────

  it('envia a finalizaÃ§Ã£o pela RPC oficial sem permitir protocolo escolhido pelo app', async () => {
    mockGetVistoriasNaoSincronizadas.mockReturnValue([makeVistoria()]);

    await syncPendentes();

    expect(mockRpcFn).toHaveBeenCalledWith(
      'sync_finalized_inspection',
      expect.objectContaining({
        p_inspection: expect.objectContaining({
          id: 'v-1',
          status: 'concluida',
        }),
      }),
    );
    const payload = mockRpcFn.mock.calls[0][1].p_inspection;
    expect(payload).not.toHaveProperty('protocolo');
    expect(payload).not.toHaveProperty('protocol_seq');
    expect(mockFromFn).not.toHaveBeenCalled();
  });

  it('sincroniza documento e ciência somente depois de enviar a vistoria ao servidor', async () => {
    const order: string[] = [];
    mockGetVistoriasNaoSincronizadas.mockReturnValue([makeVistoria()]);
    mockRpcFn = jest.fn(async () => {
      order.push('vistoria');
      return { data: { protocol: 'TCS-VIS-20260813-0001' }, error: null };
    });
    mockSupabase.rpc = mockRpcFn;
    mockSyncPreparedGeneratedDocuments.mockImplementation(async () => {
      order.push('documento');
      return { success: 0, failed: 0 };
    });
    mockSyncPendingDocumentAcknowledgements.mockImplementation(async () => {
      order.push('ciencia');
      return { success: 0, failed: 0 };
    });

    await syncPendentes();

    expect(order).toEqual(['vistoria', 'documento', 'ciencia']);
  });

  it('sincroniza agendamento pendente (status != deletado)', async () => {
    mockGetVistoriasNaoSincronizadas.mockReturnValue([]);
    mockGetAgendamentosNaoSincronizados.mockReturnValue([makeAgendamento({ criado_por_uid: 'uid-1' })]);

    await syncPendentes();

    expect(mockMarkAgendamentoSincronizado).toHaveBeenCalledWith('ag-1');
  });

  it('não envia em nome próprio o agendamento pendente criado por outra conta no aparelho', async () => {
    mockGetAgendamentosNaoSincronizados.mockReturnValue([makeAgendamento()]);

    await syncPendentes();

    expect(mockRpcFn).not.toHaveBeenCalledWith('upsert_operational_appointment', expect.anything());
    expect(mockMarkAgendamentoSincronizado).not.toHaveBeenCalled();
  });

  it('agente designado conclui agendamento de outra pessoa sem tentar recriá-lo', async () => {
    mockGetAgendamentosNaoSincronizados.mockReturnValue([makeAgendamento({ status: 'concluido', vistoria_id: 'v-1' })]);

    await syncPendentes();

    expect(mockRpcFn).toHaveBeenCalledWith('transition_operational_appointment', { p_id: 'ag-1', p_status: 'concluido', p_inspection_id: 'v-1' });
    expect(mockRpcFn).not.toHaveBeenCalledWith('upsert_operational_appointment', expect.anything());
    expect(mockMarkAgendamentoSincronizado).toHaveBeenCalledWith('ag-1');
  });

  it('deleta agendamento com tombstone (status=deletado)', async () => {
    mockGetVistoriasNaoSincronizadas.mockReturnValue([]);
    mockGetAgendamentosNaoSincronizados.mockReturnValue([
      makeAgendamento({ status: 'deletado', sincronizado: 0 }),
    ]);

    await syncPendentes();

    expect(mockRpcFn).toHaveBeenCalledWith('delete_operational_appointment', { p_id: 'ag-1' });
    // Deve ter removido o registro local
    expect(mockDeleteAgendamento).toHaveBeenCalledWith('ag-1');
  });

  // ── Testes existentes ─────────────────────────────────────────────────────

  it('retorna { sucesso:0, falha:0 } quando não há pendentes', async () => {
    mockGetVistoriasNaoSincronizadas.mockReturnValue([]);
    const resultado = await syncPendentes();
    expect(resultado).toEqual({ sucesso: 0, falha: 0 });
  });

  it('sincroniza uma vistoria com sucesso', async () => {
    mockGetVistoriasNaoSincronizadas.mockReturnValue([makeVistoria()]);
    const resultado = await syncPendentes();
    expect(resultado.sucesso).toBe(1);
    expect(resultado.falha).toBe(0);
    expect(mockMarkSincronizado).toHaveBeenCalledWith('v-1');
  });

  it('informa falha em vez de falso sucesso para vistorias com tentativas esgotadas (≥5)', async () => {
    mockGetVistoriasNaoSincronizadas.mockReturnValue([
      makeVistoria({ tentativas_sync: 5 }),
    ]);
    const resultado = await syncPendentes();
    expect(resultado.sucesso).toBe(0);
    expect(resultado.falha).toBe(1);
    expect(mockMarkSincronizado).not.toHaveBeenCalled();
  });

  it('processa a fila operacional sem consultar marcadores de conta técnica', async () => {
    mockGetVistoriasNaoSincronizadas.mockReturnValue([makeVistoria()]);

    await expect(syncPendentes()).resolves.toEqual({ sucesso: 1, falha: 0 });

    expect(mockGetVistoriasNaoSincronizadas).toHaveBeenCalledTimes(1);
    expect(mockMarkSincronizado).toHaveBeenCalledWith('v-1');
  });

  it('recupera vistoria esgotada pelo erro antigo de schema calculoRisco', async () => {
    mockGetVistoriasNaoSincronizadas.mockReturnValue([
      makeVistoria({
        tentativas_sync: 5,
        erro_sync: "Could not find the 'calculoRisco' column of 'vistorias' in the schema cache",
      }),
    ]);

    const resultado = await syncPendentes();

    expect(mockResetTentativas).toHaveBeenCalledWith('v-1');
    expect(mockMarkSincronizado).toHaveBeenCalledWith('v-1');
    expect(resultado).toEqual({ sucesso: 1, falha: 0 });
  });

  it('protege contra execuções simultâneas', async () => {
    let liberarConectividade!: (online: boolean) => void;
    mockCheckRealInternet.mockImplementationOnce(() => new Promise<boolean>(resolve => {
      liberarConectividade = resolve;
    }));
    mockGetVistoriasNaoSincronizadas.mockReturnValue([makeVistoria()]);

    const primeira = syncPendentes();
    const segunda = syncPendentes();

    // A segunda chamada deve ser barrada enquanto a primeira ainda aguarda rede.
    expect(mockCheckRealInternet).toHaveBeenCalledTimes(1);
    liberarConectividade(true);

    const [r1, r2] = await Promise.all([primeira, segunda]);
    expect(r1).toEqual({ sucesso: 1, falha: 0 });
    expect(r2).toEqual({ sucesso: 0, falha: 0 });
    expect(mockUpsertFn).toHaveBeenCalledTimes(1);
  });

  it('deduplicação: mesmo id nunca gera upsert duplo', async () => {
    mockGetVistoriasNaoSincronizadas
      .mockReturnValueOnce([makeVistoria()])
      .mockReturnValueOnce([]);

    await syncPendentes();
    await syncPendentes();

    expect(mockUpsertFn).toHaveBeenCalledTimes(1);
  });

  it('foto file:// dispara upload via StorageService antes do upsert', async () => {
    const { uploadImageFromLocalUri } = require('../../services/StorageService');
    uploadImageFromLocalUri.mockResolvedValue('https://storage.example.com/foto.jpg');

    const vistoriaComFoto = makeVistoria({ foto_url: 'file:///cache/foto.jpg' });
    mockGetVistoriasNaoSincronizadas.mockReturnValue([vistoriaComFoto]);

    const resultado = await syncPendentes();

    expect(uploadImageFromLocalUri).toHaveBeenCalledWith(
      'file:///cache/foto.jpg',
      expect.any(String)
    );

    // 1º envio registra a vistoria (o upload exige que ela exista); 2º leva a foto.
    expect(mockUpsertFn).toHaveBeenCalledTimes(2);
    expect(mockUpsertFn.mock.invocationCallOrder[0]).toBeLessThan(uploadImageFromLocalUri.mock.invocationCallOrder[0]);
    expect(mockUpsertFn.mock.calls[0][0].fotoUrl).toBeNull();
    const payload = mockUpsertFn.mock.calls[1][0];
    const fotoUrlNoPayload = Array.isArray(payload) ? payload[0].fotoUrl : payload.fotoUrl;
    expect(fotoUrlNoPayload).toMatch(/^https:\/\//);
    expect(fotoUrlNoPayload).not.toMatch(/^file:\/\//);

    expect(resultado.sucesso).toBe(1);
  });

  it('tira da fila o PDF que não existe mais no aparelho', async () => {
    const { uploadLaudoPdf } = require('../../services/StorageService');
    mockLaudoExiste = false;
    mockGetVistoriasNaoSincronizadas.mockReturnValue([makeVistoria({ laudo_local_uri: 'file:///cache/sumiu.pdf' })]);

    try {
      await syncPendentes();
    } finally {
      mockLaudoExiste = true;
    }

    expect(uploadLaudoPdf).not.toHaveBeenCalled();
  });

  it('envia PDF criado offline antes de marcar a vistoria como sincronizada', async () => {
    const { uploadLaudoPdf } = require('../../services/StorageService');
    const geradoEm = '2026-07-15T12:00:00.000Z';
    mockGetVistoriasNaoSincronizadas.mockReturnValue([
      makeVistoria({
        laudo_local_uri: 'file:///cache/laudo.pdf',
        laudo_gerado_em: geradoEm,
      }),
    ]);

    const resultado = await syncPendentes();

    expect(uploadLaudoPdf).toHaveBeenCalledWith('file:///cache/laudo.pdf', 'v-1', 'SP');
    const payload = mockUpsertFn.mock.calls[mockUpsertFn.mock.calls.length - 1][0];
    const vistoria = Array.isArray(payload) ? payload[0] : payload;
    expect(vistoria.laudo_url).toBe('https://storage.example.com/laudo.pdf');
    expect(vistoria.laudo_gerado_em).toBe(geradoEm);
    expect(resultado).toEqual({ sucesso: 1, falha: 0 });
    expect(mockMarkSincronizado).toHaveBeenCalledWith('v-1');
  });

  it('a preliminar da fila não troca a cópia oficial quando já existe a final', async () => {
    const { uploadLaudoPdf } = require('../../services/StorageService');
    const { officialCopyIsFinal } = require('../../services/OfficialCopyService');
    mockGetVistoriasNaoSincronizadas.mockImplementation(() => [
      makeVistoria({ laudo_local_uri: 'file:///documentos/laudos-pendentes/v-1-preliminar.pdf' }),
    ]);
    officialCopyIsFinal.mockResolvedValueOnce(true);
    await syncPendentes();
    expect(uploadLaudoPdf).not.toHaveBeenCalled();

    await syncPendentes();
    expect(uploadLaudoPdf).toHaveBeenCalledTimes(1);
  });

  it('falha de upsert incrementa tentativas e marca erro', async () => {
    mockUpsertFn.mockResolvedValue({ error: { message: 'network error' } });
    mockGetVistoriasNaoSincronizadas.mockReturnValue([makeVistoria()]);

    const resultado = await syncPendentes();

    // Cancelar retry imediatamente para não deixar timer aberto
    cancelAutoRetry();

    expect(resultado.sucesso).toBe(0);
    expect(resultado.falha).toBe(1);
    expect(mockIncrementTentativas).toHaveBeenCalledWith('v-1');
    expect(mockMarkErroSync).toHaveBeenCalledWith('v-1', 'network error');
  });

  it('preserva vistoria offline bloqueada por limite sem gastar tentativas nem agendar retry', async () => {
    jest.useFakeTimers();
    try {
      const limitError = { message: 'inspection_creation_blocked', details: '{"reason":"limit_reached"}' };
      mockUpsertFn.mockResolvedValue({ error: limitError });
      mockGetVistoriasNaoSincronizadas.mockReturnValue([makeVistoria()]);

      const resultado = await syncPendentes();

      expect(resultado).toEqual({ sucesso: 0, falha: 1 });
      expect(mockIncrementTentativas).not.toHaveBeenCalled();
      expect(mockMarkSincronizado).not.toHaveBeenCalled();
      expect(mockMarkErroSync).toHaveBeenCalledWith('v-1', expect.stringContaining('permanece salva'));

      const chamadas = mockUpsertFn.mock.calls.length;
      await jest.advanceTimersByTimeAsync(31_000);
      expect(mockUpsertFn).toHaveBeenCalledTimes(chamadas);
    } finally {
      jest.useRealTimers();
    }
  });

  it('backoff: retry agendado em 30s após falha', async () => {
    jest.useFakeTimers();
    try {
      mockUpsertFn
        .mockResolvedValueOnce({ error: { message: 'network error' } }) // batch falha
        .mockResolvedValueOnce({ error: { message: 'network error' } }) // individual fallback
        .mockResolvedValue({ error: null }); // retry ok

      mockGetVistoriasNaoSincronizadas
        .mockReturnValueOnce([makeVistoria()])
        .mockReturnValue([]);

      const resultado = await syncPendentes();
      expect(resultado.falha).toBe(1);

      const chamatasAntes = mockGetVistoriasNaoSincronizadas.mock.calls.length;

      // 29.999ms: nenhum timer disparou ainda
      await jest.advanceTimersByTimeAsync(29_999);
      expect(mockGetVistoriasNaoSincronizadas.mock.calls.length).toBe(chamatasAntes);

      // +1ms = 30.000ms total: timer dispara
      await jest.advanceTimersByTimeAsync(1);
      await jest.runAllTimersAsync();
      expect(mockGetVistoriasNaoSincronizadas.mock.calls.length).toBeGreaterThan(chamatasAntes);

      cancelAutoRetry();
    } finally {
      jest.useRealTimers();
    }
  });

  it('vistoria esgotada (5 tentativas) é ignorada sem incrementar', async () => {
    mockGetVistoriasNaoSincronizadas.mockReturnValue([
      makeVistoria({ tentativas_sync: 5 }),
    ]);
    const resultado = await syncPendentes();

    expect(resultado).toEqual({ sucesso: 0, falha: 1 });
    expect(mockIncrementTentativas).not.toHaveBeenCalled();
    expect(mockMarkErroSync).not.toHaveBeenCalled();
  });
});

describe('withInspectionSyncLock', () => {
  it('serializa duas operações da mesma vistoria', async () => {
    const order: string[] = [];
    let release: () => void = () => {};
    const first = withInspectionSyncLock('v-1', async () => {
      order.push('inicio-1');
      await new Promise<void>(resolve => { release = resolve; });
      order.push('fim-1');
    });
    const second = withInspectionSyncLock('v-1', async () => { order.push('inicio-2'); });
    await new Promise(resolve => setImmediate(resolve));
    expect(order).toEqual(['inicio-1']);
    release();
    await Promise.all([first, second]);
    expect(order).toEqual(['inicio-1', 'fim-1', 'inicio-2']);
  });
});

describe('fila de vistorias sob a trava', () => {
  it('relê a vistoria depois de adquirir a trava', async () => {
    const dbMock = jest.requireMock('../../utils/database');
    const { uploadLaudoPdf } = require('../../services/StorageService');
    mockGetVistoriasNaoSincronizadas.mockReturnValue([makeVistoria({ laudo_local_uri: 'file:///cache/antigo.pdf' })]);
    dbMock.getVistoriaById.mockReturnValueOnce(makeVistoria());

    await syncPendentes();

    expect(uploadLaudoPdf).not.toHaveBeenCalled();
  });

  it('segue para a próxima quando outro envio não termina', async () => {
    jest.useFakeTimers();
    let soltar!: () => void;
    const preso = withInspectionSyncLock('v-1', () => new Promise<void>(resolve => { soltar = resolve; }));
    mockGetVistoriasNaoSincronizadas.mockReturnValue([makeVistoria()]);
    try {
      const rodada = syncPendentes(true);
      await jest.advanceTimersByTimeAsync(LIMITE_ENVIO_VISTORIA_MS + 1000);
      await expect(rodada).resolves.toEqual({ sucesso: 0, falha: 1 });
    } finally {
      cancelAutoRetry();
      soltar();
      await preso;
      jest.useRealTimers();
    }
  });
});
