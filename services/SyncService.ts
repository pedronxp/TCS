import { DELETED_INSPECTION_NOTICE, isDeletedInspection } from './DeletedInspections';
import { refreshOwnDocumentIdentity } from './DocumentIdentityService';
import { enviarTecnicosPendentes } from './InspectionTechnicianService';
import { File } from 'expo-file-system';
import { AppState, AppStateStatus } from 'react-native';
import * as TaskManager from 'expo-task-manager';
import * as BackgroundFetch from 'expo-background-fetch';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { supabase } from '../utils/supabase';
import {
  getVistoriasNaoSincronizadas,
  markSincronizado,
  storeOfficialProtocol,
  markErroSync,
  incrementTentativasSync,
  resetTentativasSync,
  VistoriaLocal,
  getDb,
  getVistoriaById,
  getAgendamentosNaoSincronizados,
  markAgendamentoSincronizado,
  deleteAgendamento,
} from '../utils/database';
import { logger } from '../utils/logger';
import { uploadImageFromLocalUri, uploadLaudoPdf } from './StorageService';
import { officialCopyIsFinal, PRELIMINARY_QUEUE_SUFFIX } from './OfficialCopyService';
import { finishInspectionMedia, prepareInspectionMedia } from './InspectionMediaService';
import { syncPendingRemotePhotoDrafts } from './RemoteInspectionPhotoDraftService';
import { isLocalInspectionMedia, stripLocalMediaReferences, type InspectionMediaManifest } from '../utils/inspectionMedia';
import { checkRealInternet } from '../context/ConnectivityContext';
import { isRecoverableSubscriptionPeriodError, isSubscriptionLimitError, subscriptionLimitSyncMessage } from '../utils/subscriptionSync';
import { reportClientTechnicalEventSafely } from '../utils/technicalEvents';
import {
  syncPendingDocumentAcknowledgements,
  syncPreparedGeneratedDocuments,
} from './DocumentAcknowledgementService';
import { descreverEndereco, referenciaDoLocal } from '../utils/localVistoria';

// ─── Configuração ──────────────────────────────────────────────────────────

const MAX_TENTATIVAS_SYNC = 5;
const VACUUM_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 horas
const VACUUM_LAST_KEY = '@vacuum_last_run';

const BACKGROUND_TASK_ID = 'DEFESA_CIVIL_SYNC';
const APP_STATE_DEBOUNCE_MS = 3000;

function isRecoverableCalculoRiscoSchemaError(vistoria: VistoriaLocal): boolean {
  const error = vistoria.erro_sync ?? '';
  return (vistoria.tentativas_sync ?? 0) >= MAX_TENTATIVAS_SYNC
    && /calculoRisco/i.test(error)
    && /(schema cache|could not find)/i.test(error);
}

// Auto-retry config
const MAX_AUTO_RETRIES = 3;
const RETRY_DELAYS_MS = [30_000, 60_000, 120_000]; // 30s, 1min, 2min

// ─── Wrappers de notificação ───────────────────────────────────────────────

async function notificarSucesso(count: number): Promise<void> {
  if (Constants.appOwnership === 'expo') return;
  try {
    const { notificarSincronizacao } = await import('./NotificationService');
    await notificarSincronizacao(count);
  } catch { /* não crítico */ }
}

async function notificarFalha(falhas: number, proxRetrySegundos: number): Promise<void> {
  if (Constants.appOwnership === 'expo') return;
  try {
    const { notificarSyncFalha } = await import('./NotificationService');
    await notificarSyncFalha(falhas, proxRetrySegundos);
  } catch { /* não crítico */ }
}

async function notificarRetrying(tentativa: number): Promise<void> {
  if (Constants.appOwnership === 'expo') return;
  try {
    const { notificarSyncRetrying } = await import('./NotificationService');
    await notificarSyncRetrying(tentativa);
  } catch { /* não crítico */ }
}

async function notificarDesistiu(falhas: number): Promise<void> {
  if (Constants.appOwnership === 'expo') return;
  try {
    const { notificarSyncDesistiu } = await import('./NotificationService');
    await notificarSyncDesistiu(falhas);
  } catch { /* não crítico */ }
}

// ─── Guard de concorrência ─────────────────────────────────────────────────

let _syncInProgress = false;
let _retryTimer: ReturnType<typeof setTimeout> | null = null;
let _currentRetryAttempt = 0;

const _inspectionLocks = new Map<string, Promise<unknown>>();

/** Quanto a fila espera por uma vistoria antes de seguir para a próxima. */
export const LIMITE_ENVIO_VISTORIA_MS = 180_000;

/** `false` quando o prazo acaba antes. A tarefa continua e mantém a trava dela. */
async function terminouNoPrazo(tarefa: Promise<unknown>, ms: number): Promise<boolean> {
  let relogio: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      tarefa.then(() => true),
      new Promise<boolean>(resolve => { relogio = setTimeout(() => resolve(false), ms); }),
    ]);
  } finally {
    if (relogio) clearTimeout(relogio);
  }
}

/**
 * Serializa o envio de uma mesma vistoria. Quem sincroniza fora de
 * `syncPendentes` (o envio imediato ao concluir a vistoria) deve usar esta
 * trava para não correr em paralelo com a fila.
 */
export async function withInspectionSyncLock<T>(inspectionId: string, task: () => Promise<T>): Promise<T> {
  const previous = _inspectionLocks.get(inspectionId) ?? Promise.resolve();
  const current = previous.catch(() => undefined).then(task);
  _inspectionLocks.set(inspectionId, current);
  try {
    return await current;
  } finally {
    if (_inspectionLocks.get(inspectionId) === current) _inspectionLocks.delete(inspectionId);
  }
}

// ─── Controle de VACUUM ────────────────────────────────────────────────────

async function shouldRunVacuum(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(VACUUM_LAST_KEY);
    if (!raw) return true;
    const last = parseInt(raw, 10);
    return Date.now() - last >= VACUUM_INTERVAL_MS;
  } catch {
    return false;
  }
}

async function markVacuumRun(): Promise<void> {
  try {
    await AsyncStorage.setItem(VACUUM_LAST_KEY, String(Date.now()));
  } catch { /* não crítico */ }
}

// ─── Sincronização principal ───────────────────────────────────────────────

/**
 * Envia todas as vistorias pendentes para o Supabase.
 * Chamado manualmente, ao reconectar, ou via background task.
 * Protegido contra execuções simultâneas.
 *
 * @param isRetry se true, este é um auto-retry (não agenda outro retry em cascata)
 */
export async function syncPendentes(isRetry = false): Promise<{ sucesso: number; falha: number }> {
  if (_syncInProgress) return { sucesso: 0, falha: 0 };
  _syncInProgress = true;

  let sucesso = 0;
  let falha = 0;
  let bloqueiosLimite = 0;
  let falhasEsgotadas = 0;

  try {
    // A trava precisa abranger também esta espera. Caso contrário duas chamadas
    // podem atravessar o await simultaneamente e consumir a mesma fila.
    const online = await checkRealInternet();
    if (!online) {
      logger.info('sync', 'Sem internet real — sync adiado, fila preservada');
      return { sucesso: 0, falha: 0 };
    }

    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    const actorUid = sessionData.session?.user.id;
    if (sessionError || !actorUid) {
      logger.info('sync', 'Sem sessão autenticada — filas locais preservadas');
      return { sucesso: 0, falha: 0 };
    }
    // Cópia do cabeçalho da organização, para o PDF de vistoria ainda não enviada.
    void refreshOwnDocumentIdentity();
    const pendentes = getVistoriasNaoSincronizadas().filter(vistoria => vistoria.agente_uid === actorUid).map(vistoria => {
      // The calculoRisco migration was previously missing in the remote schema.
      // Release records exhausted by that specific historical schema error.
      const recoversLegacyRiskSchema = isRecoverableCalculoRiscoSchemaError(vistoria);
      const recoversLegacySubscriptionPeriod = isRecoverableSubscriptionPeriodError({
        message: vistoria.erro_sync || undefined,
      });
      if (!recoversLegacyRiskSchema && !recoversLegacySubscriptionPeriod) return vistoria;
      resetTentativasSync(vistoria.id);
      logger.info('sync', recoversLegacySubscriptionPeriod
        ? 'Vistoria recuperada apos reparo do periodo de assinatura'
        : 'Vistoria recuperada apos atualizacao do schema calculoRisco', {
        id: vistoria.id,
      });
      return { ...vistoria, tentativas_sync: 0, erro_sync: null };
    });

    if (pendentes.length > 0) {
      logger.info('sync', `Iniciando sync: ${pendentes.length} pendente(s)${isRetry ? ` (retry #${_currentRetryAttempt})` : ''}`);
    }

    // Separar elegíveis (dentro do limite de tentativas) de esgotados
    const elegiveis = pendentes.filter(v => (v.tentativas_sync ?? 0) < MAX_TENTATIVAS_SYNC);
    const esgotados = pendentes.filter(v => (v.tentativas_sync ?? 0) >= MAX_TENTATIVAS_SYNC);
    // Exhausted records are still unsent. A manual sync must not report zero
    // failures and let the UI claim that these inspections reached the server.
    falhasEsgotadas = esgotados.length;
    falha += falhasEsgotadas;

    esgotados.forEach(v => {
      logger.warn('sync', `Vistoria ignorada — limite de tentativas atingido`, {
        id: v.id, tentativas: v.tentativas_sync, ultimo_erro: v.erro_sync,
      });
    });

    // Uma vistoria por vez, sob a trava dela: registro, mídia e confirmação.
    for (const vistoria of elegiveis) {
      // Depois do prazo, o resultado tardio não entra mais na contagem desta rodada.
      let abandonada = false;
      let iniciada = false;
      const envio = withInspectionSyncLock(vistoria.id, async () => {
        if (abandonada) return;
        iniciada = true;
        // Relê depois da trava: o envio imediato pode ter concluído ou já
        // subido parte das fotos enquanto a fila aguardava.
        const atual = getVistoriaById(vistoria.id);
        if (atual?.sincronizado === 1) return;

        let v: VistoriaLocal = atual ?? vistoria;
        try {
          const media = await prepareInspectionMedia(v);
          if (hasMidiaLocalPendente(v)) await registrarVistoriaAntesDaMidia(v, media);
          v = await processarImagensVistoria(v);
          (v as VistoriaLocal & { media_manifest: InspectionMediaManifest }).media_manifest = await finishInspectionMedia(v, media);
        } catch (err: any) {
          const tentativaAtual = (v.tentativas_sync ?? 0) + 1;
          incrementTentativasSync(v.id);
          markErroSync(v.id, /inspection_deleted/.test(err?.message ?? '') || await isDeletedInspection(v.id)
            ? DELETED_INSPECTION_NOTICE
            : `Erro Upload Imagem: ${err.message ?? 'Desconhecido'}`);
          if (!abandonada) falha++;
          logger.error('sync', `Falha Mídia individual (tentativa ${tentativaAtual}/${MAX_TENTATIVAS_SYNC})`, {
            id: v.id, erro: err.message,
          });
          return;
        }

        try {
          const { data, error } = await supabase.rpc('sync_finalized_inspection', { p_inspection: buildSupabasePayload(v) });
          if (error) throw error;
          if (typeof data?.protocol === 'string') storeOfficialProtocol(v.id, data.protocol);
          // Marcar como concluido apenas quando os dados e a midia remota estiverem completos.
          if (hasMidiaLocalPendente(v)) {
            incrementTentativasSync(v.id);
            markErroSync(v.id, 'Dados enviados; mídia local pendente de upload.');
            if (!abandonada) falha++;
            logger.warn('sync', 'Dados sincronizados, mas a vistoria permanece pendente por midia local', { id: v.id });
          } else {
            markSincronizado(v.id);
            if (!abandonada) sucesso++;
          }
        } catch (e: any) {
          const bloqueadoPorLimite = isSubscriptionLimitError(e);
          const tentativaAtual = (v.tentativas_sync ?? 0) + (bloqueadoPorLimite ? 0 : 1);
          if (bloqueadoPorLimite) { if (!abandonada) bloqueiosLimite++; }
          else incrementTentativasSync(v.id);
          markErroSync(v.id, /inspection_deleted/.test(e?.message ?? '')
            ? DELETED_INSPECTION_NOTICE
            : subscriptionLimitSyncMessage(e));
          if (!abandonada) falha++;
          logger.error('sync', bloqueadoPorLimite ? 'Sincronização aguardando liberação de limite' : `Falha individual (tentativa ${tentativaAtual}/${MAX_TENTATIVAS_SYNC})`, {
            id: v.id, endereco: v.endereco_rua, erro: e.message,
          });
        }
      });

      if (!await terminouNoPrazo(envio, LIMITE_ENVIO_VISTORIA_MS)) {
        abandonada = true;
        falha++;
        envio.catch(e => logger.warn('sync', 'Envio demorado terminou com erro', { id: vistoria.id, erro: e?.message }));
        logger.warn('sync', iniciada ? 'Envio da vistoria demorou demais; a fila segue' : 'Vistoria presa em outro envio; fica para a próxima rodada', { id: vistoria.id });
      }
    }

    // Depois das vistorias: a conclusão de um agendamento aponta para a vistoria.
    try {
      await syncAgendamentos(actorUid);
    } catch (e: any) {
      logger.warn('sync', `Falha no sync de agendamentos: ${e?.message}`);
    }

    // Evidence added by an authorized operator to another author's inspection
    // has no local vistoria row. Retry that queue even when pendentes is empty.
    try {
      const remotePhotos = await syncPendingRemotePhotoDrafts(actorUid);
      sucesso += remotePhotos.success;
      falha += remotePhotos.failed;
    } catch (error) {
      logger.warn('sync', 'Não foi possível verificar fotos pendentes de vistorias remotas', { erro: error instanceof Error ? error.message : String(error) });
    }

    try {
      await enviarTecnicosPendentes();
    } catch (error) {
      logger.warn('sync', 'Não foi possível enviar trocas de técnico', { erro: error instanceof Error ? error.message : String(error) });
    }

    // Publica toda versão imutável preparada após garantir que sua vistoria já
    // existe no servidor. Assim o Portal pode iniciar a ciência mesmo quando o
    // agente escolheu concluir depois.
    const documentSync = await syncPreparedGeneratedDocuments();
    sucesso += documentSync.success;
    falha += documentSync.failed;

    // Uma ciência referencia uma versão já publicada. Portanto, ela é
    // processada depois das filas de vistorias e documentos.
    const acknowledgementSync = await syncPendingDocumentAcknowledgements();
    sucesso += acknowledgementSync.success;
    falha += acknowledgementSync.failed;

    // ── Notificações & Auto-retry ──────────────────────────────────────────

    if (sucesso > 0) {
      // VACUUM limitado a 1x/dia
      const vacuum = await shouldRunVacuum();
      if (vacuum) {
        try {
          getDb().runSync('VACUUM');
          await markVacuumRun();
          logger.info('sync', 'VACUUM executado');
        } catch { /* não crítico */ }
      }

      // Reset retry counter on success
      _currentRetryAttempt = 0;
      notificarSucesso(sucesso).catch(() => null);
      logger.info('sync', `Sync concluído — sucesso: ${sucesso}, falha: ${falha}`);
    }

    if (falha > 0) {
      const falhasComRetry = falha - bloqueiosLimite - falhasEsgotadas;
      reportClientTechnicalEventSafely({
        category: 'sync',
        severity: falhasComRetry > 0 || falhasEsgotadas > 0 ? 'error' : 'warning',
        summary: falhasEsgotadas > 0 ? 'Há vistorias com tentativas de sincronização esgotadas' : falhasComRetry > 0 ? 'Sincronização concluída com falhas' : 'Sincronização aguardando liberação de limite',
        metadata: {
          operation: 'inspection_sync',
          failed_count: falha,
          success_count: sucesso,
          attempt: _currentRetryAttempt,
          subscription_limited: bloqueiosLimite > 0 && falhasComRetry === 0 && falhasEsgotadas === 0,
          exhausted_count: falhasEsgotadas,
        },
      });
      if (falhasComRetry === 0) {
        logger.info('sync', falhasEsgotadas > 0
          ? 'Vistorias preservadas localmente; use a sincronização manual para renovar as tentativas esgotadas.'
          : 'Vistorias preservadas localmente aguardando liberação de limite; auto-retry suspenso.');
        return { sucesso, falha };
      }
      logger.warn('sync', `Sync com falhas — sucesso: ${sucesso}, falha: ${falha}`);

      if (!isRetry) {
        // Primeira falha: iniciar cadeia de auto-retry
        _currentRetryAttempt = 0;
        scheduleAutoRetry(falhasComRetry);
      } else if (_currentRetryAttempt < MAX_AUTO_RETRIES) {
        // Retry ainda tem tentativas restantes
        scheduleAutoRetry(falhasComRetry);
      } else {
        // Esgotou auto-retries: notificar que desistiu
        reportClientTechnicalEventSafely({
          category: 'sync', severity: 'critical', summary: 'Tentativas automáticas de sincronização esgotadas',
          metadata: { operation: 'inspection_sync', failed_count: falha, attempt: MAX_AUTO_RETRIES, retry_exhausted: true },
        });
        _currentRetryAttempt = 0;
        notificarDesistiu(falha).catch(() => null);
        logger.error('sync', `Auto-retry esgotado após ${MAX_AUTO_RETRIES} tentativas. ${falha} vistorias não sincronizadas.`);
      }
    }
  } finally {
    _syncInProgress = false;
  }

  return { sucesso, falha };
}

/**
 * Agenda um auto-retry com backoff exponencial.
 * Padrão: 30s → 60s → 120s
 */
function scheduleAutoRetry(falhasAtual: number): void {
  // Limpar timer anterior se existir
  if (_retryTimer) {
    clearTimeout(_retryTimer);
    _retryTimer = null;
  }

  const delayMs = RETRY_DELAYS_MS[_currentRetryAttempt] ?? RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1];
  const delaySec = Math.round(delayMs / 1000);
  _currentRetryAttempt++;

  logger.info('sync', `Auto-retry #${_currentRetryAttempt} agendado em ${delaySec}s`, { falhas: falhasAtual });

  // Notificar falha + próximo retry
  notificarFalha(falhasAtual, delaySec).catch(() => null);

  _retryTimer = setTimeout(async () => {
    _retryTimer = null;
    notificarRetrying(_currentRetryAttempt).catch(() => null);
    await syncPendentes(true);
  }, delayMs);
}

/** Cancela qualquer auto-retry pendente */
export function cancelAutoRetry(): void {
  if (_retryTimer) {
    clearTimeout(_retryTimer);
    _retryTimer = null;
    _currentRetryAttempt = 0;
  }
}

/**
 * Reseta tentativas de vistorias esgotadas e sincroniza tudo.
 * Usado pelo botão de sync manual do usuário.
 */
export async function forceSyncAll(): Promise<{ sucesso: number; falha: number }> {
  const { data, error } = await supabase.auth.getSession();
  const actorUid = data.session?.user.id;
  if (error || !actorUid || _syncInProgress) return { sucesso: 0, falha: 0 };
  try {
    getDb().runSync(
      `UPDATE vistorias_offline
       SET tentativas_sync = 0, erro_sync = NULL
       WHERE sincronizado = 0
         AND COALESCE(modo_treinamento, 0) = 0
         AND agente_uid NOT LIKE 'training:%'
         AND agente_uid = ?`,
      [actorUid]
    );
    getDb().runSync(
      `UPDATE document_ack_events_local
          SET sync_status = 'pending', attempts = 0, error_code = NULL
        WHERE sync_status = 'failed' AND training_mode = 0 AND created_by = ?`,
      [actorUid]
    );
  } catch { /* não crítico */ }
  return syncPendentes();
}

/**
 * Mapeia campos snake_case do SQLite para o schema camelCase do Supabase.
 *
 * Payload verificado contra schema Supabase em 2026-04-03: todas as chaves
 * correspondem às colunas da tabela vistorias (camelCase confirmado via
 * buscas em .eq('agenteUid'), .eq('nivelRisco'), .eq('dataVistoria'), etc.).
 *
 * Status contract: o campo 'status' no Supabase representa o status de negócio
 * da vistoria. Vistorias chegam aqui com status 'concluida' (definido pelo wizard).
 * O SyncService NÃO sobrescreve o status de negócio — apenas garante que a
 * vistoria esteja no Supabase. O campo sincronizado no SQLite controla o estado
 * de sync local.
 */
function buildSupabasePayload(v: VistoriaLocal): Record<string, any> {
  const fotosUrls = (() => {
    try {
      const parsed = v.fotos_urls ? JSON.parse(v.fotos_urls) : [];
      return Array.isArray(parsed)
        ? parsed.filter((url): url is string => typeof url === 'string' && !isLocalInspectionMedia(url))
        : [];
    }
    catch { return []; }
  })();
  const calculoRisco = (() => {
    try { return v.calculo_json ? JSON.parse(v.calculo_json) : null; }
    catch { return null; }
  })();

  // Nunca enviar file:// ao Supabase — se foto ainda for local, omitir
  const fotoUrlSafe = v.foto_url && !isLocalInspectionMedia(v.foto_url) ? v.foto_url : null;
  let respostasSafe = v.respostas_json;
  try { respostasSafe = JSON.stringify(stripLocalMediaReferences(JSON.parse(v.respostas_json))); } catch { /* preserve legacy text */ }

  return {
    id: v.id,
    agenteUid: v.agente_uid,
    agenteNome: v.agente_nome,
    municipio: v.municipio,
    enderecoRua: v.endereco_rua,
    enderecoNumero: v.endereco_numero,
    enderecoBairro: v.endereco_bairro,
    enderecoCep: v.endereco_cep,
    responsavelNome: v.responsavel_nome,
    latitude: v.latitude,
    longitude: v.longitude,
    dataVistoria: v.data_vistoria,
    formularioId: v.formulario_id,
    formularioVersao: v.formulario_versao,
    respostasJson: respostasSafe,
    media_manifest: (v as VistoriaLocal & { media_manifest?: InspectionMediaManifest }).media_manifest,
    calculoRisco,
    nivelRisco: v.nivel_risco,
    pontuacaoTotal: v.pontuacao_total,
    fotoUrl: fotoUrlSafe,
    fotosUrls: fotosUrls,
    laudo_url: v.laudo_url,
    laudo_gerado_em: v.laudo_gerado_em,
    endereco: descreverEndereco(v.endereco_rua, v.endereco_numero, v.endereco_bairro, referenciaDoLocal(v.respostas_json)),
    status: 'concluida',
  };
}

function isLocalFileUri(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('file://');
}

function localFileExists(uri: string): boolean {
  try { return new File(uri).exists !== false; } catch { return true; }
}

function hasMidiaLocalPendente(v: VistoriaLocal): boolean {
  if (isLocalFileUri(v.foto_url)) return true;
  if (isLocalFileUri(v.laudo_local_uri)) return true;
  if (!v.fotos_urls) return false;
  try {
    const parsed = JSON.parse(v.fotos_urls);
    return Array.isArray(parsed) && parsed.some(isLocalFileUri);
  } catch {
    return false;
  }
}

/**
 * O servidor só autoriza o upload de arquivos de uma vistoria que já existe.
 * Registra os dados primeiro; a mídia segue depois e é confirmada no segundo
 * envio. Uma falha aqui não interrompe o fluxo: o envio principal a reporta.
 */
async function registrarVistoriaAntesDaMidia(v: VistoriaLocal, media: InspectionMediaManifest): Promise<void> {
  const { data, error } = await supabase.rpc('sync_finalized_inspection', {
    p_inspection: buildSupabasePayload({ ...v, media_manifest: media } as VistoriaLocal),
  });
  if (error) {
    logger.warn('sync', 'Não foi possível registrar a vistoria antes do upload', { id: v.id, erro: error.message });
    return;
  }
  if (typeof data?.protocol === 'string') storeOfficialProtocol(v.id, data.protocol);
}

/**
 * Sincroniza agendamentos pendentes (criados/editados/excluídos offline).
 * - tombstone (status='deletado'): delete no Supabase + remove local
 * - concluído/cancelado: transição; só cria antes se o registro ainda não existe
 * - pendente: criação, apenas pelo próprio autor (o aparelho pode ser compartilhado)
 * A autorização é sempre do servidor.
 */
async function syncAgendamentos(actorUid: string): Promise<void> {
  const pendentes = getAgendamentosNaoSincronizados();
  if (pendentes.length === 0) return;

  logger.info('sync', `Sincronizando ${pendentes.length} agendamento(s) pendente(s)`);

  for (const ag of pendentes) {
    const proprio = !ag.criado_por_uid || ag.criado_por_uid === actorUid;
    const criar = () => supabase.rpc('upsert_operational_appointment', {
      p_payload: {
        id: ag.id,
        titulo: ag.titulo,
        endereco: ag.endereco ?? null,
        municipio: ag.municipio,
        data_agendada: ag.data_agendada,
        agente_uid: ag.agente_uid ?? null,
        lat: ag.lat ?? null,
        lng: ag.lng ?? null,
        observacoes: ag.observacoes ?? null,
      },
    });
    try {
      if (ag.status === 'deletado') {
        // Tombstone: excluir do Supabase e remover registro local
        const { error } = await supabase.rpc('delete_operational_appointment', { p_id: ag.id });
        if (error) throw error;
        deleteAgendamento(ag.id);
        logger.info('sync', `Agendamento deletado remotamente`, { id: ag.id });
        continue;
      }
      if (ag.status === 'concluido' || ag.status === 'cancelado') {
        const transicionar = () => supabase.rpc('transition_operational_appointment', {
          p_id: ag.id,
          p_status: ag.status,
          p_inspection_id: ag.vistoria_id ?? null,
        });
        let { error } = await transicionar();
        if (error && proprio && /appointment_not_found/.test(error.message)) {
          // Criado offline: ainda não existe no servidor.
          const { error: createError } = await criar();
          if (createError) throw createError;
          ({ error } = await transicionar());
        }
        if (error) throw error;
      } else {
        if (!proprio) continue;
        const { error } = await criar();
        // appointment_conflict: o registro já existe e é de outra pessoa; vale o do servidor.
        if (error && !/appointment_conflict/.test(error.message)) throw error;
      }
      markAgendamentoSincronizado(ag.id);
      logger.info('sync', `Agendamento sincronizado`, { id: ag.id, status: ag.status });
    } catch (e: any) {
      logger.warn('sync', `Falha ao sincronizar agendamento`, { id: ag.id, erro: e?.message });
    }
  }
}

// ─── Background task (funciona no APK buildado, não no Expo Go) ───────────

TaskManager.defineTask(BACKGROUND_TASK_ID, async () => {
  try {
    const { sucesso } = await syncPendentes();
    return sucesso > 0
      ? BackgroundFetch.BackgroundFetchResult.NewData
      : BackgroundFetch.BackgroundFetchResult.NoData;
  } catch {
    return BackgroundFetch.BackgroundFetchResult.Failed;
  }
});

export async function registerBackgroundSync(): Promise<void> {
  try {
    await BackgroundFetch.registerTaskAsync(BACKGROUND_TASK_ID, {
      minimumInterval: 15 * 60, // 15 minutos (mínimo Android)
      stopOnTerminate: false,
      startOnBoot: true,
    });
  } catch {
    // Expo Go não suporta background tasks — ignorar silenciosamente
  }
}

// ─── Fallback via AppState (funciona no Expo Go) ──────────────────────────

let appStateListener: { remove: () => void } | null = null;
let appStateDebounceTimer: ReturnType<typeof setTimeout> | null = null;

export function startAppStateSyncListener(): void {
  if (appStateListener) return;

  appStateListener = AppState.addEventListener(
    'change',
    (nextState: AppStateStatus) => {
      if (nextState !== 'active') return;

      // Debounce: evita múltiplos syncs em transições rápidas
      if (appStateDebounceTimer) clearTimeout(appStateDebounceTimer);
      appStateDebounceTimer = setTimeout(() => {
        syncPendentes().catch(() => null);
      }, APP_STATE_DEBOUNCE_MS);
    }
  );
}

export function stopAppStateSyncListener(): void {
  if (appStateDebounceTimer) {
    clearTimeout(appStateDebounceTimer);
    appStateDebounceTimer = null;
  }
  appStateListener?.remove();
  appStateListener = null;
}

// --- Funções Auxiliares para Upload de Mídias Offline ---

/**
 * Escaneia fotos e PDF pendentes. URLs locais são enviadas ao Storage antes do
 * upsert e os resultados são persistidos no SQLite para evitar reenvios.
 */
async function processarImagensVistoria(v: VistoriaLocal): Promise<VistoriaLocal> {
  const db = getDb();
  let sofreuAlteracao = false;

  // Processa foto principal (thumb)
  if (v.foto_url && v.foto_url.startsWith('file://')) {
    try {
      v.foto_url = await uploadImageFromLocalUri(v.foto_url, v.id);
      sofreuAlteracao = true;
    } catch (e: any) {
      logger.warn('sync', 'Falha ao subir foto principal; sync seguira sem fotoUrl remota', {
        id: v.id,
        erro: e?.message ?? String(e),
      });
    }
  }

  // Processa fotos de evidência
  if (v.fotos_urls) {
    try {
      let arrayFotos: string[] = JSON.parse(v.fotos_urls);
      const novasFotos: string[] = [];
      let mudeiFotos = false;

      for (let i = 0; i < arrayFotos.length; i++) {
        const fotoLocal = arrayFotos[i];
        if (fotoLocal.startsWith('file://')) {
          try {
            const publicUrl = await uploadImageFromLocalUri(fotoLocal, v.id);
            novasFotos.push(publicUrl);
            mudeiFotos = true;
          } catch (e: any) {
            novasFotos.push(fotoLocal);
            logger.warn('sync', 'Falha ao subir evidencia; sync seguira sem esta foto remota', {
              id: v.id,
              indice: i,
              erro: e?.message ?? String(e),
            });
          }
        } else {
          novasFotos.push(fotoLocal);
        }
      }

      if (mudeiFotos) {
        v.fotos_urls = JSON.stringify(novasFotos);
        sofreuAlteracao = true;
      }
    } catch {
      // JSON parse error, ignoramos e mantemos o arquivo original.
    }
  }

  // Processa PDF de laudo criado enquanto o dispositivo estava offline.
  if (isLocalFileUri(v.laudo_local_uri) && !localFileExists(v.laudo_local_uri)) {
    // O PDF sumiu do aparelho: sai da fila em vez de tentar para sempre.
    logger.warn('sync', 'PDF do laudo não existe mais no aparelho; gere o laudo novamente', { id: v.id });
    v.laudo_local_uri = null;
    sofreuAlteracao = true;
  }
  if (isLocalFileUri(v.laudo_local_uri)) {
    try {
      const enviado = v.laudo_local_uri;
      // A final pode ter sido emitida enquanto esta preliminar esperava sem internet.
      if (enviado.endsWith(PRELIMINARY_QUEUE_SUFFIX) && await officialCopyIsFinal(v.id)) {
        logger.info('sync', 'Preliminar não substitui o laudo final; fica só no histórico de versões', { id: v.id });
      } else {
        const laudoUrl = await uploadLaudoPdf(v.laudo_local_uri, v.id, v.municipio || 'geral');
        if (!laudoUrl) throw new Error('Upload do laudo não retornou URL');
        const { error: finalizeError } = await supabase.rpc('finalize_inspection_laudo_generation', {
          p_inspection_id: v.id,
          p_storage_path: laudoUrl.replace(/^laudos:/, ''),
          p_generated_at: v.laudo_gerado_em ?? new Date().toISOString(),
        });
        if (finalizeError) throw finalizeError;
        v.laudo_url = laudoUrl;
        v.laudo_gerado_em = v.laudo_gerado_em ?? new Date().toISOString();
      }
      v.laudo_local_uri = null;
      sofreuAlteracao = true;
      // Apaga só a cópia criada para a fila (B12).
      if (enviado.includes('/laudos-pendentes/')) {
        try { new File(enviado).delete(); } catch { /* cópia já removida */ }
      }
    } catch (e: any) {
      logger.warn('sync', 'Falha ao subir laudo; vistoria permanecerá pendente', {
        id: v.id,
        erro: e?.message ?? String(e),
      });
    }
  }

  // Se fizemos upload de pelo menos uma foto com sucesso, atualizamos a vistoria_offline SQLite.
  if (sofreuAlteracao) {
    db.runSync(
      `UPDATE vistorias_offline
       SET foto_url = ?, fotos_urls = ?, laudo_url = ?, laudo_gerado_em = ?, laudo_local_uri = ?
       WHERE id = ?`,
      [v.foto_url, v.fotos_urls, v.laudo_url, v.laudo_gerado_em, v.laudo_local_uri ?? null, v.id]
    );
  }

  return v;
}
