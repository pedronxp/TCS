import { documentoAnteriorATroca, lerTecnicoLocal } from './InspectionTechnicianService';
import { Alert } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import {
  AcknowledgedVersionError,
  prepareGeneratedDocument,
} from './DocumentAcknowledgementService';
import { encodeDocumentEvidencePath, getSignedUrl } from './StorageService';
import { listAcknowledgementHistory, purgeLocalDocumentsForInspection } from '../utils/documentAcknowledgementDatabase';
import { PRELIMINARY_QUEUE_SUFFIX } from './OfficialCopyService';
import { checkRateLimit } from '../utils/rateLimitUtils';
import { logger } from '../utils/logger';
import type { GeneratedDocumentType, LocalGeneratedDocument } from '../types/documentAcknowledgement';

/**
 * Regras comuns às telas que emitem documentos (resultado, laudo e relatório):
 * uma emissão por vez, impressão e compartilhamento usam a versão preservada, e
 * uma versão com ciência só é substituída com confirmação.
 */

export const REPORT_DOCUMENT_TYPES: GeneratedDocumentType[] = ['report', 'technical_report'];

const busyInspections = new Set<string>();

/** Devolve false, sem executar, quando já há uma ação de documento nesta vistoria. */
export async function withDocumentLock(vistoriaId: string, action: () => Promise<void>): Promise<boolean> {
  if (busyInspections.has(vistoriaId)) return false;
  busyInspections.add(vistoriaId);
  try {
    await action();
    return true;
  } finally {
    busyInspections.delete(vistoriaId);
  }
}

/** Versão ativa mais recente; a que já tem ciência registrada vem primeiro. */
export function findPreservedDocument(
  vistoriaId: string,
  types: GeneratedDocumentType[] = REPORT_DOCUMENT_TYPES,
): LocalGeneratedDocument | null {
  const tecnico = lerTecnicoLocal(vistoriaId);
  const active = listAcknowledgementHistory(vistoriaId).filter(
    item => item.document.status !== 'superseded' && types.includes(item.document.documentType)
      && !documentoAnteriorATroca(tecnico, item.document.contentSnapshot),
  );
  return (active.find(item => item.event) ?? active[0])?.document ?? null;
}

/** PDF exato da versão preservada; baixa do servidor quando a cópia local já foi liberada. */
export async function preservedPdfUri(document: LocalGeneratedDocument): Promise<string | null> {
  try {
    if (document.pdfLocalUri && (await FileSystem.getInfoAsync(document.pdfLocalUri)).exists) {
      return document.pdfLocalUri;
    }
    if (!document.remotePath || !FileSystem.cacheDirectory) return null;
    const signed = await getSignedUrl(encodeDocumentEvidencePath(document.remotePath), 120);
    if (!signed) return null;
    const result = await FileSystem.downloadAsync(signed, `${FileSystem.cacheDirectory}documento-${document.id}.pdf`);
    return result.status === 200 ? result.uri : null;
  } catch (error) {
    logger.warn('vistoria', 'Versão preservada indisponível', {
      documentId: document.id,
      erro: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

const pendingLaudoUri = (vistoriaId: string, preliminary = false) => `${FileSystem.documentDirectory}laudos-pendentes/${vistoriaId}${preliminary ? PRELIMINARY_QUEUE_SUFFIX : '.pdf'}`;

/**
 * A fila de upload precisa de um arquivo que o sistema não apague: o PDF sai no
 * cache. Se a cópia falhar, devolve o original para não perder o envio.
 */
export async function persistPendingLaudo(vistoriaId: string, uri: string, preliminary = false): Promise<string> {
  if (!FileSystem.documentDirectory) return uri;
  const destination = pendingLaudoUri(vistoriaId, preliminary);
  if (destination === uri) return uri;
  try {
    await FileSystem.makeDirectoryAsync(`${FileSystem.documentDirectory}laudos-pendentes/`, { intermediates: true });
    await FileSystem.deleteAsync(destination, { idempotent: true });
    await FileSystem.copyAsync({ from: uri, to: destination });
    return destination;
  } catch (error) {
    logger.warn('vistoria', 'Laudo pendente mantido no cache', {
      vistoriaId,
      erro: error instanceof Error ? error.message : String(error),
    });
    return uri;
  }
}

/**
 * Para vistoria descartada antes de chegar ao servidor: remove documentos,
 * assinaturas e PDFs, que de outra forma ficariam órfãos no aparelho.
 */
export async function discardLocalDocuments(vistoriaId: string): Promise<void> {
  const files = purgeLocalDocumentsForInspection(vistoriaId);
  if (FileSystem.documentDirectory) files.push(pendingLaudoUri(vistoriaId), pendingLaudoUri(vistoriaId, true));
  await Promise.all(files.map(uri => FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => null)));
}

function confirmReplaceAcknowledged(): Promise<boolean> {
  return new Promise(resolve => {
    Alert.alert(
      'Esta versão já tem ciência',
      'A ciência coletada vale somente para a versão atual. Gerar outra versão exige coletar a ciência de novo.',
      [
        { text: 'Manter a versão atual', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Gerar nova versão', style: 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: false },
    );
  });
}

/** Preserva a versão do documento. Devolve null se o agente preferiu manter a versão com ciência. */
export async function issueDocument(
  input: Parameters<typeof prepareGeneratedDocument>[0],
): Promise<LocalGeneratedDocument | null> {
  try {
    return await prepareGeneratedDocument(input);
  } catch (error) {
    if (!(error instanceof AcknowledgedVersionError)) throw error;
    if (!(await confirmReplaceAcknowledged())) return null;
    return prepareGeneratedDocument({ ...input, replaceAcknowledged: true });
  }
}

/** Limite de PDFs por hora, igual em todas as telas. Avisa quando nega. */
export async function allowPdfGeneration(online: boolean): Promise<boolean> {
  const { allowed, message, reason } = await checkRateLimit('gerar_pdf', { offline: !online });
  if (!allowed) {
    Alert.alert(
      reason === 'unavailable' ? 'Verificação indisponível' : 'Limite atingido',
      message || 'Muitas gerações de PDF. Aguarde alguns minutos.',
    );
  }
  return allowed;
}
