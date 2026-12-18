import { officialCopyIsFinal } from '../OfficialCopyService';

const mockRows = jest.fn();
jest.mock('../../utils/supabase', () => {
  const query: any = { select: () => query, eq: () => query, in: () => query, neq: () => mockRows() };
  return { supabase: { from: () => query } };
});

it('reconhece a final por qualquer um dos dois registros', async () => {
  mockRows.mockResolvedValueOnce({ data: [{ issuance_status: 'preliminary', payload_status: 'final' }], error: null });
  await expect(officialCopyIsFinal('v1')).resolves.toBe(true);
  mockRows.mockResolvedValueOnce({ data: [{ issuance_status: 'preliminary', payload_status: 'preliminary' }], error: null });
  await expect(officialCopyIsFinal('v1')).resolves.toBe(false);
});

it('na dúvida lança erro, para a preliminar não ser enviada por cima da final', async () => {
  mockRows.mockResolvedValueOnce({ data: null, error: new Error('rede') });
  await expect(officialCopyIsFinal('v1')).rejects.toThrow('rede');
});
