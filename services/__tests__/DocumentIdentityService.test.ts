import { getDocumentIdentity, refreshOwnDocumentIdentity } from '../DocumentIdentityService';

const mockRpc = jest.fn();
const mockStore = new Map<string, string>();
let mockUid: string | null = 'ana';
const mockLocal = new Map<string, { agente_uid: string; sincronizado: number }>();
jest.mock('../../utils/supabase', () => ({ supabase: {
  rpc: (...args: unknown[]) => mockRpc(...args),
  auth: { getSession: async () => ({ data: { session: mockUid ? { user: { id: mockUid } } : null } }) },
} }));
jest.mock('../../utils/database', () => ({ getVistoriaById: (id: string) => mockLocal.get(id) ?? null }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key: string) => mockStore.get(key) ?? null),
  setItem: jest.fn(async (key: string, value: string) => { mockStore.set(key, value); }),
  removeItem: jest.fn(async (key: string) => { mockStore.delete(key); }),
}));

const full = {
  found: true,
  version: 'org-1:2',
  identity: { crest: 'QUJD', title: 'Defesa Civil de Cidade Exemplo', motto: null, agency_line: 'COMPDEC' },
};
const expected = { crestDataUri: 'data:image/webp;base64,QUJD', title: 'Defesa Civil de Cidade Exemplo', agencyLine: 'COMPDEC' };

beforeEach(() => { mockRpc.mockReset(); mockStore.clear(); mockLocal.clear(); mockUid = 'ana'; });

it('monta a identidade e a usa sem internet depois', async () => {
  mockRpc.mockResolvedValueOnce({ data: full, error: null });
  expect(await getDocumentIdentity('v1')).toEqual(expected);

  mockRpc.mockRejectedValueOnce(new Error('offline'));
  expect(await getDocumentIdentity('v1')).toEqual(expected);
});

it('manda a versão guardada e aproveita a cópia quando nada mudou', async () => {
  mockRpc.mockResolvedValueOnce({ data: full, error: null });
  await getDocumentIdentity('v1');
  mockRpc.mockResolvedValueOnce({ data: { found: true, version: 'org-1:2', unchanged: true }, error: null });

  expect(await getDocumentIdentity('v1')).toEqual(expected);
  expect(mockRpc).toHaveBeenLastCalledWith('get_inspection_document_identity', { p_inspection_id: 'v1', p_known_version: 'org-1:2' });
});

it.each([
  ['função ausente no servidor', { data: null, error: { code: 'PGRST202' } }],
  ['vistoria ainda não enviada', { data: { found: false }, error: null }],
  ['vistoria sem organização', { data: { found: true, version: 'sistema', identity: null }, error: null }],
])('usa o padrão do sistema: %s', async (_name, response) => {
  mockRpc.mockResolvedValueOnce(response);
  expect(await getDocumentIdentity('v2')).toBeUndefined();
});

it('não trava o PDF quando o servidor não responde', async () => {
  jest.useFakeTimers();
  mockRpc.mockReturnValueOnce(new Promise(() => {}));
  const pending = getDocumentIdentity('v3');
  await jest.advanceTimersByTimeAsync(7000);
  await expect(pending).resolves.toBeUndefined();
  jest.useRealTimers();
});

it('função removida do servidor (reversão): volta ao padrão apesar da cópia', async () => {
  mockRpc.mockResolvedValueOnce({ data: full, error: null });
  await getDocumentIdentity('v1');
  mockRpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202' } });
  expect(await getDocumentIdentity('v1')).toBeUndefined();
});

describe('vistoria ainda não enviada, sem internet', () => {
  const own = (organization_id: string, title: string) => ({
    data: { organization_id, version: 1, use_municipal_crest: false, crest: 'QUJD', title }, error: null,
  });
  const offline = () => mockRpc.mockRejectedValue(new Error('Network request failed'));
  const enter = async (uid: string, response: unknown) => {
    mockUid = uid;
    mockRpc.mockResolvedValueOnce(response);
    await refreshOwnDocumentIdentity();
  };

  it('usa o cabeçalho guardado da organização do agente, sem o brasão desligado', async () => {
    await enter('ana', own('org-a', 'Defesa Civil A'));
    mockLocal.set('nova', { agente_uid: 'ana', sincronizado: 0 });
    offline();
    expect(await getDocumentIdentity('nova')).toEqual({ title: 'Defesa Civil A' });
  });

  it('aparelho compartilhado: cada conta só vê a própria organização', async () => {
    await enter('ana', own('org-a', 'Defesa Civil A'));
    await enter('bia', own('org-b', 'Defesa Civil B'));
    mockLocal.set('da-ana', { agente_uid: 'ana', sincronizado: 0 });
    mockLocal.set('da-bia', { agente_uid: 'bia', sincronizado: 0 });
    offline();
    expect(await getDocumentIdentity('da-bia')).toEqual({ title: 'Defesa Civil B' });
    // Bia conectada, vistoria da Ana: padrão do sistema, nunca o cabeçalho de outra conta.
    expect(await getDocumentIdentity('da-ana')).toBeUndefined();
    mockUid = 'ana';
    expect(await getDocumentIdentity('da-ana')).toEqual({ title: 'Defesa Civil A' });
    mockUid = null;
    expect(await getDocumentIdentity('da-ana')).toBeUndefined();
  });

  it('agente individual, ou quem saiu da organização, fica com o padrão', async () => {
    await enter('ana', own('org-a', 'Defesa Civil A'));
    await enter('ana', { data: null, error: { message: 'organization_not_found' } });
    await enter('caio', { data: null, error: { message: 'organization_not_found' } });
    mockLocal.set('dele', { agente_uid: 'caio', sincronizado: 0 });
    mockLocal.set('dela', { agente_uid: 'ana', sincronizado: 0 });
    offline();
    expect(await getDocumentIdentity('dele')).toBeUndefined();
    mockUid = 'ana';
    expect(await getDocumentIdentity('dela')).toBeUndefined();
  });

  it('falha de rede mantém a cópia; vistoria já enviada não recebe a da conta', async () => {
    await enter('ana', own('org-a', 'Defesa Civil A'));
    await enter('ana', { data: null, error: { message: 'Network request failed' } });
    mockLocal.set('nova', { agente_uid: 'ana', sincronizado: 0 });
    mockLocal.set('antiga', { agente_uid: 'ana', sincronizado: 1 });
    offline();
    expect(await getDocumentIdentity('nova')).toEqual({ title: 'Defesa Civil A' });
    expect(await getDocumentIdentity('antiga')).toBeUndefined();
    expect(await getDocumentIdentity('de-outro-aparelho')).toBeUndefined();
  });
});
