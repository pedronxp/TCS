import { File } from 'expo-file-system';
import * as FileSystem from 'expo-file-system/legacy';
import * as SecureStore from 'expo-secure-store';
import { supabase, supabaseUrl } from '../utils/supabase';
import { generateUUID } from '../utils/uuid';
import {
  canonicalize,
  createDocumentSnapshot,
  hasMinimumSignature,
  hashCanonical,
  normalizeSignatureStrokes,
  sha256Bytes,
  sha256File,
  sha256String,
} from '../utils/documentIntegrity';
import {
  clearGeneratedDocumentLocalFile,
  findReusableGeneratedDocument,
  getGeneratedDocument,
  getAcknowledgementEvent,
  refreshRemoteDocumentPreview,
  reconcileRemoteDocumentAvailability,
  getNextDocumentVersion,
  listAcknowledgementEventsForDocument,
  listBlockedDocuments,
  listGeneratedDocuments,
  listPendingAcknowledgementEvents,
  listPendingGeneratedDocuments,
  markGeneratedDocumentBlocked,
  markGeneratedDocumentSuperseded,
  unblockGeneratedDocument,
  markAcknowledgementConfirmed,
  markAcknowledgementFailed,
  markAcknowledgementSuperseded,
  markAcknowledgementSignatureUploaded,
  markAcknowledgementSyncing,
  recoverInterruptedAcknowledgementSync,
  saveAcknowledgementEvent,
  saveGeneratedDocument,
  updateGeneratedDocumentRemote,
  updateGeneratedDocumentVersion,
} from '../utils/documentAcknowledgementDatabase';
import {
  classifyDocumentPublishError,
  DocumentBlockedError,
  DocumentOwnerError,
  DocumentPublicationError,
  isFinalOutcomeConflict,
  syncPreparedDocumentBatch,
} from './DocumentReleaseWorkflow';
import { isDeletedInspection } from './DeletedInspections';
import { identidadeUsada } from '../utils/identidadeUsada';
import {
  CreateAcknowledgementInput,
  DocumentContentSnapshot,
  GeneratedDocumentType,
  LocalAcknowledgementEvent,
  LocalGeneratedDocument,
} from '../types/documentAcknowledgement';
import {
  encodeDocumentEvidencePath,
  getSignedUrl,
  uploadDocumentEvidenceFile,
  uploadDocumentSignatureEvidence,
} from './StorageService';
import { logger } from '../utils/logger';

interface PrepareGeneratedDocumentInput<TPayload extends object> {
  vistoriaId: string;
  documentType: GeneratedDocumentType;
  templateVersion: string;
  payload: TPayload;
  pdfUri: string;
  previewHtml: string;
  createdBy: string;
  trainingMode?: boolean;
  /** Obrigatório para substituir uma versão que já tem ciência registrada. */
  replaceAcknowledged?: boolean;
}

export class AcknowledgedVersionError extends Error {
  constructor() {
    super('acknowledged_version_exists');
    this.name = 'AcknowledgedVersionError';
  }
}

function hasAcknowledgedVersion(vistoriaId: string, documentType: GeneratedDocumentType): boolean {
  return listGeneratedDocuments(vistoriaId).some(document =>
    document.documentType === documentType
    && document.status !== 'superseded'
    && listAcknowledgementEventsForDocument(document.id).some(event => event.syncStatus !== 'superseded'));
}

/**
 * URLs assinadas mudam de token a cada carregamento. Sem remover o token, o mesmo
 * conteúdo ganhava outro hash (e outra versão) toda vez que a tela era reaberta.
 */
function stripSignedUrlTokens<T>(value: T): T {
  if (typeof value === 'string') {
    return (value.includes('/storage/v1/object/sign/') ? value.split('?')[0] : value) as T;
  }
  if (Array.isArray(value)) return value.map(stripSignedUrlTokens) as T;
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, stripSignedUrlTokens(item)])) as T;
  }
  return value;
}

interface FinalizationResult {
  event_id: string;
  protocol: string;
  recorded_at_server: string;
  signature_storage_path: string | null;
  idempotent: boolean;
}

export interface RemoteAcknowledgementHistoryEvent {
  id: string;
  event_kind: 'outcome' | 'corrected' | 'invalidated';
  outcome: string | null;
  protocol: string;
  correction_reason: string | null;
  recorded_at_server: string;
  created_by: string;
}

const ACK_DEVICE_ID_KEY = 'tcs_acknowledgement_device_id_v1';

async function resolveDeviceIdHash(explicit?: string | null): Promise<string | null> {
  if (explicit) return explicit;
  try {
    let localId = await SecureStore.getItemAsync(ACK_DEVICE_ID_KEY);
    if (!localId) {
      localId = generateUUID();
      await SecureStore.setItemAsync(ACK_DEVICE_ID_KEY, localId);
    }
    return sha256String(localId);
  } catch {
    return null;
  }
}

const REMOTE_VERSION_TIMEOUT_MS = 4000;

/**
 * Próxima versão = maior entre a remota e a local. Sem internet (ou se a consulta
 * demorar), segue com a local: o documento nunca deixa de ser gerado no campo.
 */
export async function resolveNextDocumentVersion(
  vistoriaId: string,
  documentType: GeneratedDocumentType,
  trainingMode = false,
): Promise<{ version: number; supersedesId: string | null }> {
  const local = getNextDocumentVersion(vistoriaId, documentType);
  if (trainingMode) return local;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const query = Promise.resolve(
      supabase.from('generated_documents')
        .select('id,document_version')
        .eq('vistoria_id', vistoriaId)
        .eq('document_type', documentType)
        .eq('training_mode', false)
        .order('document_version', { ascending: false })
        .limit(1)
    );
    const timeout = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), REMOTE_VERSION_TIMEOUT_MS); });
    const result = await Promise.race([query, timeout]);
    if (!result || result.error) return local;
    const remote = (result.data as Array<{ id: string; document_version: number }> | null)?.[0];
    if (remote && Number(remote.document_version) + 1 > local.version) {
      return { version: Number(remote.document_version) + 1, supersedesId: remote.id };
    }
  } catch {
    // Sem internet: mantém a versão local.
  } finally {
    if (timer) clearTimeout(timer);
  }
  return local;
}

/** Sem internet, ou se a consulta demorar, não afirma nada. */
async function isSupersededOnServer(documentId: string): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const query = Promise.resolve(supabase.from('generated_documents').select('status').eq('id', documentId).limit(1));
    const timeout = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), REMOTE_VERSION_TIMEOUT_MS); });
    const result = await Promise.race([query, timeout]);
    return Boolean(result && !result.error && (result.data as Array<{ status?: string }> | null)?.[0]?.status === 'superseded');
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function prepareGeneratedDocument<TPayload extends object>(
  input: PrepareGeneratedDocumentInput<TPayload>
): Promise<LocalGeneratedDocument> {
  // Brasão ou cabeçalho diferente é outro documento; sem identidade o hash segue como sempre foi.
  // O termo não usa o cabeçalho, mesmo quando o relatório da mesma vistoria usou.
  const identidade = input.documentType === 'interdiction_term' ? undefined : identidadeUsada(input.vistoriaId);
  const payload = stripSignedUrlTokens(input.payload);
  const snapshot = createDocumentSnapshot(
    input.documentType,
    input.templateVersion,
    input.vistoriaId,
    Boolean(input.trainingMode),
    identidade ? { ...payload, resumoIdentidade: await hashCanonical(identidade) } : payload
  );
  const contentSnapshot = canonicalize(snapshot);
  const contentHash = await hashCanonical(snapshot);
  const confirmFinalIssuance = async (prepared: LocalGeneratedDocument): Promise<LocalGeneratedDocument> => {
    if (!input.trainingMode && (input.payload as { documentStatus?: unknown }).documentStatus === 'final') {
      try {
        const remotePath = await publishGeneratedDocument(prepared);
        return { ...prepared, remotePath, status: 'available' };
      } catch (error) {
        throw new DocumentPublicationError(error);
      }
    }
    return prepared;
  };

  // Reuse the active version when the immutable source content did not change.
  // This prevents repeated taps from creating an unlimited version sequence.
  const reusable = findReusableGeneratedDocument(input.vistoriaId, input.documentType, contentHash);
  if (reusable) {
    const replaced = !input.trainingMode && reusable.status === 'available' && await isSupersededOnServer(reusable.id);
    if (!replaced) return confirmFinalIssuance(reusable);
    markGeneratedDocumentSuperseded(reusable.id);
  }

  if (!input.replaceAcknowledged && hasAcknowledgedVersion(input.vistoriaId, input.documentType)) {
    throw new AcknowledgedVersionError();
  }

  const documentId = generateUUID();
  const documentDirectory = FileSystem.documentDirectory;
  if (!documentDirectory) throw new Error('Diretório privado do aplicativo indisponível');
  const privateDirectory = `${documentDirectory}document-evidence/`;
  const privatePdfUri = `${privateDirectory}${documentId}.pdf`;

  await FileSystem.makeDirectoryAsync(privateDirectory, { intermediates: true });
  const sourceInfo = await FileSystem.getInfoAsync(input.pdfUri);
  if (!sourceInfo.exists) throw new Error('Arquivo do documento não foi encontrado');
  await FileSystem.deleteAsync(privatePdfUri, { idempotent: true });
  await FileSystem.copyAsync({ from: input.pdfUri, to: privatePdfUri });

  const pdf = await sha256File(privatePdfUri);
  const next = await resolveNextDocumentVersion(input.vistoriaId, input.documentType, Boolean(input.trainingMode));
  const document: LocalGeneratedDocument = {
    id: documentId,
    vistoriaId: input.vistoriaId,
    documentType: input.documentType,
    documentVersion: next.version,
    templateVersion: input.templateVersion,
    contentSnapshot,
    contentHash,
    pdfHash: pdf.hash,
    pdfLocalUri: privatePdfUri,
    previewHtml: input.previewHtml,
    remotePath: null,
    byteSize: pdf.byteSize,
    createdBy: input.createdBy,
    createdAtDevice: new Date().toISOString(),
    trainingMode: Boolean(input.trainingMode),
    status: 'pending_upload',
    supersedesId: next.supersedesId,
  };
  try {
    saveGeneratedDocument(document);
  } catch (error) {
    await FileSystem.deleteAsync(privatePdfUri, { idempotent: true }).catch(() => null);
    throw error;
  }
  // A publication failure retains the local package for recovery, but does not
  // release a final document before the server validates signature and media.
  return confirmFinalIssuance(document);
}

export async function createAcknowledgementEvent(
  input: CreateAcknowledgementInput
): Promise<LocalAcknowledgementEvent> {
  const document = getGeneratedDocument(input.documentId);
  if (!document) throw new Error('Documento não encontrado neste dispositivo');
  if (document.status === 'superseded') {
    throw new Error('Esta versão foi substituída. Abra a versão atual do documento.');
  }
  if (listAcknowledgementEventsForDocument(document.id).some(event => event.syncStatus !== 'superseded')) {
    throw new Error('Esta versão já tem um resultado de ciência registrado.');
  }
  const name = input.recipientName.trim();
  const relationship = input.recipientRelationship.trim();
  if (name.length < 2 || relationship.length < 2) {
    throw new Error('Informe o nome e a relação do destinatário com o atendimento');
  }
  if (input.outcome === 'acknowledged' && !input.declarationAccepted) {
    throw new Error('A declaração precisa ser confirmada antes da ciência');
  }
  const normalizedSignature = input.signatureStrokes
    ? normalizeSignatureStrokes(input.signatureStrokes)
    : null;
  if (input.outcome === 'acknowledged' && (!normalizedSignature || !hasMinimumSignature(normalizedSignature))) {
    throw new Error('A assinatura está vazia ou incompleta');
  }
  const reason = input.reason?.trim() || null;
  if (input.outcome !== 'acknowledged' && (!reason || reason.length < 3)) {
    throw new Error('Informe o motivo da recusa ou impossibilidade');
  }
  if (input.witnessRequired && (!input.witness?.name || input.witness.name.trim().length < 2)) {
    throw new Error('A política desta coleta exige uma testemunha');
  }
  const [declarationHash, signatureHash, deviceIdHash] = await Promise.all([
    hashCanonical(input.declaration),
    normalizedSignature ? hashCanonical(normalizedSignature) : Promise.resolve(null),
    resolveDeviceIdHash(input.deviceIdHash),
  ]);
  const eventId = generateUUID();
  const trainingMode = Boolean(input.trainingMode || document.trainingMode);
  const event: LocalAcknowledgementEvent = {
    id: eventId,
    clientEventId: generateUUID(),
    documentId: document.id,
    outcome: input.outcome,
    declarationVersion: input.declaration.version,
    declarationText: input.declaration.text,
    declarationHash,
    recipientName: name,
    recipientRelationship: relationship,
    signatureStrokes: input.outcome === 'acknowledged' ? normalizedSignature : null,
    signatureHash: input.outcome === 'acknowledged' ? signatureHash : null,
    reason: input.outcome === 'acknowledged' ? null : reason,
    witness: input.witness ?? null,
    occurredAtDevice: new Date().toISOString(),
    recordedAtServer: trainingMode ? new Date().toISOString() : null,
    deviceIdHash,
    createdBy: input.createdBy,
    syncStatus: trainingMode ? 'confirmed' : 'pending',
    protocol: trainingMode ? `TREINAMENTO-${eventId.slice(0, 8).toUpperCase()}` : null,
    remoteSignaturePath: null,
    errorCode: null,
    attempts: 0,
    trainingMode,
    correctionOf: null,
    correctionReason: null,
  };
  saveAcknowledgementEvent(event);
  return event;
}

function classifySyncError(error: unknown): string {
  const candidate = error as { code?: string; message?: string };
  const code = candidate?.code || '';
  const message = candidate?.message || '';
  if (code === '42501' || /denied|authorization|permission/i.test(message)) return 'authorization_denied';
  if (code === 'P0002' && /inspection_not_found|vistoria/i.test(message)) return 'inspection_not_synced';
  if (code === 'P0002' || /not_found|not found/i.test(message)) return 'document_not_found';
  if (code === '22023' || /invalid|required/i.test(message)) return 'invalid_evidence';
  if (/network|fetch|timeout/i.test(message)) return 'network_error';
  return 'sync_error';
}

async function ensureDocumentUploaded(document: LocalGeneratedDocument): Promise<string> {
  if (document.remotePath) return document.remotePath;
  if (!document.pdfLocalUri) throw new Error('document_file_missing');
  const path = await uploadDocumentEvidenceFile(
    document.pdfLocalUri,
    document.createdBy,
    document.vistoriaId,
    document.id
  );
  updateGeneratedDocumentRemote(document.id, path, 'pending_upload');
  return path;
}

async function sessionUserId(): Promise<string | null> {
  const { data, error } = await supabase.auth.getSession();
  return error ? null : data.session?.user.id ?? null;
}

/**
 * Versão repetida por outro documento: devolve este mesmo documento numerado
 * depois do último do servidor. O servidor marca as anteriores como
 * substituídas, então só quando este é mais recente que todas, não é preliminar
 * sobre final e nenhuma delas tem ciência. O número não faz parte do que foi
 * assinado (PDF, hash e declaração), por isso a ciência daqui vai junto.
 */
async function renumberAfterServer(document: LocalGeneratedDocument): Promise<LocalGeneratedDocument | null | 'unknown'> {
  try {
    const { data, error } = await supabase.from('generated_documents')
      .select('id,document_version,created_at_device,issuance_status')
      .eq('vistoria_id', document.vistoriaId)
      .eq('document_type', document.documentType)
      .eq('training_mode', false)
      .order('document_version', { ascending: false });
    if (error) return 'unknown';
    const rows = (data ?? []) as Array<{ id: string; document_version: number; created_at_device: string | null; issuance_status: string | null }>;
    if (!rows.length || rows.some(row => row.id === document.id)) return null;
    const created = Date.parse(document.createdAtDevice);
    // Data ausente ou ilegível não prova que este é mais novo.
    if (!rows.every(row => created > Date.parse(row.created_at_device ?? ''))) return null;
    const isFinal = JSON.parse(document.contentSnapshot)?.payload?.documentStatus === 'final';
    // 'legacy' não diz se era final; na dúvida, não substitui.
    if (!isFinal && rows.some(row => row.issuance_status !== 'preliminary')) return null;
    const events = await supabase.from('document_acknowledgement_events')
      .select('id').in('document_id', rows.map(row => row.id)).limit(1);
    if (events.error) return 'unknown';
    if (events.data?.length) return null;
    const version = Number(rows[0].document_version) + 1;
    updateGeneratedDocumentVersion(document.id, version, rows[0].id);
    return { ...document, documentVersion: version, supersedesId: rows[0].id };
  } catch {
    return 'unknown';
  }
}

/**
 * Antes de enviar, revê os bloqueios que podem ter deixado de valer: vistoria
 * restaurada no Console, e ciência presa numa versão que já dá para renumerar.
 * Uma consulta por envio; enquanto nada mudar, nada volta para a fila.
 */
async function releaseResolvedBlocks(userId: string): Promise<void> {
  try {
    const blocked = listBlockedDocuments(userId) ?? [];
    const deleted = blocked.filter(document => document.syncBlockCode === 'inspection_deleted');
    if (deleted.length) {
      // A excluída fica fora da leitura direta; só a que voltou aparece.
      const { data, error } = await supabase.from('vistorias').select('id').in('id', [...new Set(deleted.map(document => document.vistoriaId))]);
      const back = new Set(error ? [] : ((data ?? []) as Array<{ id: string }>).map(row => row.id));
      for (const document of deleted) if (back.has(document.vistoriaId)) unblockGeneratedDocument(document.id);
    }
    for (const document of blocked) {
      if (document.syncBlockCode !== 'version_conflict') continue;
      const waiting = listAcknowledgementEventsForDocument(document.id)
        .some(event => event.syncStatus !== 'confirmed' && event.syncStatus !== 'superseded');
      if (!waiting) continue;
      const next = await renumberAfterServer(document);
      if (next && next !== 'unknown') unblockGeneratedDocument(document.id);
    }
  } catch (error) {
    logger.warn('sync', 'Não foi possível rever documentos bloqueados', { erro: error instanceof Error ? error.message : String(error) });
  }
}

/**
 * Vistoria na lixeira some das funções do servidor, que respondem "sem acesso" ou
 * "não encontrada"; só a consulta das excluídas distingue isso de falha passageira.
 */
async function publishFailureFor(error: unknown, vistoriaId: string) {
  const failure = classifyDocumentPublishError(error);
  const code = (error as { code?: string } | null)?.code;
  if (failure === 'retryable' && ['42501', 'P0001', 'P0002'].includes(code ?? '') && await isDeletedInspection(vistoriaId)) {
    return 'inspection_deleted' as const;
  }
  return failure;
}

/** Publica somente a versão imutável do documento, sem criar um evento de ciência. */
export async function publishGeneratedDocument(document: LocalGeneratedDocument, renumbered = false): Promise<string> {
  if (document.trainingMode) throw new Error('training_document_cannot_be_shared');
  if (document.status === 'available' && document.remotePath) return document.remotePath;
  if (document.syncBlockCode) throw new DocumentBlockedError(document.syncBlockCode);
  if (await sessionUserId() !== document.createdBy) throw new DocumentOwnerError();
  const storagePath = await ensureDocumentUploaded(document);
  const snapshot = JSON.parse(document.contentSnapshot) as DocumentContentSnapshot;
  const { error } = await supabase.rpc('register_generated_document', {
    p_payload: {
      document_id: document.id,
      vistoria_id: document.vistoriaId,
      document_type: document.documentType,
      document_version: document.documentVersion,
      template_version: document.templateVersion,
      content_snapshot: snapshot,
      content_hash: document.contentHash,
      pdf_hash: document.pdfHash,
      storage_path: storagePath,
      byte_size: document.byteSize,
      supersedes_id: document.supersedesId,
      training_mode: false,
      document_created_at_device: document.createdAtDevice,
    },
  });
  if (error) {
    const failure = await publishFailureFor(error, document.vistoriaId);
    if (failure === 'retryable') throw error;
    if (failure === 'version_conflict') {
      const remote = await findSameRemoteDocument(document, storagePath);
      if (remote === 'unknown') throw error;
      if (remote) {
        updateGeneratedDocumentRemote(document.id, remote.storagePath, 'available');
        return remote.storagePath;
      }
      const next = renumbered ? null : await renumberAfterServer(document);
      if (next === 'unknown') throw error;
      if (next) return publishGeneratedDocument({ ...next, remotePath: storagePath }, true);
    }
    markGeneratedDocumentBlocked(document.id, failure);
    logger.warn('sync', 'Documento bloqueado: erro definitivo no envio', { documentId: document.id, causa: failure });
    throw new DocumentBlockedError(failure, error);
  }
  updateGeneratedDocumentRemote(document.id, storagePath, 'available');
  return storagePath;
}

/**
 * Num 23505, confere se o registro remoto é este mesmo documento (mesmo id, hash
 * ou caminho). 'unknown' = não foi possível consultar; tente de novo depois.
 */
async function findSameRemoteDocument(
  document: LocalGeneratedDocument,
  storagePath: string,
): Promise<{ storagePath: string } | null | 'unknown'> {
  try {
    const { data, error } = await supabase.from('generated_documents')
      .select('id,pdf_hash,storage_path')
      .eq('vistoria_id', document.vistoriaId)
      .eq('document_type', document.documentType)
      .or(`id.eq.${document.id},document_version.eq.${document.documentVersion}`);
    if (error) return 'unknown';
    const rows = (data ?? []) as Array<{ id: string; pdf_hash: string | null; storage_path: string | null }>;
    const same = rows.find(row => row.id === document.id
      || row.pdf_hash === document.pdfHash
      || (row.storage_path && row.storage_path === storagePath));
    return same ? { storagePath: same.storage_path || storagePath } : null;
  } catch {
    return 'unknown';
  }
}

export async function syncPreparedGeneratedDocuments(): Promise<{ success: number; failed: number; blocked: number }> {
  const userId = await sessionUserId();
  if (!userId) return { success: 0, failed: 0, blocked: 0 };
  await releaseResolvedBlocks(userId);
  return syncPreparedDocumentBatch(listPendingGeneratedDocuments(userId), async (document) => {
    try {
      await publishGeneratedDocument(document);
    } catch (error) {
      if (error instanceof DocumentBlockedError) throw error;
      logger.warn('sync', 'Falha ao publicar versão documental preparada', {
        documentId: document.id,
        vistoriaId: document.vistoriaId,
        erro: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });
}

export async function createRemoteAcknowledgementLink(
  document: LocalGeneratedDocument,
  expiresInHours = 72,
): Promise<{ token: string; expiresAt: string }> {
  await publishGeneratedDocument(document);
  const { data, error } = await supabase.rpc('create_document_acknowledgement_link', {
    p_document_id: document.id,
    p_expires_in_hours: expiresInHours,
  });
  if (error) throw error;
  const result = Array.isArray(data) ? data[0] : data;
  if (!result?.token || !result?.expires_at) throw new Error('remote_link_creation_failed');
  return {
    token: result.token as string,
    expiresAt: result.expires_at as string,
  };
}

export function remoteAcknowledgementUrl(token: string): string {
  const baseUrl = process.env.EXPO_PUBLIC_DOCUMENT_ACKNOWLEDGEMENT_BASE_URL || 'https://tcsvistoria.pages.dev';
  return `${baseUrl.replace(/\/$/, '')}/ciencia/${encodeURIComponent(token)}`;
}

async function cleanupConfirmedDocument(document: LocalGeneratedDocument, remotePath: string): Promise<void> {
  if (!document.pdfLocalUri) return;
  const signed = await getSignedUrl(encodeDocumentEvidencePath(remotePath), 60);
  if (!signed) return;
  const file = new File(document.pdfLocalUri);
  if (file.exists) file.delete();
  clearGeneratedDocumentLocalFile(document.id);
}

type AcknowledgementSyncResult = { success: number; failed: number; blocked: number };

let acknowledgementSyncInFlight: Promise<AcknowledgementSyncResult> | null = null;

/** Chamadas simultâneas compartilham o mesmo envio, o que torna segura a recuperação de 'syncing'. */
export function syncPendingDocumentAcknowledgements(): Promise<AcknowledgementSyncResult> {
  if (!acknowledgementSyncInFlight) {
    acknowledgementSyncInFlight = sendPendingAcknowledgements()
      .finally(() => { acknowledgementSyncInFlight = null; });
  }
  return acknowledgementSyncInFlight;
}

async function sendPendingAcknowledgements(): Promise<AcknowledgementSyncResult> {
  recoverInterruptedAcknowledgementSync();
  let success = 0;
  let failed = 0;
  let blocked = 0;
  const userId = await sessionUserId();
  const queue = userId ? [...listPendingAcknowledgementEvents(userId)] : [];
  const renumbered = new Set<string>();
  for (let event = queue.shift(); event; event = queue.shift()) {
    const document = getGeneratedDocument(event.documentId);
    if (!document || document.trainingMode) continue;
    markAcknowledgementSyncing(event.id);
    try {
      const storagePath = await ensureDocumentUploaded(document);
      const signatureStoragePath = event.remoteSignaturePath ?? (event.signatureStrokes
        ? await uploadDocumentSignatureEvidence(
            canonicalize(event.signatureStrokes),
            event.createdBy,
            document.vistoriaId,
            document.id
          )
        : null);
      if (!event.remoteSignaturePath && signatureStoragePath) {
        markAcknowledgementSignatureUploaded(event.id, signatureStoragePath);
      }
      const snapshot = JSON.parse(document.contentSnapshot) as DocumentContentSnapshot;
      const { data, error } = await supabase.rpc('finalize_document_acknowledgement', {
        p_payload: {
          event_id: event.id,
          client_event_id: event.clientEventId,
          document_id: document.id,
          vistoria_id: document.vistoriaId,
          document_type: document.documentType,
          document_version: document.documentVersion,
          template_version: document.templateVersion,
          content_snapshot: snapshot,
          content_hash: document.contentHash,
          pdf_hash: document.pdfHash,
          storage_path: storagePath,
          byte_size: document.byteSize,
          supersedes_id: document.supersedesId,
          training_mode: false,
          document_created_at_device: document.createdAtDevice,
          outcome: event.outcome,
          declaration_version: event.declarationVersion,
          declaration_text: event.declarationText,
          declaration_hash: event.declarationHash,
          recipient_name: event.recipientName,
          recipient_relationship: event.recipientRelationship,
          signature_strokes: event.signatureStrokes,
          signature_hash: event.signatureHash,
          signature_storage_path: signatureStoragePath,
          reason: event.reason,
          witness: event.witness,
          witness_required: Boolean(event.witness),
          occurred_at_device: event.occurredAtDevice,
          device_id_hash: event.deviceIdHash,
        },
      });
      if (error) throw error;
      const result = data as FinalizationResult;
      updateGeneratedDocumentRemote(document.id, storagePath, 'available');
      markAcknowledgementConfirmed(
        event.id,
        result.protocol,
        result.recorded_at_server,
        result.signature_storage_path
      );
      // Local cleanup must not turn a confirmed server receipt into a failure.
      await cleanupConfirmedDocument(document, storagePath).catch(() => null);
      success += 1;
    } catch (error) {
      if (isFinalOutcomeConflict(error)) {
        markAcknowledgementSuperseded(event.id);
        logger.warn('sync', 'Tentativa local encerrada porque a versão já possui resultado no servidor', {
          eventId: event.id,
          documentId: document.id,
        });
        continue;
      }
      // Documento sem como ser aceito: a ciência fica preservada no aparelho e a
      // tela mostra a situação (não volta para a fila nem se perde em silêncio).
      const publishFailure = await publishFailureFor(error, document.vistoriaId);
      if (publishFailure !== 'retryable') {
        // Versão repetida só é definitiva se o registro remoto não for este mesmo documento.
        const remote = publishFailure === 'version_conflict'
          ? await findSameRemoteDocument(document, document.remotePath ?? '')
          : undefined;
        let keepRetrying = remote !== undefined && remote !== null;
        if (remote === null && !renumbered.has(event.id)) {
          const next = await renumberAfterServer(document);
          if (next && next !== 'unknown') {
            renumbered.add(event.id);
            queue.unshift(event);
            continue;
          }
          keepRetrying = next === 'unknown';
        }
        if (!keepRetrying) {
          markGeneratedDocumentBlocked(document.id, publishFailure);
          markAcknowledgementFailed(event.id, publishFailure);
          logger.warn('sync', 'Ciência preservada: documento bloqueado', { eventId: event.id, documentId: document.id, causa: publishFailure });
          blocked += 1;
          continue;
        }
      }
      const errorCode = classifySyncError(error);
      markAcknowledgementFailed(event.id, errorCode);
      logger.warn('sync', 'Falha ao sincronizar ciência eletrônica', {
        eventId: event.id,
        documentId: document.id,
        errorCode,
      });
      failed += 1;
    }
  }
  return { success, failed, blocked };
}

export async function verifyLocalDocumentIntegrity(document: LocalGeneratedDocument): Promise<boolean> {
  if (!document.pdfLocalUri) return false;
  try {
    const current = await sha256File(document.pdfLocalUri);
    return current.hash === document.pdfHash;
  } catch {
    return false;
  }
}

export async function verifyDocumentIntegrity(document: LocalGeneratedDocument): Promise<boolean> {
  if (document.pdfLocalUri) return verifyLocalDocumentIntegrity(document);
  if (!document.remotePath) return false;
  try {
    const signed = await getSignedUrl(encodeDocumentEvidencePath(document.remotePath), 120);
    if (!signed) return false;
    const response = await fetch(signed);
    if (!response.ok) return false;
    const hash = await sha256Bytes(new Uint8Array(await response.arrayBuffer()));
    return hash === document.pdfHash;
  } catch {
    return false;
  }
}

const remoteDocumentLoads = new Map<string, Promise<LocalGeneratedDocument[]>>();

/** Import only authorized, already-preserved versions. Never re-create a PDF on behalf of its author. */
export async function loadRemoteInspectionDocuments(inspectionId: string): Promise<LocalGeneratedDocument[]> {
  const session = await supabase.auth.getSession();
  const actorUid = session.data.session?.user.id;
  if (session.error || !actorUid) throw new Error('Sessão autenticada necessária para abrir documentos de outra vistoria.');
  const key = `${actorUid}:${inspectionId}`;
  const existing = remoteDocumentLoads.get(key);
  if (existing) return existing;
  const request = importRemoteInspectionDocuments(inspectionId, actorUid);
  remoteDocumentLoads.set(key, request);
  try {
    return await request;
  } finally {
    remoteDocumentLoads.delete(key);
  }
}

async function importRemoteInspectionDocuments(inspectionId: string, actorUid: string): Promise<LocalGeneratedDocument[]> {
  const ensureSameActor = async () => {
    const current = await supabase.auth.getSession();
    if (current.error || current.data.session?.user.id !== actorUid) throw new Error('A sessão mudou durante o carregamento do documento.');
  };
  const { data, error } = await supabase.from('generated_documents')
    .select('id,vistoria_id,document_type,document_version,template_version,content_snapshot,content_hash,pdf_hash,storage_path,byte_size,created_by,created_at_device,training_mode,status,supersedes_id')
    .eq('vistoria_id', inspectionId).eq('training_mode', false).eq('status', 'available')
    .order('document_version', { ascending: true });
  if (error) throw error;
  await ensureSameActor();
  const loaded: LocalGeneratedDocument[] = [];
  reconcileRemoteDocumentAvailability(inspectionId, (data ?? []).map(row => row.id));
  for (const row of data ?? []) {
    const signed = await getSignedUrl(encodeDocumentEvidencePath(row.storage_path), 3600);
    if (!signed) throw new Error('Não foi possível abrir a versão preservada do documento.');
    const safeUrl = signed.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    const document: LocalGeneratedDocument = {
      id: row.id, vistoriaId: row.vistoria_id, documentType: row.document_type,
      documentVersion: row.document_version, templateVersion: row.template_version,
      contentSnapshot: typeof row.content_snapshot === 'string' ? row.content_snapshot : JSON.stringify(row.content_snapshot),
      contentHash: row.content_hash, pdfHash: row.pdf_hash, pdfLocalUri: null,
      previewHtml: `<!doctype html><html lang="pt-BR"><body style="margin:0"><iframe title="Documento preservado" src="${safeUrl}" style="border:0;width:100%;height:100vh"></iframe></body></html>`,
      remotePath: row.storage_path, byteSize: row.byte_size, createdBy: row.created_by,
      createdAtDevice: row.created_at_device, trainingMode: false, status: 'available', supersedesId: row.supersedes_id ?? null,
    };
    await ensureSameActor();
    if (getGeneratedDocument(row.id)) refreshRemoteDocumentPreview(row.id, document.previewHtml);
    else saveGeneratedDocument(document);
    await SecureStore.setItemAsync(`document_access_${actorUid}_${row.id}`, 'granted');
    loaded.push(document);
  }
  if (loaded.length) {
    const events = await supabase.from('document_acknowledgement_events').select('*').in('document_id', loaded.map(d => d.id)).eq('event_kind', 'outcome');
    if (events.error) throw events.error;
    for (const row of events.data ?? []) {
      await ensureSameActor();
      if (getAcknowledgementEvent(row.id)) continue;
      saveAcknowledgementEvent({
        id: row.id, clientEventId: row.client_event_id, documentId: row.document_id, outcome: row.outcome,
        declarationVersion: row.declaration_version, declarationText: row.declaration_text, declarationHash: row.declaration_hash,
        recipientName: row.recipient_name, recipientRelationship: row.recipient_relationship,
        signatureStrokes: row.signature_strokes ?? null, signatureHash: row.signature_hash ?? null,
        reason: row.reason ?? null, witness: row.witness ?? null, occurredAtDevice: row.occurred_at_device,
        recordedAtServer: row.recorded_at_server, deviceIdHash: row.device_id_hash ?? null, createdBy: row.created_by,
        syncStatus: 'confirmed', protocol: row.protocol, remoteSignaturePath: row.signature_storage_path ?? null,
        errorCode: null, attempts: 0, trainingMode: false, correctionOf: null, correctionReason: null,
      });
    }
  }
  return loaded;
}

/** A cached imported PDF is not globally visible to every account on the phone. */
export async function hasImportedDocumentAccess(actorUid: string, documentId: string): Promise<boolean> {
  if (!actorUid || !documentId) return false;
  return (await SecureStore.getItemAsync(`document_access_${actorUid}_${documentId}`)) === 'granted';
}

export async function fetchRemoteAcknowledgementHistory(
  documentId: string
): Promise<RemoteAcknowledgementHistoryEvent[]> {
  const { data, error } = await supabase
    .from('document_acknowledgement_events')
    .select('id,event_kind,outcome,protocol,correction_reason,recorded_at_server,created_by')
    .eq('document_id', documentId)
    .order('recorded_at_server', { ascending: false });
  if (error) return [];
  return (data ?? []) as RemoteAcknowledgementHistoryEvent[];
}

export async function appendAcknowledgementCorrection(
  originalEventId: string,
  action: 'corrected' | 'invalidated',
  reason: string
): Promise<void> {
  const normalized = reason.trim();
  if (normalized.length < 5) throw new Error('Informe um motivo com pelo menos 5 caracteres');
  const { error } = await supabase.rpc('append_document_acknowledgement_correction', {
    p_original_event_id: originalEventId,
    p_action: action,
    p_reason: normalized,
  });
  if (error) throw error;
}
