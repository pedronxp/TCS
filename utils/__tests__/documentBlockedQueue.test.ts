import {
  findReusableGeneratedDocument,
  listAcknowledgementHistory,
  listPendingAcknowledgementEvents,
  listPendingGeneratedDocuments,
  markGeneratedDocumentBlocked,
  unblockGeneratedDocument,
} from '../documentAcknowledgementDatabase';

const mockRunSync = jest.fn();
const mockGetAllSync = jest.fn();
const mockGetFirstSync = jest.fn();
jest.mock('../database', () => ({
  ensureDocumentAcknowledgementSchema: () => ({ withTransactionSync: (acao: () => void) => acao(), runSync: mockRunSync, getAllSync: mockGetAllSync, getFirstSync: mockGetFirstSync }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockGetAllSync.mockReturnValue([]);
  mockGetFirstSync.mockReturnValue(null);
});

describe('documento bloqueado no envio', () => {
  it('sai da fila de publicação e da fila de ciências, sem apagar nada', () => {
    listPendingGeneratedDocuments('u');
    expect(mockGetAllSync.mock.calls[0][0]).toContain('sync_block_code IS NULL');
    listPendingAcknowledgementEvents('u');
    expect(mockGetAllSync.mock.calls[1][0]).toContain('sync_block_code IS NOT NULL');

    markGeneratedDocumentBlocked('doc-1', 'version_conflict');
    const [sql, params] = mockRunSync.mock.calls[0];
    expect(sql).toMatch(/^\s*UPDATE generated_documents_local SET sync_block_code = \?/);
    expect(sql).not.toMatch(/DELETE|pdf_local_uri/i);
    expect(params).toEqual(['version_conflict', 'doc-1']);
  });

  it('cada conta só envia o que é dela', () => {
    listPendingGeneratedDocuments('u');
    expect(mockGetAllSync.mock.calls[0]).toEqual([expect.stringContaining('created_by = ?'), ['u']]);
    listPendingAcknowledgementEvents('u');
    expect(mockGetAllSync.mock.calls[1][0]).toContain("status <> 'available' AND created_by <> ?");
    expect(mockGetAllSync.mock.calls[1][1]).toEqual(['u', 'u', 20]);
    expect(mockRunSync).not.toHaveBeenCalled();
  });

  it('desbloquear não toca em PDF, hash nem horário', () => {
    unblockGeneratedDocument('doc-1');
    const sql = mockRunSync.mock.calls.map(call => call[0]).join(' ');
    expect(sql).toContain('sync_block_code = NULL');
    expect(sql).toContain("sync_status = 'pending'");
    expect(sql).not.toMatch(/DELETE|pdf_|content_|occurred_at|created_at/i);
  });

  it('não é reaproveitado ao gerar o documento de novo', () => {
    findReusableGeneratedDocument('v', 'report', 'hash');
    expect(mockGetFirstSync.mock.calls[0][0]).toContain('sync_block_code IS NULL');
  });

  it('mostra a ciência de documento bloqueado como situação própria, sem perdê-la', () => {
    const documentRow = {
      id: 'doc-1', vistoria_id: 'v', document_type: 'report', document_version: 1, template_version: 't',
      content_snapshot: '{}', content_hash: 'h', pdf_hash: 'p', pdf_local_uri: 'file:///a.pdf', preview_html: '',
      remote_path: null, byte_size: 1, created_by: 'u', created_at_device: 'd', training_mode: 0,
      status: 'pending_upload', supersedes_id: null, sync_block_code: 'technical_responsibility_required',
    };
    const eventRow = {
      id: 'e1', client_event_id: 'c1', document_id: 'doc-1', outcome: 'acknowledged', declaration_version: 'v1',
      declaration_text: 't', declaration_hash: 'h', recipient_name: 'Fulano', recipient_relationship: 'Morador',
      signature_strokes: null, signature_hash: null, reason: null, witness_json: null, occurred_at_device: 'd',
      recorded_at_server: null, device_id_hash: null, created_by: 'u', sync_status: 'failed', protocol: null,
      remote_signature_path: null, error_code: 'technical_responsibility_required', attempts: 1, training_mode: 0,
      correction_of: null, correction_reason: null,
    };
    mockGetAllSync.mockImplementation((sql: string) => sql.includes('generated_documents_local') ? [documentRow] : [eventRow]);
    const [item] = listAcknowledgementHistory('v');
    expect(item.historyStatus).toBe('document_blocked');
    expect(item.document.syncBlockCode).toBe('technical_responsibility_required');
    expect(item.event?.recipientName).toBe('Fulano');
  });
});
