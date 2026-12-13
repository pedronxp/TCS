import { recoverInterruptedAcknowledgementSync } from '../documentAcknowledgementDatabase';

const mockRunSync = jest.fn();
jest.mock('../database', () => ({
  ensureDocumentAcknowledgementSchema: () => ({ runSync: mockRunSync }),
}));

it('devolve à fila as ciências presas em syncing, respeitando o teto de tentativas (B9)', () => {
  recoverInterruptedAcknowledgementSync();
  const [sql] = mockRunSync.mock.calls[0];
  expect(sql).toContain("WHERE sync_status = 'syncing'");
  expect(sql).toContain("CASE WHEN attempts >= 8 THEN 'failed' ELSE 'pending' END");
});
