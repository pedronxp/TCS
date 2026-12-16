import { DELETED_INSPECTION_NOTICE, hideDeletedInspections, isDeletedInspection } from '../DeletedInspections';

const mockRpc = jest.fn();
jest.mock('../../utils/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => mockRpc(...args) } }));

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const items = [{ id: 'a' }, { id: 'b' }];

beforeEach(async () => {
  mockRpc.mockReset();
  await require('@react-native-async-storage/async-storage').clear();
});

it('sem internet continua escondida; restaurada volta, e a não enviada nunca some', async () => {
  mockRpc.mockResolvedValue({ data: ['b'], error: null });
  await hideDeletedInspections(items);
  mockRpc.mockRejectedValue(new Error('Network request failed'));
  await expect(hideDeletedInspections(items)).resolves.toEqual([{ id: 'a' }]);
  await expect(hideDeletedInspections([{ id: 'b', sincronizado: 0 }]))
    .resolves.toEqual([{ id: 'b', sincronizado: 0, erro_sync: DELETED_INSPECTION_NOTICE }]);
  mockRpc.mockResolvedValue({ data: [], error: null });
  await expect(hideDeletedInspections(items)).resolves.toEqual(items);
  mockRpc.mockRejectedValue(new Error('Network request failed'));
  await expect(hideDeletedInspections(items)).resolves.toEqual(items);
});

it('esconde as excluídas no Console sem apagar a cópia local', async () => {
  mockRpc.mockResolvedValue({ data: ['b'], error: null });
  await expect(hideDeletedInspections(items)).resolves.toEqual([{ id: 'a' }]);
  expect(mockRpc).toHaveBeenCalledWith('deleted_inspection_ids', { p_ids: ['a', 'b'] });
  expect(items).toHaveLength(2);
});

it('sem a função no servidor ou sem internet, a lista segue igual', async () => {
  mockRpc.mockResolvedValue({ data: null, error: { code: 'PGRST202' } });
  await expect(hideDeletedInspections(items)).resolves.toEqual(items);
  mockRpc.mockRejectedValue(new Error('Network request failed'));
  await expect(hideDeletedInspections(items)).resolves.toEqual(items);
});

it('a cópia ainda não enviada continua na lista, com o aviso', async () => {
  mockRpc.mockResolvedValue({ data: ['a', 'b'], error: null });
  await expect(hideDeletedInspections([{ id: 'a', sincronizado: 0 }, { id: 'b', sincronizado: 1 }]))
    .resolves.toEqual([{ id: 'a', sincronizado: 0, erro_sync: DELETED_INSPECTION_NOTICE }]);
});

it('só afirma que foi excluída quando o servidor responde', async () => {
  mockRpc.mockResolvedValue({ data: ['a'], error: null });
  await expect(isDeletedInspection('a')).resolves.toBe(true);
  await expect(isDeletedInspection('b')).resolves.toBe(false);
  mockRpc.mockRejectedValue(new Error('Network request failed'));
  await expect(isDeletedInspection('a')).resolves.toBe(false);
});
