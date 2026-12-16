import { getDocumentIdentity } from '../DocumentIdentityService';

const mockRpc = jest.fn();
const mockStore = new Map<string, string>();
jest.mock('../../utils/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => mockRpc(...args) } }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key: string) => mockStore.get(key) ?? null),
  setItem: jest.fn(async (key: string, value: string) => { mockStore.set(key, value); }),
}));

const full = {
  found: true,
  version: 'org-1:2',
  identity: { crest: 'QUJD', title: 'Defesa Civil de Cidade Exemplo', motto: null, agency_line: 'COMPDEC' },
};
const expected = { crestDataUri: 'data:image/webp;base64,QUJD', title: 'Defesa Civil de Cidade Exemplo', agencyLine: 'COMPDEC' };

beforeEach(() => { mockRpc.mockReset(); mockStore.clear(); });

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
