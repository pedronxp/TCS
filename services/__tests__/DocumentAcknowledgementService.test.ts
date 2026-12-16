jest.mock('expo-file-system', () => ({
  File: class {
    uri: string;
    exists = true;
    constructor(...parts: Array<string | { uri?: string }>) {
      this.uri = parts
        .map(part => typeof part === 'string' ? part : part.uri || '')
        .filter(Boolean)
        .join('/');
    }
    delete() {}
    copy() {}
  },
  Directory: class {
    uri: string;
    exists = true;
    constructor(...parts: Array<string | { uri?: string }>) {
      this.uri = parts
        .map(part => typeof part === 'string' ? part : part.uri || '')
        .filter(Boolean)
        .join('/');
    }
    create() {}
  },
  Paths: { document: 'file:///documents' },
}));

jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///documents/',
  makeDirectoryAsync: jest.fn().mockResolvedValue(undefined),
  getInfoAsync: jest.fn().mockResolvedValue({ exists: true, size: 100 }),
  deleteAsync: jest.fn().mockResolvedValue(undefined),
  copyAsync: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn().mockResolvedValue('device-id'),
  setItemAsync: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../utils/documentIntegrity', () => ({
  canonicalize: (value: unknown) => JSON.stringify(value),
  createDocumentSnapshot: (documentType: string, templateVersion: string, vistoriaId: string, trainingMode: boolean, payload: object) =>
    ({ documentType, templateVersion, vistoriaId, trainingMode, payload }),
  hasMinimumSignature: (strokes: unknown[]) => strokes.length > 0,
  hashCanonical: jest.fn().mockResolvedValue('a'.repeat(64)),
  normalizeSignatureStrokes: (value: unknown) => value,
  sha256Bytes: jest.fn().mockResolvedValue('b'.repeat(64)),
  sha256File: jest.fn().mockResolvedValue({ hash: 'b'.repeat(64), byteSize: 100 }),
  sha256String: jest.fn().mockResolvedValue('c'.repeat(64)),
}));

jest.mock('../../utils/documentAcknowledgementDatabase', () => ({
  clearGeneratedDocumentLocalFile: jest.fn(),
  findReusableGeneratedDocument: jest.fn(),
  getGeneratedDocument: jest.fn(),
  getAcknowledgementEvent: jest.fn(),
  refreshRemoteDocumentPreview: jest.fn(),
  reconcileRemoteDocumentAvailability: jest.fn(),
  getNextDocumentVersion: jest.fn().mockReturnValue({ version: 1, supersedesId: null }),
  listAcknowledgementEventsForDocument: jest.fn().mockReturnValue([]),
  listGeneratedDocuments: jest.fn().mockReturnValue([]),
  listPendingAcknowledgementEvents: jest.fn(),
  listPendingGeneratedDocuments: jest.fn(),
  markGeneratedDocumentBlocked: jest.fn(),
  markGeneratedDocumentSuperseded: jest.fn(),
  listBlockedDocuments: jest.fn(() => []),
  unblockGeneratedDocument: jest.fn(),
  markAcknowledgementConfirmed: jest.fn(),
  markAcknowledgementFailed: jest.fn(),
  markAcknowledgementSuperseded: jest.fn(),
  markAcknowledgementSignatureUploaded: jest.fn(),
  markAcknowledgementSyncing: jest.fn(),
  recoverInterruptedAcknowledgementSync: jest.fn(),
  saveAcknowledgementEvent: jest.fn(),
  saveGeneratedDocument: jest.fn(),
  updateGeneratedDocumentRemote: jest.fn(),
  updateGeneratedDocumentVersion: jest.fn(),
}));

jest.mock('../StorageService', () => ({
  encodeDocumentEvidencePath: (path: string) => `document-evidence:${path}`,
  getSignedUrl: jest.fn().mockResolvedValue('https://signed.example.test/document.pdf'),
  uploadDocumentEvidenceFile: jest.fn().mockResolvedValue('user/vistoria/document/document.pdf'),
  uploadDocumentSignatureEvidence: jest.fn().mockResolvedValue('user/vistoria/document/signature.json'),
}));

const mockRpc = jest.fn();
jest.mock('../../utils/supabase', () => ({
  supabase: {
    auth: { getSession: jest.fn(async () => ({ data: { session: { user: { id: 'owner' } } }, error: null })) },
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: jest.fn(),
  },
}));

jest.mock('../../utils/logger', () => ({ logger: { warn: jest.fn() } }));

import {
  createAcknowledgementEvent,
  prepareGeneratedDocument,
  syncPendingDocumentAcknowledgements,
  syncPreparedGeneratedDocuments,
  verifyDocumentIntegrity,
  loadRemoteInspectionDocuments,
} from '../DocumentAcknowledgementService';
import { INITIAL_ACKNOWLEDGEMENT_DECLARATION, LocalAcknowledgementEvent, LocalGeneratedDocument } from '../../types/documentAcknowledgement';

const databaseMock = require('../../utils/documentAcknowledgementDatabase');
const storageMock = require('../StorageService');

const document: LocalGeneratedDocument = {
  id: '30000000-0000-4000-8000-000000000001',
  vistoriaId: '40000000-0000-4000-8000-000000000001',
  documentType: 'report',
  documentVersion: 1,
  templateVersion: 'report-v1',
  contentSnapshot: JSON.stringify({ documentType: 'report', payload: {} }),
  contentHash: 'a'.repeat(64),
  pdfHash: 'b'.repeat(64),
  pdfLocalUri: 'file:///documents/document.pdf',
  previewHtml: '<html><body>Documento</body></html>',
  remotePath: null,
  byteSize: 100,
  createdBy: 'owner',
  createdAtDevice: '2026-07-17T10:00:00.000Z',
  trainingMode: false,
  status: 'pending_upload',
  supersedesId: null,
};

const pendingEvent: LocalAcknowledgementEvent = {
  id: '50000000-0000-4000-8000-000000000001',
  clientEventId: '60000000-0000-4000-8000-000000000001',
  documentId: document.id,
  outcome: 'acknowledged',
  declarationVersion: 'v1',
  declarationText: INITIAL_ACKNOWLEDGEMENT_DECLARATION.text,
  declarationHash: 'a'.repeat(64),
  recipientName: 'Pessoa Teste',
  recipientRelationship: 'Morador',
  signatureStrokes: [{ points: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.5 }] }],
  signatureHash: 'a'.repeat(64),
  reason: null,
  witness: null,
  occurredAtDevice: '2026-07-17T10:01:00.000Z',
  recordedAtServer: null,
  deviceIdHash: 'c'.repeat(64),
  createdBy: document.createdBy,
  syncStatus: 'pending',
  protocol: null,
  remoteSignaturePath: null,
  errorCode: null,
  attempts: 0,
  trainingMode: false,
  correctionOf: null,
  correctionReason: null,
};

describe('DocumentAcknowledgementService', () => {
  it('hydrates another author immutable document without reassigning identity or regenerating it', async () => {
    const { supabase } = require('../../utils/supabase');
    const remote = { id: 'remote-document', vistoria_id: 'inspection-remote', document_type: 'report', document_version: 2,
      template_version: 'v1', content_snapshot: { payload: { agenteNome: 'Pedro' } }, content_hash: 'a'.repeat(64), pdf_hash: 'b'.repeat(64),
      storage_path: 'pedro/inspection/remote/document.pdf', byte_size: 100, created_by: 'pedro', created_at_device: '2026-11-11', status: 'available', training_mode: false };
    supabase.from.mockImplementation((table: string) => table === 'generated_documents'
      ? { select: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ order: async () => ({ data: [remote], error: null }) }) }) }) }) }
      : { select: () => ({ in: () => ({ eq: async () => ({ data: [{ id: 'confirmed-event', client_event_id: 'event', document_id: 'remote-document', outcome: 'acknowledged', created_by: 'owner', recorded_at_server: '2026-11-11', protocol: 'science-1' }], error: null }) }) }) });
    databaseMock.getGeneratedDocument.mockReturnValue(null);
    const [loaded, parallel] = await Promise.all([
      loadRemoteInspectionDocuments('inspection-remote'),
      loadRemoteInspectionDocuments('inspection-remote'),
    ]);
    expect(parallel).toEqual(loaded);
    expect(loaded[0]).toMatchObject({ id: 'remote-document', createdBy: 'pedro', documentVersion: 2, status: 'available', remotePath: remote.storage_path, pdfLocalUri: null });
    expect(loaded[0].previewHtml).toContain('https://signed.example.test/document.pdf');
    expect(databaseMock.saveGeneratedDocument).toHaveBeenCalledWith(loaded[0]);
    expect(databaseMock.saveGeneratedDocument).toHaveBeenCalledTimes(1);
    expect(mockRpc).not.toHaveBeenCalled();
    expect(databaseMock.saveAcknowledgementEvent).toHaveBeenCalledWith(expect.objectContaining({ id: 'confirmed-event', syncStatus: 'confirmed', createdBy: 'owner' }));
  });
  beforeEach(() => {
    jest.clearAllMocks();
    databaseMock.getGeneratedDocument.mockReturnValue(document);
    databaseMock.findReusableGeneratedDocument.mockReturnValue(null);
    databaseMock.getNextDocumentVersion.mockReturnValue({ version: 1, supersedesId: null });
    databaseMock.listPendingAcknowledgementEvents.mockReturnValue([]);
    databaseMock.listPendingGeneratedDocuments.mockReturnValue([]);
  });

  it('cria nova versão vinculada à versão anterior sem substituir seu pacote local', async () => {
    databaseMock.getNextDocumentVersion.mockReturnValue({ version: 2, supersedesId: document.id });

    const next = await prepareGeneratedDocument({
      vistoriaId: document.vistoriaId,
      documentType: 'report',
      templateVersion: 'report-v2',
      payload: { risk: 'high', score: 8 },
      pdfUri: 'file:///source/report-v2.pdf',
      previewHtml: '<html><body>Versão 2</body></html>',
      createdBy: document.createdBy,
    });

    expect(next.documentVersion).toBe(2);
    expect(next.supersedesId).toBe(document.id);
    expect(next.contentSnapshot).toContain('report-v2');
    expect(databaseMock.saveGeneratedDocument).toHaveBeenCalledWith(next);
  });

  it('reutiliza a versão ativa quando o conteúdo não mudou', async () => {
    databaseMock.findReusableGeneratedDocument.mockReturnValue(document);

    const reused = await prepareGeneratedDocument({
      vistoriaId: document.vistoriaId,
      documentType: 'report',
      templateVersion: 'report-v1',
      payload: {},
      pdfUri: 'file:///source/repeated.pdf',
      previewHtml: '<html><body>Documento</body></html>',
      createdBy: document.createdBy,
    });

    expect(reused).toBe(document);
    expect(databaseMock.saveGeneratedDocument).not.toHaveBeenCalled();
    expect(databaseMock.getNextDocumentVersion).not.toHaveBeenCalled();
  });

  it('brasão diferente muda o hash; sem identidade própria o hash é o de sempre', async () => {
    const { registrarIdentidadeUsada } = require('../../utils/identidadeUsada');
    databaseMock.findReusableGeneratedDocument.mockReturnValue(document);
    // Aqui o hash precisa depender do conteúdo; no resto do arquivo ele é fixo.
    const { hashCanonical } = require('../../utils/documentIntegrity');
    hashCanonical.mockImplementation(async (value: unknown) => JSON.stringify(value));
    const hashCom = async (identidade?: object) => {
      registrarIdentidadeUsada(document.vistoriaId, identidade);
      await prepareGeneratedDocument({
        vistoriaId: document.vistoriaId, documentType: 'report', templateVersion: 'report-v1',
        payload: {}, pdfUri: 'file:///a.pdf', previewHtml: '<p/>', createdBy: document.createdBy,
      });
      return databaseMock.findReusableGeneratedDocument.mock.calls.at(-1)![2] as string;
    };
    const semIdentidade = await hashCom();
    const comBrasao = await hashCom({ crestDataUri: 'data:image/webp;base64,QUJD' });
    const outroBrasao = await hashCom({ crestDataUri: 'data:image/webp;base64,WFla' });

    expect(new Set([semIdentidade, comBrasao, outroBrasao]).size).toBe(3);
    expect(await hashCom()).toBe(semIdentidade);
    hashCanonical.mockResolvedValue('a'.repeat(64));
  });

  it('does not release a final local PDF before authoritative registration succeeds', async () => {
    mockRpc.mockResolvedValue({ data: null, error: new Error('media_revision_conflict') });
    await expect(prepareGeneratedDocument({
      vistoriaId: document.vistoriaId, documentType: 'report', templateVersion: 'report-v3',
      payload: { documentStatus: 'final', mediaRevision: 10 }, pdfUri: 'file:///source/final.pdf',
      previewHtml: '<html>Final</html>', createdBy: document.createdBy,
    })).rejects.toMatchObject({ name: 'DocumentPublicationError', cause: expect.objectContaining({ message: 'media_revision_conflict' }) });
    expect(databaseMock.saveGeneratedDocument).toHaveBeenCalled();
    expect(databaseMock.updateGeneratedDocumentRemote).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), 'available');
  });

  it('a repeated final preparation still registers a pending preserved package', async () => {
    databaseMock.findReusableGeneratedDocument.mockReturnValue(document);
    mockRpc.mockResolvedValue({ data: { ok: true }, error: null });
    const prepared = await prepareGeneratedDocument({
      vistoriaId: document.vistoriaId, documentType: 'report', templateVersion: 'report-v3',
      payload: { documentStatus: 'final' }, pdfUri: 'file:///source/final.pdf', previewHtml: '<html>Final</html>', createdBy: document.createdBy,
    });
    expect(mockRpc).toHaveBeenCalledWith('register_generated_document', expect.anything());
    expect(prepared.status).toBe('available');
  });

  it('não permite ciência sem confirmação explícita', async () => {
    await expect(createAcknowledgementEvent({
      documentId: document.id,
      outcome: 'acknowledged',
      declaration: INITIAL_ACKNOWLEDGEMENT_DECLARATION,
      declarationAccepted: false,
      recipientName: 'Pessoa Teste',
      recipientRelationship: 'Morador',
      signatureStrokes: pendingEvent.signatureStrokes,
      createdBy: document.createdBy,
    })).rejects.toThrow('declaração');
  });

  it('exige motivo para recusa', async () => {
    await expect(createAcknowledgementEvent({
      documentId: document.id,
      outcome: 'refused',
      declaration: INITIAL_ACKNOWLEDGEMENT_DECLARATION,
      declarationAccepted: false,
      recipientName: 'Pessoa Teste',
      recipientRelationship: 'Morador',
      reason: '',
      createdBy: document.createdBy,
    })).rejects.toThrow('motivo');
  });

  it('exige testemunha quando a política da coleta determina', async () => {
    await expect(createAcknowledgementEvent({
      documentId: document.id,
      outcome: 'unable_to_sign',
      declaration: INITIAL_ACKNOWLEDGEMENT_DECLARATION,
      declarationAccepted: false,
      recipientName: 'Pessoa Teste',
      recipientRelationship: 'Morador',
      reason: 'Impossibilidade física',
      witnessRequired: true,
      createdBy: document.createdBy,
    })).rejects.toThrow('testemunha');
  });

  it('registra impossibilidade com motivo sem exigir assinatura', async () => {
    const event = await createAcknowledgementEvent({
      documentId: document.id,
      outcome: 'unable_to_sign',
      declaration: INITIAL_ACKNOWLEDGEMENT_DECLARATION,
      declarationAccepted: false,
      recipientName: 'Pessoa Teste',
      recipientRelationship: 'Morador',
      reason: 'Impossibilidade física',
      createdBy: document.createdBy,
    });
    expect(event.outcome).toBe('unable_to_sign');
    expect(event.signatureStrokes).toBeNull();
    expect(event.syncStatus).toBe('pending');
  });

  it('mantém demonstração de treinamento fora da fila remota', async () => {
    databaseMock.getGeneratedDocument.mockReturnValue({ ...document, trainingMode: true });
    const event = await createAcknowledgementEvent({
      documentId: document.id,
      outcome: 'refused',
      declaration: INITIAL_ACKNOWLEDGEMENT_DECLARATION,
      declarationAccepted: false,
      recipientName: 'Pessoa Teste',
      recipientRelationship: 'Morador',
      reason: 'Apenas demonstração',
      createdBy: document.createdBy,
      trainingMode: true,
    });
    expect(event.syncStatus).toBe('confirmed');
    expect(event.protocol).toMatch(/^TREINAMENTO-/);
    expect(event.trainingMode).toBe(true);
  });

  it('finaliza a fila com a mesma chave idempotente', async () => {
    databaseMock.listPendingAcknowledgementEvents.mockReturnValue([pendingEvent]);
    mockRpc.mockResolvedValue({
      data: {
        event_id: pendingEvent.id,
        protocol: 'TCS-CIE-20260717-50000000',
        recorded_at_server: '2026-07-17T10:02:00.000Z',
        signature_storage_path: 'user/vistoria/document/signature.json',
        idempotent: false,
      },
      error: null,
    });
    await expect(syncPendingDocumentAcknowledgements()).resolves.toEqual({ success: 1, failed: 0, blocked: 0 });
    expect(mockRpc).toHaveBeenCalledWith('finalize_document_acknowledgement', expect.objectContaining({
      p_payload: expect.objectContaining({ client_event_id: pendingEvent.clientEventId }),
    }));
    expect(databaseMock.markAcknowledgementConfirmed).toHaveBeenCalledWith(
      pendingEvent.id,
      'TCS-CIE-20260717-50000000',
      '2026-07-17T10:02:00.000Z',
      'user/vistoria/document/signature.json'
    );
    expect(databaseMock.clearGeneratedDocumentLocalFile).toHaveBeenCalledWith(document.id);
  });

  it('publica versão preparada mesmo quando ainda não existe evento de ciência', async () => {
    databaseMock.listPendingGeneratedDocuments.mockReturnValue([document]);
    mockRpc.mockResolvedValue({ data: { document_id: document.id, status: 'available' }, error: null });

    await expect(syncPreparedGeneratedDocuments()).resolves.toEqual({ success: 1, failed: 0, blocked: 0 });
    expect(mockRpc).toHaveBeenCalledWith('register_generated_document', expect.objectContaining({
      p_payload: expect.objectContaining({ document_id: document.id }),
    }));
    expect(databaseMock.updateGeneratedDocumentRemote).toHaveBeenLastCalledWith(
      document.id,
      'user/vistoria/document/document.pdf',
      'available',
    );
  });

  it('retoma upload parcial sem reenviar o PDF e conserva a chave do evento', async () => {
    const partialDocument = { ...document, remotePath: 'user/vistoria/document/document.pdf' };
    databaseMock.getGeneratedDocument.mockReturnValue(partialDocument);
    databaseMock.listPendingAcknowledgementEvents.mockReturnValue([pendingEvent]);
    mockRpc.mockResolvedValue({
      data: {
        event_id: pendingEvent.id,
        protocol: 'TCS-CIE-20260717-50000000',
        recorded_at_server: '2026-07-17T10:02:00.000Z',
        signature_storage_path: 'user/vistoria/document/signature.json',
        idempotent: true,
      },
      error: null,
    });

    await expect(syncPendingDocumentAcknowledgements()).resolves.toEqual({ success: 1, failed: 0, blocked: 0 });
    expect(storageMock.uploadDocumentEvidenceFile).not.toHaveBeenCalled();
    expect(mockRpc).toHaveBeenCalledWith('finalize_document_acknowledgement', expect.objectContaining({
      p_payload: expect.objectContaining({ client_event_id: pendingEvent.clientEventId }),
    }));
  });

  it('reutiliza a assinatura já enviada quando uma tentativa anterior falhou', async () => {
    const eventWithUploadedSignature = {
      ...pendingEvent,
      remoteSignaturePath: 'user/vistoria/document/signature.json',
    };
    databaseMock.getGeneratedDocument.mockReturnValue({
      ...document,
      remotePath: 'user/vistoria/document/document.pdf',
    });
    databaseMock.listPendingAcknowledgementEvents.mockReturnValue([eventWithUploadedSignature]);
    mockRpc.mockResolvedValue({
      data: {
        event_id: pendingEvent.id,
        protocol: 'TCS-CIE-20260717-50000000',
        recorded_at_server: '2026-07-17T10:02:00.000Z',
        signature_storage_path: eventWithUploadedSignature.remoteSignaturePath,
        idempotent: true,
      },
      error: null,
    });

    await expect(syncPendingDocumentAcknowledgements()).resolves.toEqual({ success: 1, failed: 0, blocked: 0 });

    expect(storageMock.uploadDocumentSignatureEvidence).not.toHaveBeenCalled();
    expect(mockRpc).toHaveBeenCalledWith('finalize_document_acknowledgement', expect.objectContaining({
      p_payload: expect.objectContaining({
        signature_storage_path: eventWithUploadedSignature.remoteSignaturePath,
      }),
    }));
  });

  it('informa que a vistoria ainda precisa ser sincronizada antes da ciência', async () => {
    databaseMock.listPendingAcknowledgementEvents.mockReturnValue([pendingEvent]);
    mockRpc.mockResolvedValue({ data: null, error: { code: 'P0002', message: 'inspection_not_found' } });

    await expect(syncPendingDocumentAcknowledgements()).resolves.toEqual({ success: 0, failed: 1, blocked: 0 });

    expect(databaseMock.markAcknowledgementFailed).toHaveBeenCalledWith(pendingEvent.id, 'inspection_not_synced');
  });

  it('encerra a tentativa local quando a mesma versão já foi finalizada pela web', async () => {
    databaseMock.listPendingAcknowledgementEvents.mockReturnValue([pendingEvent]);
    mockRpc.mockResolvedValue({ data: null, error: { code: '23505', message: 'document_already_acknowledged' } });

    await expect(syncPendingDocumentAcknowledgements()).resolves.toEqual({ success: 0, failed: 0, blocked: 0 });

    expect(databaseMock.markAcknowledgementSuperseded).toHaveBeenCalledWith(pendingEvent.id);
    expect(databaseMock.markAcknowledgementFailed).not.toHaveBeenCalled();
  });

  it('persiste a assinatura enviada mesmo quando a finalização falha', async () => {
    databaseMock.listPendingAcknowledgementEvents.mockReturnValue([pendingEvent]);
    mockRpc.mockResolvedValue({ data: null, error: { code: 'P0002', message: 'inspection_not_found' } });

    await syncPendingDocumentAcknowledgements();

    expect(databaseMock.markAcknowledgementSignatureUploaded).toHaveBeenCalledWith(
      pendingEvent.id,
      'user/vistoria/document/signature.json'
    );
  });

  it('recusa documento remoto cujo hash não confere com a versão registrada', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: jest.fn().mockResolvedValue(new Uint8Array([1, 2, 3]).buffer),
    }) as any;
    try {
      await expect(verifyDocumentIntegrity({ ...document, pdfLocalUri: null, remotePath: 'user/vistoria/document/document.pdf' })).resolves.toBe(true);
      const integrityMock = require('../../utils/documentIntegrity');
      integrityMock.sha256Bytes.mockResolvedValueOnce('0'.repeat(64));
      await expect(verifyDocumentIntegrity({ ...document, pdfLocalUri: null, remotePath: 'user/vistoria/document/document.pdf' })).resolves.toBe(false);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('preserva falha de autorização para tratamento controlado', async () => {
    databaseMock.listPendingAcknowledgementEvents.mockReturnValue([pendingEvent]);
    mockRpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'document_scope_denied' } });
    await expect(syncPendingDocumentAcknowledgements()).resolves.toEqual({ success: 0, failed: 1, blocked: 0 });
    expect(databaseMock.markAcknowledgementFailed).toHaveBeenCalledWith(pendingEvent.id, 'authorization_denied');
  });

  it('exige confirmação para substituir uma versão que já tem ciência (B10)', async () => {
    databaseMock.findReusableGeneratedDocument.mockReturnValue(null);
    databaseMock.listGeneratedDocuments.mockReturnValueOnce([{ ...document, documentType: 'report', status: 'available' }]);
    databaseMock.listAcknowledgementEventsForDocument.mockReturnValueOnce([{ syncStatus: 'confirmed' } as any]);
    await expect(prepareGeneratedDocument({
      vistoriaId: document.vistoriaId, documentType: 'report', templateVersion: 'v1', payload: {},
      pdfUri: 'file:///novo.pdf', previewHtml: '<p/>', createdBy: 'owner',
    })).rejects.toThrow('acknowledged_version_exists');
    expect(databaseMock.saveGeneratedDocument).not.toHaveBeenCalled();
  });

  it('ignora o token das URLs assinadas ao comparar versões (B10)', async () => {
    databaseMock.findReusableGeneratedDocument.mockReturnValue({ ...document, status: 'available' });
    const integridade = require('../../utils/documentIntegrity');
    const base = 'https://x.supabase.co/storage/v1/object/sign/fotos/a.jpg';
    await prepareGeneratedDocument({
      vistoriaId: document.vistoriaId, documentType: 'report', templateVersion: 'v1',
      payload: { fotosUrls: [`${base}?token=abc`] },
      pdfUri: 'file:///novo.pdf', previewHtml: '<p/>', createdBy: 'owner',
    });
    expect(integridade.hashCanonical).toHaveBeenLastCalledWith(expect.objectContaining({ payload: { fotosUrls: [base] } }));
  });

  it('não coleta ciência em versão substituída nem duplica o resultado da mesma versão', async () => {
    const coleta = {
      documentId: document.id, outcome: 'refused' as const, declaration: { version: '1', text: 'x' },
      declarationAccepted: false, recipientName: 'Maria', recipientRelationship: 'Moradora',
      reason: 'não quis', createdBy: 'owner',
    };
    databaseMock.getGeneratedDocument.mockReturnValueOnce({ ...document, status: 'superseded' });
    await expect(createAcknowledgementEvent(coleta as any)).rejects.toThrow('substituída');
    databaseMock.getGeneratedDocument.mockReturnValueOnce({ ...document, status: 'available' });
    databaseMock.listAcknowledgementEventsForDocument.mockReturnValueOnce([{ syncStatus: 'pending' } as any]);
    await expect(createAcknowledgementEvent(coleta as any)).rejects.toThrow('já tem um resultado');
    expect(databaseMock.saveAcknowledgementEvent).not.toHaveBeenCalled();
  });
  describe('erros definitivos de publicação e versão', () => {
    const { supabase } = require('../../utils/supabase');
    const chain = (result: unknown) => {
      const c: any = {};
      ['select', 'eq', 'order', 'limit', 'or', 'in'].forEach(method => { c[method] = () => c; });
      c.then = (resolve: any, reject: any) => Promise.resolve(result).then(resolve, reject);
      return c;
    };
    const rpcError = (code: string, message: string) => mockRpc.mockResolvedValue({ data: null, error: { code, message } });

    beforeEach(() => {
      mockRpc.mockReset();
      supabase.from.mockReset();
      databaseMock.listPendingGeneratedDocuments.mockReturnValue([document]);
    });

    it('42501 de responsável técnico bloqueia o documento, tira da fila e não conta como falha', async () => {
      rpcError('42501', 'technical_responsibility_required');
      await expect(syncPreparedGeneratedDocuments()).resolves.toEqual({ success: 0, failed: 0, blocked: 1 });
      expect(databaseMock.markGeneratedDocumentBlocked).toHaveBeenCalledWith(document.id, 'technical_responsibility_required');
      expect(databaseMock.updateGeneratedDocumentRemote).not.toHaveBeenCalledWith(document.id, expect.anything(), 'available');
    });

    it.each([['42501', 'document_scope_denied'], ['P0001', 'inspection_deleted']])('vistoria excluída (%s %s) para de tentar', async (code, message) => {
      mockRpc.mockImplementation(async (name: string) => name === 'deleted_inspection_ids'
        ? { data: [document.vistoriaId], error: null }
        : { data: null, error: { code, message } });
      await expect(syncPreparedGeneratedDocuments()).resolves.toEqual({ success: 0, failed: 0, blocked: 1 });
      expect(databaseMock.markGeneratedDocumentBlocked).toHaveBeenCalledWith(document.id, 'inspection_deleted');
    });

    it('sem acesso a uma vistoria que não foi excluída segue tentando', async () => {
      mockRpc.mockImplementation(async (name: string) => name === 'deleted_inspection_ids'
        ? { data: [], error: null }
        : { data: null, error: { code: '42501', message: 'document_scope_denied' } });
      await expect(syncPreparedGeneratedDocuments()).resolves.toEqual({ success: 0, failed: 1, blocked: 0 });
      expect(databaseMock.markGeneratedDocumentBlocked).not.toHaveBeenCalled();
    });

    it('23505 de outro documento na mesma versão bloqueia como versão repetida', async () => {
      rpcError('23505', 'duplicate key value violates unique constraint generated_documents_vistoria_id_document_type_document_version_key');
      supabase.from.mockReturnValue(chain({ data: [{ id: 'outro', pdf_hash: 'f'.repeat(64), storage_path: 'outro.pdf' }], error: null }));
      await expect(syncPreparedGeneratedDocuments()).resolves.toEqual({ success: 0, failed: 0, blocked: 1 });
      expect(databaseMock.markGeneratedDocumentBlocked).toHaveBeenCalledWith(document.id, 'version_conflict');
    });

    it('23505 em que o registro remoto é o mesmo documento marca como enviado', async () => {
      rpcError('23505', 'duplicate key');
      supabase.from.mockReturnValue(chain({ data: [{ id: 'outro-id', pdf_hash: document.pdfHash, storage_path: 'remoto/doc.pdf' }], error: null }));
      await expect(syncPreparedGeneratedDocuments()).resolves.toEqual({ success: 1, failed: 0, blocked: 0 });
      expect(databaseMock.updateGeneratedDocumentRemote).toHaveBeenLastCalledWith(document.id, 'remoto/doc.pdf', 'available');
      expect(databaseMock.markGeneratedDocumentBlocked).not.toHaveBeenCalled();
    });

    it('23505 com o mesmo id remoto também conta como enviado', async () => {
      rpcError('23505', 'duplicate key');
      supabase.from.mockReturnValue(chain({ data: [{ id: document.id, pdf_hash: 'x', storage_path: null }], error: null }));
      await expect(syncPreparedGeneratedDocuments()).resolves.toEqual({ success: 1, failed: 0, blocked: 0 });
    });

    it('23505 sem conseguir consultar o servidor continua com nova tentativa', async () => {
      rpcError('23505', 'duplicate key');
      supabase.from.mockReturnValue(chain({ data: null, error: { message: 'fetch failed' } }));
      await expect(syncPreparedGeneratedDocuments()).resolves.toEqual({ success: 0, failed: 1, blocked: 0 });
      expect(databaseMock.markGeneratedDocumentBlocked).not.toHaveBeenCalled();
    });

    it.each([
      ['rede', { message: 'Network request failed' }],
      ['5xx', { code: '503', message: 'Service Unavailable' }],
      ['sessão expirada', { code: 'PGRST301', message: 'JWT expired' }],
      ['42501 sem responsável técnico', { code: '42501', message: 'permission denied for table' }],
    ])('erro de %s continua com nova tentativa', async (_nome, error) => {
      mockRpc.mockResolvedValue({ data: null, error });
      await expect(syncPreparedGeneratedDocuments()).resolves.toEqual({ success: 0, failed: 1, blocked: 0 });
      expect(databaseMock.markGeneratedDocumentBlocked).not.toHaveBeenCalled();
    });

    it('documento já bloqueado não é reenviado nem apagado', async () => {
      const { publishGeneratedDocument } = require('../DocumentAcknowledgementService');
      await expect(publishGeneratedDocument({ ...document, syncBlockCode: 'version_conflict' })).rejects.toThrow('Já existe essa versão');
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it('gera a mensagem pela causa, sem mandar verificar a conexão quando não é conexão', async () => {
      const base = {
        vistoriaId: document.vistoriaId, documentType: 'report' as const, templateVersion: 'v1',
        payload: { documentStatus: 'final' }, pdfUri: 'file:///source.pdf', previewHtml: '<p/>', createdBy: document.createdBy,
      };
      supabase.from.mockReturnValue(chain({ data: [], error: null }));
      rpcError('42501', 'technical_responsibility_required');
      const tecnica = await prepareGeneratedDocument(base).catch(e => e as Error);
      expect((tecnica as Error).message).toMatch(/Só quem fez a vistoria/);
      expect((tecnica as Error).message).not.toMatch(/conexão/);

      rpcError('23505', 'duplicate key');
      supabase.from.mockReturnValue(chain({ data: [{ id: 'outro', pdf_hash: 'f'.repeat(64), storage_path: 'o.pdf' }], error: null }));
      const versao = await prepareGeneratedDocument({ ...base, payload: { documentStatus: 'final', n: 2 } }).catch(e => e as Error);
      expect((versao as Error).message).toMatch(/Já existe essa versão/);
      expect((versao as Error).message).toMatch(/outra versão/);

      mockRpc.mockResolvedValue({ data: null, error: { message: 'Network request failed' } });
      supabase.from.mockReturnValue(chain({ data: [], error: null }));
      const rede = await prepareGeneratedDocument({ ...base, payload: { documentStatus: 'final', n: 3 } }).catch(e => e as Error);
      expect((rede as Error).message).toMatch(/Verifique a conexão/);
    });

    describe('próxima versão', () => {
      const { resolveNextDocumentVersion } = require('../DocumentAcknowledgementService');
      it('usa a maior entre a remota e a local quando há internet', async () => {
        databaseMock.getNextDocumentVersion.mockReturnValue({ version: 3, supersedesId: 'local-2' });
        supabase.from.mockReturnValue(chain({ data: [{ id: 'remoto-5', document_version: 5 }], error: null }));
        await expect(resolveNextDocumentVersion('v', 'report')).resolves.toEqual({ version: 6, supersedesId: 'remoto-5' });
      });
      it('mantém a local quando ela é maior ou igual', async () => {
        databaseMock.getNextDocumentVersion.mockReturnValue({ version: 4, supersedesId: 'local-3' });
        supabase.from.mockReturnValue(chain({ data: [{ id: 'remoto-3', document_version: 3 }], error: null }));
        await expect(resolveNextDocumentVersion('v', 'report')).resolves.toEqual({ version: 4, supersedesId: 'local-3' });
      });
      it('sem internet segue com a versão local', async () => {
        databaseMock.getNextDocumentVersion.mockReturnValue({ version: 2, supersedesId: 'local-1' });
        supabase.from.mockReturnValue(chain(Promise.reject(new Error('Network request failed'))));
        await expect(resolveNextDocumentVersion('v', 'report')).resolves.toEqual({ version: 2, supersedesId: 'local-1' });
        supabase.from.mockReturnValue(chain({ data: null, error: { message: 'fetch failed' } }));
        await expect(resolveNextDocumentVersion('v', 'report')).resolves.toEqual({ version: 2, supersedesId: 'local-1' });
      });
      it('não trava o campo quando a consulta demora', async () => {
        jest.useFakeTimers();
        try {
          databaseMock.getNextDocumentVersion.mockReturnValue({ version: 2, supersedesId: 'local-1' });
          supabase.from.mockReturnValue(chain(new Promise(() => undefined)));
          const pending = resolveNextDocumentVersion('v', 'report');
          await jest.advanceTimersByTimeAsync(4100);
          await expect(pending).resolves.toEqual({ version: 2, supersedesId: 'local-1' });
        } finally {
          jest.useRealTimers();
        }
      });
      it('treinamento não consulta o servidor', async () => {
        databaseMock.getNextDocumentVersion.mockReturnValue({ version: 2, supersedesId: null });
        await resolveNextDocumentVersion('v', 'report', true);
        expect(supabase.from).not.toHaveBeenCalled();
      });
    });

    describe('ciência ligada a documento bloqueado', () => {
      beforeEach(() => {
        databaseMock.listPendingAcknowledgementEvents.mockReturnValue([pendingEvent]);
        databaseMock.getGeneratedDocument.mockReturnValue(document);
      });
      it('preserva a ciência, bloqueia o documento e não conta como falha de envio', async () => {
        rpcError('42501', 'technical_responsibility_required');
        await expect(syncPendingDocumentAcknowledgements()).resolves.toEqual({ success: 0, failed: 0, blocked: 1 });
        expect(databaseMock.markGeneratedDocumentBlocked).toHaveBeenCalledWith(document.id, 'technical_responsibility_required');
        expect(databaseMock.markAcknowledgementFailed).toHaveBeenCalledWith(pendingEvent.id, 'technical_responsibility_required');
        expect(databaseMock.markAcknowledgementSuperseded).not.toHaveBeenCalled();
      });
      it('versão repetida de outro documento bloqueia; do mesmo documento segue como falha comum', async () => {
        rpcError('23505', 'duplicate key');
        supabase.from.mockReturnValue(chain({ data: [], error: null }));
        await expect(syncPendingDocumentAcknowledgements()).resolves.toEqual({ success: 0, failed: 0, blocked: 1 });
        expect(databaseMock.markGeneratedDocumentBlocked).toHaveBeenCalledWith(document.id, 'version_conflict');

        databaseMock.markGeneratedDocumentBlocked.mockClear();
        supabase.from.mockReturnValue(chain({ data: [{ id: document.id, pdf_hash: document.pdfHash, storage_path: 'a.pdf' }], error: null }));
        await expect(syncPendingDocumentAcknowledgements()).resolves.toEqual({ success: 0, failed: 1, blocked: 0 });
        expect(databaseMock.markGeneratedDocumentBlocked).not.toHaveBeenCalled();
      });
      it('erro de rede mantém a ciência na fila', async () => {
        mockRpc.mockResolvedValue({ data: null, error: { message: 'Network request failed' } });
        await expect(syncPendingDocumentAcknowledgements()).resolves.toEqual({ success: 0, failed: 1, blocked: 0 });
        expect(databaseMock.markGeneratedDocumentBlocked).not.toHaveBeenCalled();
      });
    });
  });
});

describe('fila de documentos por conta e versão repetida', () => {
  const service = require('../DocumentAcknowledgementService');
  const database = require('../../utils/documentAcknowledgementDatabase');
  const { supabase } = require('../../utils/supabase');
  const storage = require('../StorageService');
  const documento = (status = 'preliminary', criado = '2026-12-16T11:00:00Z') => ({
    id: 'doc-1', vistoriaId: 'v', documentType: 'report', documentVersion: 1, templateVersion: 't',
    contentSnapshot: JSON.stringify({ payload: { documentStatus: status } }), contentHash: 'h', pdfHash: 'p',
    pdfLocalUri: 'file:///a.pdf', previewHtml: '', remotePath: 'owner/v/doc-1/document.pdf', byteSize: 1,
    createdBy: 'owner', createdAtDevice: criado, trainingMode: false, status: 'pending_upload', supersedesId: null,
  });
  const remoto = (issuance = 'preliminary', criado = '2026-12-16T10:00:00Z') =>
    ({ id: 'remoto', document_version: 3, created_at_device: criado, issuance_status: issuance });
  const consulta = (resposta: unknown) => {
    const passo: any = {};
    for (const nome of ['select', 'eq', 'or', 'order', 'in', 'limit']) passo[nome] = () => passo;
    passo.then = (resolve: (valor: unknown) => void) => resolve(resposta);
    return passo;
  };
  const servidor = (linhas: unknown[], eventos: unknown[] = []) => supabase.from
    .mockReturnValueOnce(consulta({ data: [], error: null }))
    .mockReturnValueOnce(consulta({ data: linhas, error: null }))
    .mockReturnValueOnce(consulta({ data: eventos, error: null }));
  const repetida = { error: { code: '23505', message: 'duplicate key' } };

  beforeEach(() => {
    jest.clearAllMocks();
    mockRpc.mockReset();
    supabase.from.mockReset();
    database.listAcknowledgementEventsForDocument.mockReturnValue([]);
    database.listBlockedDocuments.mockReturnValue([]);
    database.listPendingGeneratedDocuments.mockReturnValue([]);
  });

  it('documento de outra conta espera, sem ser enviado nem bloqueado', async () => {
    await expect(service.publishGeneratedDocument({ ...documento(), createdBy: 'outra' })).rejects.toThrow('outra conta');
    expect(mockRpc).not.toHaveBeenCalled();
    expect(database.markGeneratedDocumentBlocked).not.toHaveBeenCalled();
  });

  it.each([
    ['preliminar mais novo que o preliminar de lá', documento(), remoto()],
    ['final mais novo que o final de lá', documento('final'), remoto('final')],
  ])('%s passa para a versão seguinte, sem trocar de documento', async (_caso, local, linha) => {
    mockRpc.mockResolvedValueOnce(repetida).mockResolvedValueOnce({ error: null });
    servidor([linha]);
    await service.publishGeneratedDocument(local);
    expect(database.updateGeneratedDocumentVersion).toHaveBeenCalledWith('doc-1', 4, 'remoto');
    expect(mockRpc.mock.calls[1][1].p_payload).toMatchObject({ document_id: 'doc-1', document_version: 4, supersedes_id: 'remoto', pdf_hash: 'p' });
    expect(database.markGeneratedDocumentBlocked).not.toHaveBeenCalled();
  });

  it.each([
    ['preliminar das 9h depois do final das 10h', documento('preliminary', '2026-12-16T09:00:00Z'), remoto('final'), []],
    ['mais antigo que a versão de lá', documento('final', '2026-12-16T09:00:00Z'), remoto('preliminary'), []],
    ['preliminar novo sobre final', documento(), remoto('final'), []],
    ['preliminar sobre registro antigo sem situação', documento(), remoto('legacy'), []],
    ['sem data no servidor', documento(), { ...remoto(), created_at_device: null }, []],
    ['versão de lá já com ciência', documento(), remoto(), [{ id: 'evento' }]],
  ])('%s: não renumera, bloqueia e mostra a causa', async (_caso, local, linha, eventos) => {
    mockRpc.mockResolvedValueOnce(repetida);
    servidor([linha], eventos);
    await expect(service.publishGeneratedDocument(local)).rejects.toThrow('não a substitui');
    expect(database.updateGeneratedDocumentVersion).not.toHaveBeenCalled();
    expect(database.markGeneratedDocumentBlocked).toHaveBeenCalledWith('doc-1', 'version_conflict');
  });

  it('ciência sem internet em versão já ocupada vai junto, com o PDF e o horário originais', async () => {
    const local = documento();
    const evento = {
      id: 'e1', clientEventId: 'c1', documentId: 'doc-1', outcome: 'refused', declarationVersion: 'v1', declarationText: 't',
      declarationHash: 'h', recipientName: 'Morador Exemplo', recipientRelationship: 'Morador', signatureStrokes: null,
      signatureHash: null, reason: 'motivo', witness: null, occurredAtDevice: '2026-12-16T11:05:00Z', deviceIdHash: null,
      createdBy: 'owner', remoteSignaturePath: null,
    };
    database.listPendingAcknowledgementEvents.mockReturnValue([evento]);
    database.listAcknowledgementEventsForDocument.mockReturnValue([{ ...evento, syncStatus: 'pending' }]);
    database.getGeneratedDocument.mockReturnValueOnce(local).mockReturnValueOnce({ ...local, documentVersion: 4, supersedesId: 'remoto' });
    mockRpc.mockResolvedValueOnce(repetida).mockResolvedValueOnce({ data: { protocol: 'P', recorded_at_server: 'r' }, error: null });
    supabase.from
      .mockReturnValueOnce(consulta({ data: [], error: null }))
      .mockReturnValueOnce(consulta({ data: [remoto()], error: null }))
      .mockReturnValueOnce(consulta({ data: [], error: null }));
    await expect(service.syncPendingDocumentAcknowledgements()).resolves.toEqual({ success: 1, failed: 0, blocked: 0 });
    expect(mockRpc.mock.calls[1][1].p_payload).toMatchObject({
      document_id: 'doc-1', document_version: 4, pdf_hash: 'p', content_hash: 'h', event_id: 'e1', occurred_at_device: '2026-12-16T11:05:00Z',
    });
    expect(database.markAcknowledgementConfirmed).toHaveBeenCalled();
  });

  it('vistoria restaurada volta para a fila sozinha; ainda excluída continua parada', async () => {
    const parado = (id: string, vistoriaId: string) => ({ ...documento(), id, vistoriaId, syncBlockCode: 'inspection_deleted' });
    database.listBlockedDocuments.mockReturnValue([parado('a', 'voltou'), parado('b', 'excluida')]);
    supabase.from.mockReturnValue(consulta({ data: [{ id: 'voltou' }], error: null }));
    await service.syncPreparedGeneratedDocuments();
    expect(database.unblockGeneratedDocument.mock.calls).toEqual([['a']]);
    expect(supabase.from).toHaveBeenCalledTimes(1);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('sem conseguir consultar, nada é desbloqueado', async () => {
    database.listBlockedDocuments.mockReturnValue([{ ...documento(), syncBlockCode: 'inspection_deleted' }]);
    supabase.from.mockReturnValue(consulta({ data: null, error: { message: 'Network request failed' } }));
    await service.syncPreparedGeneratedDocuments();
    expect(database.unblockGeneratedDocument).not.toHaveBeenCalled();
  });

  const publicado = { ...documento('final'), status: 'available' };
  const gerar = () => service.prepareGeneratedDocument({
    vistoriaId: 'v', documentType: 'report', templateVersion: 't', payload: { documentStatus: 'final' },
    pdfUri: 'file:///x.pdf', previewHtml: '', createdBy: 'owner',
  });

  it.each([['substituído no servidor', 'superseded', true], ['ainda válido', 'available', false]])(
    'final %s', async (_caso, status, novo) => {
      database.findReusableGeneratedDocument.mockReturnValue(publicado);
      supabase.from.mockReturnValue(consulta({ data: [{ status }], error: null }));
      mockRpc.mockResolvedValue({ error: null });
      const emitido = await gerar();
      expect(database.markGeneratedDocumentSuperseded.mock.calls.length).toBe(novo ? 1 : 0);
      expect(emitido.id === publicado.id).toBe(!novo);
      database.findReusableGeneratedDocument.mockReset();
    });

  it('o termo não leva o resumo do cabeçalho usado no relatório da mesma vistoria', async () => {
    const { registrarIdentidadeUsada } = require('../../utils/identidadeUsada');
    registrarIdentidadeUsada('v', { motto: 'Frase fictícia' });
    const snapshot = async (documentType: string) => (await service.prepareGeneratedDocument({
      vistoriaId: 'v', documentType, templateVersion: 't', payload: {}, pdfUri: 'file:///x.pdf', previewHtml: '', createdBy: 'owner',
    })).contentSnapshot;
    expect(await snapshot('interdiction_term')).not.toContain('resumoIdentidade');
    expect(await snapshot('report')).toContain('resumoIdentidade');
    registrarIdentidadeUsada('v', undefined);
  });
});
