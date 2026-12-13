import { Alert } from 'react-native';
import { findPreservedDocument, issueDocument, withDocumentLock } from '../InspectionDocumentService';
import { AcknowledgedVersionError, prepareGeneratedDocument } from '../DocumentAcknowledgementService';
import { listAcknowledgementHistory } from '../../utils/documentAcknowledgementDatabase';

jest.mock('expo-file-system/legacy', () => ({}));
jest.mock('../DocumentAcknowledgementService', () => ({
  AcknowledgedVersionError: class AcknowledgedVersionError extends Error {},
  prepareGeneratedDocument: jest.fn(),
}));
jest.mock('../StorageService', () => ({}));
jest.mock('../../utils/documentAcknowledgementDatabase', () => ({ listAcknowledgementHistory: jest.fn() }));
jest.mock('../../utils/rateLimitUtils', () => ({ checkRateLimit: jest.fn() }));
jest.mock('../../utils/logger', () => ({ logger: { warn: jest.fn() } }));

const prepare = prepareGeneratedDocument as jest.Mock;
const input = { vistoriaId: 'v1' } as Parameters<typeof prepareGeneratedDocument>[0];
const responder = (botao: number) => jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, botoes) => botoes?.[botao].onPress?.());

beforeEach(() => jest.clearAllMocks());

it('não substitui a versão com ciência sem confirmação (B10)', async () => {
  prepare.mockRejectedValue(new AcknowledgedVersionError());
  responder(0);
  await expect(issueDocument(input)).resolves.toBeNull();
  expect(prepare).toHaveBeenCalledTimes(1);
});

it('substitui somente depois de o agente confirmar (B10)', async () => {
  prepare.mockRejectedValueOnce(new AcknowledgedVersionError()).mockResolvedValueOnce({ id: 'novo' });
  responder(1);
  await expect(issueDocument(input)).resolves.toEqual({ id: 'novo' });
  expect(prepare).toHaveBeenLastCalledWith({ ...input, replaceAcknowledged: true });
});

it('recusa a segunda ação simultânea da mesma vistoria (B10)', async () => {
  let liberar!: () => void;
  const primeira = withDocumentLock('v1', () => new Promise<void>(resolve => { liberar = resolve; }));
  await expect(withDocumentLock('v1', jest.fn())).resolves.toBe(false);
  liberar();
  await expect(primeira).resolves.toBe(true);
});

it('prefere a versão que já tem ciência', () => {
  (listAcknowledgementHistory as jest.Mock).mockReturnValue([
    { document: { id: 'nova', status: 'available', documentType: 'technical_report' }, event: null },
    { document: { id: 'ciente', status: 'available', documentType: 'report' }, event: { id: 'e1' } },
    { document: { id: 'termo', status: 'available', documentType: 'interdiction_term' }, event: { id: 'e2' } },
  ]);
  expect(findPreservedDocument('v1')?.id).toBe('ciente');
});
