export type DocumentPreparationResult = {
  documentId: string | null;
  enabled: boolean;
  errorMessage: string | null;
};

export type DocumentReleaseDecision = 'collect_acknowledgement' | 'share' | 'blocked';

export type DocumentPublishFailure = 'technical_responsibility_required' | 'version_conflict' | 'inspection_deleted' | 'retryable';

/** Documento de outra conta no aparelho: não é erro dele, só espera a pessoa certa entrar. */
export class DocumentOwnerError extends Error {
  constructor() {
    super('Este documento foi preparado por outra conta neste aparelho. Ele será enviado quando essa pessoa entrar.');
    this.name = 'DocumentOwnerError';
  }
}

/** Erro definitivo: o documento já foi tirado da fila de envio. PDF e registro local continuam salvos. */
export class DocumentBlockedError extends Error {
  readonly failure: Exclude<DocumentPublishFailure, 'retryable'>;
  constructor(failure: Exclude<DocumentPublishFailure, 'retryable'>, cause?: unknown) {
    super(documentBlockedMessage(failure), { cause });
    this.name = 'DocumentBlockedError';
    this.failure = failure;
  }
}

/**
 * Erros de rede, 5xx e sessão expirada seguem com nova tentativa. Só a falta de
 * responsável técnico (42501), a versão repetida (23505) e a vistoria excluída são definitivas.
 */
export function classifyDocumentPublishError(error: unknown): DocumentPublishFailure {
  if (error instanceof DocumentBlockedError) return error.failure;
  const candidate = error as { code?: string; message?: string } | null;
  const message = candidate?.message || '';
  if (candidate?.code === '42501' && /technical_responsibility_required/i.test(message)) {
    return 'technical_responsibility_required';
  }
  if (candidate?.code === '23505' && !isFinalOutcomeConflict(error)) return 'version_conflict';
  if (/inspection_deleted/i.test(message)) return 'inspection_deleted';
  return 'retryable';
}

export function documentBlockedMessage(failure: Exclude<DocumentPublishFailure, 'retryable'>): string {
  if (failure === 'technical_responsibility_required') {
    return 'Só quem fez a vistoria pode emitir este documento como final, e o envio partiu de outra conta. O PDF continua salvo no aparelho. Gere novamente: para quem não é o autor, o documento sai como preliminar.';
  }
  if (failure === 'inspection_deleted') {
    return 'A vistoria foi excluída no Console, por isso este documento não será enviado. O PDF continua salvo no aparelho. Se a vistoria for restaurada, gere o documento novamente.';
  }
  return 'Já existe essa versão do documento no servidor, e este não a substitui: a de lá é mais recente, é final ou já tem ciência. O PDF continua salvo no aparelho. Gere o documento novamente para criar outra versão.';
}

export class DocumentPublicationError extends Error {
  constructor(cause: unknown) {
    const failure = classifyDocumentPublishError(cause);
    super(
      cause instanceof DocumentOwnerError ? cause.message : failure === 'retryable'
        ? 'O PDF foi salvo no aparelho. A publicação está pendente. Verifique a conexão e sincronize a vistoria antes de tentar liberar o documento.'
        : documentBlockedMessage(failure),
      { cause },
    );
    this.name = 'DocumentPublicationError';
  }
}

export type AcknowledgementEvidenceState = {
  syncStatus: 'pending' | 'syncing' | 'confirmed' | 'superseded' | 'failed';
  protocol: string | null;
};

export function resolveDocumentRelease(preparation: DocumentPreparationResult): DocumentReleaseDecision {
  if (preparation.documentId) return 'collect_acknowledgement';
  if (!preparation.enabled) return 'share';
  return 'blocked';
}

export function documentReleaseMessage(preparation: DocumentPreparationResult, documentLabel: string) {
  const decision = resolveDocumentRelease(preparation);
  if (decision === 'collect_acknowledgement') {
    return {
      title: `${documentLabel} preparado`,
      message: 'Apresente esta versão e registre o resultado da ciência antes de compartilhar.',
    };
  }
  if (decision === 'share') {
    return {
      title: `${documentLabel} preparado`,
      message: 'A ciência eletrônica está desabilitada para este documento.',
    };
  }
  return {
    title: `${documentLabel} não liberado`,
    message: 'A versão usada na ciência não foi preservada. Tente gerar novamente antes de compartilhar.',
  };
}

export function canReleaseAcknowledgementEvidence(event: AcknowledgementEvidenceState): boolean {
  return event.syncStatus === 'confirmed' && Boolean(event.protocol?.trim());
}

export function isFinalOutcomeConflict(error: unknown): boolean {
  const candidate = error as { code?: string; message?: string } | null;
  if (candidate?.code !== '23505') return false;
  return /document_already_acknowledged|document_already_finalized|document_acknowledgement_events_one_outcome_idx/i
    .test(candidate.message || '');
}

export async function syncPreparedDocumentBatch<T>(
  documents: readonly T[],
  publish: (document: T) => Promise<void>,
): Promise<{ success: number; failed: number; blocked: number }> {
  let success = 0;
  let failed = 0;
  let blocked = 0;
  for (const document of documents) {
    try {
      await publish(document);
      success += 1;
    } catch (error) {
      // Definitivo: não é falha de envio, e não volta para a fila.
      if (error instanceof DocumentBlockedError) blocked += 1;
      else failed += 1;
    }
  }
  return { success, failed, blocked };
}
