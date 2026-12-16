import { hideDeletedInspections } from '../DeletedInspections';

const mockRpc = jest.fn();
jest.mock('../../utils/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => mockRpc(...args) } }));

const items = [{ id: 'a' }, { id: 'b' }];

beforeEach(() => mockRpc.mockReset());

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
