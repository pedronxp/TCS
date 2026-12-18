import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  ActivityIndicator, Alert, Share, Modal, TextInput, Image, Linking,
  KeyboardAvoidingView, Platform,
} from 'react-native';
import { useLocalSearchParams, router, useFocusEffect } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { useTraining } from '../../../context/TrainingContext';
import { useReport } from '../../../context/ReportContext';
import { supabase } from '../../../utils/supabase';
import { getOfficialVistoriaById, getTrainingVistoriaById, queueLaudoUpload, updateLaudoUrl } from '../../../utils/database';
import { forceSyncAll, syncPendentes } from '../../../services/SyncService';
import { carregarTecnico, lerTecnicoLocal, tecnicoEhOutraPessoa, type TecnicoVistoria } from '../../../services/InspectionTechnicianService';
import { getSignedUrl } from '../../../services/StorageService';
import { buildLaudoHtml, buildTermoInterdicaoHtml, LaudoData, LaudoLayout, LAUDO_LAYOUTS, TermoInterdicaoData } from '../../../utils/laudoPdfBuilder';
import { comIdentidade } from '../../../utils/comIdentidade';
import { useDocumentTerms } from '../../../context/DocumentTermsContext';
import { dadosDoNotificado, erroDoCpf, MODELO_DESATIVADO } from '../../../utils/documentTerms';
import { formatarPontuacaoRisco, normalizarNivelRisco, parseCalculoRiscoSnapshot, resolverApresentacaoRisco } from '../../../utils/riscoUtils';
import { protocolDisplay } from '../../../utils/protocoloDisplay';
import { TermoInterdicaoModal } from '../../../components/TermoInterdicaoModal';
import { buildShareMessage } from '../../../utils/shareUtils';
import { uploadLaudoPdf } from '../../../services/StorageService';
import { useConnectivity } from '../../../context/ConnectivityContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { registrarAuditoria } from '../../../utils/auditLogger';
import { safeBack } from '../../../utils/navigationUtils';
import { logger } from '../../../utils/logger';
import { loadRemoteInspectionDocuments } from '../../../services/DocumentAcknowledgementService';
import { officialCopyIsFinal } from '../../../services/OfficialCopyService';
import { allowPdfGeneration, findPreservedDocument, issueDocument, persistPendingLaudo, preservedPdfUri, withDocumentLock } from '../../../services/InspectionDocumentService';
import { canReviewInspectionQuality, fetchInspectionQuality } from '../../../services/InspectionQualityService';
import { resolveInspectionDocumentPolicy } from '../../../services/InspectionDocumentPolicy';
import { canReadCachedInspection, loadInspectionEvidence } from '../../../services/InspectionEvidenceService';
import { InspectionPhotoViewer } from '../../../components/InspectionPhotoGallery';
import { DocumentPublicationError, documentBlockedMessage, resolveDocumentRelease } from '../../../services/DocumentReleaseWorkflow';
import { DOCUMENT_TEMPLATE_VERSIONS, GeneratedDocumentType, isAcknowledgementEnabled, SignatureStroke } from '../../../types/documentAcknowledgement';
import { listAcknowledgementHistory } from '../../../utils/documentAcknowledgementDatabase';
import { SignaturePad } from '../../../components/SignaturePad';
import { hasMinimumSignature } from '../../../utils/documentIntegrity';
import {
  AppHeader,
  Badge,
  Button,
  ErrorState,
  FormField,
  IconTile,
  InsetGroup,
  InsetRow,
  LoadingState,
  OptionSheet,
  RiskBadge,
  RISK_LABELS,
  type RiskCode,
} from '../../../components/ui';
import { FontSize, TabularNums, TextStyles } from '../../../constants/Typography';
import { Spacing, SpacingAlias } from '../../../constants/Spacing';
import { useReducedMotion } from '../../../components/ui/useReducedMotion';
import { vistoriaClassificadaPeloVistoriador } from '../../../utils/formulariosAssets';
import { descreverEndereco, referenciaDoLocal } from '../../../utils/localVistoria';
import type { FuncaoAssinante } from '../../../utils/assinantesVistoria';
import { EscolhaFuncaoAssinante } from '../../../components/EscolhaFuncaoAssinante';

/** Normaliza dados de qualquer fonte (Supabase camelCase ou SQLite snake_case) */
function normalizar(v: any): any {
  if (!v) return null;
  return {
    id: v.id,
    nivelRisco: v.nivelRisco ?? v.nivel_risco ?? 'r1',
    pontuacaoTotal: v.pontuacaoTotal ?? v.pontuacao_total ?? 0,
    endereco: v.endereco || descreverEndereco(v.enderecoRua ?? v.endereco_rua, v.enderecoNumero ?? v.endereco_numero, v.enderecoBairro ?? v.endereco_bairro, referenciaDoLocal(v.respostasJson ?? v.respostas_json)),
    latitude: v.latitude ?? null,
    longitude: v.longitude ?? null,
    enderecoRua: v.enderecoRua ?? v.endereco_rua ?? '',
    enderecoNumero: v.enderecoNumero ?? v.endereco_numero ?? '',
    enderecoBairro: v.enderecoBairro ?? v.endereco_bairro ?? '',
    municipio: v.municipio ?? '',
    municipio_agente: v.municipio_agente ?? null,
    dataVistoria: v.dataVistoria ?? v.data_vistoria ?? v.created_at ?? null,
    agenteNome: v.agenteNome ?? v.agente_nome ?? '—',
    agenteUid: v.agenteUid ?? v.agente_uid ?? null,
    sincronizado: v.sincronizado ?? null,
    erro_sync: v.erro_sync ?? null,
    respostasJson: v.respostasJson ?? v.respostas_json ?? '{}',
    calculoRisco: v.calculoRisco ?? v.calculo_risco ?? v.calculo_json ?? null,
    formularioId: v.formularioId ?? v.formulario_id ?? 'Padrão',
    responsavelNome: v.responsavelNome ?? v.responsavel_nome ?? '',
    foto_url: v.foto_url ?? v.fotoUrl ?? null,
    fotosUrls: (() => {
      const raw = v.fotosUrls ?? v.fotos_urls ?? null;
      if (!raw) return null;
      if (Array.isArray(raw)) return raw as string[];
      try { return JSON.parse(raw) as string[]; } catch { return null; }
    })(),
    protocolo: v.protocolo ?? null,
    laudo_url: v.laudo_url ?? null,
    laudo_gerado_em: v.laudo_gerado_em ?? null,
  };
}

async function resolverMidias(vistoria: any): Promise<any> {
  if (!vistoria) return vistoria;
  const fotoPrincipal = vistoria.foto_url
    ? await getSignedUrl(vistoria.foto_url) ?? vistoria.foto_url
    : null;
  const fotos = Array.isArray(vistoria.fotosUrls)
    ? await Promise.all(vistoria.fotosUrls.map(async (stored: string) =>
        await getSignedUrl(stored) ?? stored
      ))
    : null;
  return { ...vistoria, foto_url: fotoPrincipal, fotosUrls: fotos };
}


const LAUDO_LAYOUT_STORAGE_KEY = '@laudo_layout_preferido';
/** Janela mínima entre gerações de PDF da mesma vistoria (limitador). */
const PDF_COOLDOWN_MINUTES = 15;

function formatarHora(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '—';
  }
}

function formatarDataCurta(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('pt-BR');
  } catch {
    return '—';
  }
}

function statusCienciaLabel(status: string): string {
  const map: Record<string, string> = {
    not_collected: 'ciência pendente',
    pending_sync: 'ciência coletada · aguardando sincronização',
    confirmed: 'ciência confirmada',
    refused: 'recusa registrada',
    unable_to_sign: 'impossibilidade registrada',
    superseded: 'versão substituída',
    sync_failed: 'falha de sincronização',
    document_blocked: 'documento bloqueado · ciência preservada',
  };
  return map[status] ?? status;
}

interface QeResumo {
  status: 'pendente' | 'aprovada' | 'devolvida';
  ciclo: number;
  nota: number | null;
  parecer: string | null;
}

export default function ResultadoScreen() {
  const { id, formularioId: formularioIdParam, nivelRisco: nivelParam, pontuacao: pontuacaoParam, municipio: municipioParam, treinamento, teste } = useLocalSearchParams<{
    id: string; formularioId?: string; nivelRisco?: string; pontuacao?: string; municipio?: string; treinamento?: string; teste?: string;
  }>();
  const { theme } = useTheme();
  const reduzirMovimento = useReducedMotion();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const { profile } = useAuth();
  const { trainingProfile, isTrainingActive, isExpired, exit, revalidate, loading: trainingLoading } = useTraining();
  const activeProfile = trainingProfile || profile;
  const requestedTrainingMode = treinamento === '1' || (isTrainingActive && !!trainingProfile);
  const formalTrainingMode = requestedTrainingMode && isTrainingActive && !!trainingProfile;
  const testMode = teste === '1' && ['owner', 'support', 'developer'].includes(profile?.role ?? '');
  const isolatedMode = formalTrainingMode || testMode;
  const { isOnlineReal: isConnected } = useConnectivity();
  const { initReport, draft, updateField: updateReportField } = useReport();
  const currentDraftIdRef = useRef(draft?.vistoriaId);
  currentDraftIdRef.current = draft?.vistoriaId;
  const evidenceRequestRef = useRef(0);
  const mountedRef = useRef(true);
  const loadRequestRef = useRef(0);
  const [loading, setLoading] = useState(true);
  const [gerando, setGerando] = useState(false);
  const [vistoria, setVistoria] = useState<ReturnType<typeof normalizar> | null>(null);
  const [acknowledgementHistory, setAcknowledgementHistory] = useState<ReturnType<typeof listAcknowledgementHistory>>([]);
  const [agentSignature, setAgentSignature] = useState<SignatureStroke[]>([]);
  const [agentSignatureImage, setAgentSignatureImage] = useState<string | null>(null);
  const [showAgentSignatureModal, setShowAgentSignatureModal] = useState(false);
  const [funcaoAssinante, setFuncaoAssinante] = useState<FuncaoAssinante>('vistoriador');
  const [assinando, setAssinando] = useState(false);
  const [creaAssinante, setCreaAssinante] = useState<string | undefined>(undefined);
  const [pendingGenerationAction, setPendingGenerationAction] = useState<'generate' | 'print' | 'share' | 'term' | null>(null);

  // Novo fluxo (set/2026): estado da QE, sheets de opções e modelo de relatório
  const [qe, setQe] = useState<QeResumo | null>(null);
  const [qeLoading, setQeLoading] = useState(false);
  const [qeError, setQeError] = useState<string | null>(null);
  const [qeRefresh, setQeRefresh] = useState(0);
  const [fotoAmpliada, setFotoAmpliada] = useState<string | null>(null);
  const [mediaStatus, setMediaStatus] = useState<{ expected_count: number | null; available_count: number; pending_count: number | null; revision: number | null; waiver_reason?: string | null } | null>(null);
  const [mediaError, setMediaError] = useState(false);
  const [waiverVisible, setWaiverVisible] = useState(false);
  const [waiverReason, setWaiverReason] = useState('');
  const [waiverSaving, setWaiverSaving] = useState(false);
  const waiverLock = useRef(false);
  const [documentsLoading, setDocumentsLoading] = useState(false);
  const [documentsError, setDocumentsError] = useState(false);
  const [laudoSheetVisible, setLaudoSheetVisible] = useState(false);
  const [layoutSheetVisible, setLayoutSheetVisible] = useState(false);
  const [versionsSheetVisible, setVersionsSheetVisible] = useState(false);
  const [laudoLayout, setLaudoLayout] = useState<LaudoLayout>('ficha');
  // A geração começa no mesmo toque da escolha do modelo, antes do re-render.
  const layoutRef = useRef(laudoLayout);
  layoutRef.current = laudoLayout;
  const [lastPdf, setLastPdf] = useState<{ uri: string; tecnico: string } | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const saved = await AsyncStorage.getItem(LAUDO_LAYOUT_STORAGE_KEY);
        if (saved && LAUDO_LAYOUTS.some(l => l.id === saved)) {
          setLaudoLayout(saved as LaudoLayout);
        }
      } catch {
        /* preferência de modelo é opcional */
      }
    })();
  }, []);

  // Status da revisão de qualidade desta vistoria (QE é retroativa; não bloqueia o fluxo)
  useEffect(() => {
    if (!id || isolatedMode) return;
    let ativo = true;
    setQe(null);
    setQeError(null);
    setQeLoading(true);
    void (async () => {
      try {
        const summary = await fetchInspectionQuality(supabase, id);
        if (ativo) setQe(summary);
      } catch {
        if (ativo) setQeError('Não foi possível consultar a revisão. Toque para tentar novamente.');
      } finally {
        if (ativo) setQeLoading(false);
      }
    })();
    return () => { ativo = false; };
  }, [id, isolatedMode, qeRefresh]);

  useFocusEffect(useCallback(() => {
    if (!id || isolatedMode) return;
    let active = true;
    setMediaStatus(null);
    setMediaError(false);
    void (async () => {
      const { data, error } = await supabase.rpc('get_inspection_media_status', { p_inspection_id: id });
      if (!active) return;
      if (error) { setMediaStatus(null); setMediaError(true); return; }
      const value = Array.isArray(data) ? data[0] : data;
      setMediaStatus(value && typeof value.available_count === 'number' ? value : null);
    })().catch(() => { if (active) { setMediaStatus(null); setMediaError(true); } });
    return () => { active = false; };
  }, [id, isolatedMode, qeRefresh]));

  useFocusEffect(useCallback(() => {
    if (!id || isolatedMode || !isConnected) return;
    let active = true;
    setDocumentsLoading(true);
    setDocumentsError(false);
    void loadRemoteInspectionDocuments(id).then(() => {
      if (active) setAcknowledgementHistory(listAcknowledgementHistory(id));
    }).catch((error: unknown) => {
      if (!active) return;
      logger.warn('vistoria', 'Falha ao importar versões preservadas', {
        vistoriaId: id,
        code: (error as { code?: string } | null)?.code,
        erro: error instanceof Error ? error.message : (error as { message?: string } | null)?.message,
      });
      setDocumentsError(true);
      setAcknowledgementHistory(listAcknowledgementHistory(id));
    })
      .finally(() => { if (active) setDocumentsLoading(false); });
    return () => { active = false; };
  }, [id, isolatedMode, isConnected, profile?.uid, qeRefresh]));

  // Modal Termo de Interdição
  const [showTermoModal, setShowTermoModal] = useState(false);
  const [termoNomeErro, setTermoNomeErro] = useState(false);
  const terms = useDocumentTerms();
  const exigirCpf = terms.interdiction_term.requireCpf;
  const [cpfErro, setCpfErro] = useState<string>();
  const [termoForm, setTermoForm] = useState<TermoInterdicaoData>({
    nomeNotificado: '',
    cpfNotificado: '',
    enderecoRua: '',
    enderecoNumero: '',
    complemento: '',
    bairro: '',
    cidade: '',
    telefone: '',
  });

  useEffect(() => {
    if (requestedTrainingMode && trainingLoading) return;
    mountedRef.current = true;
    setLoading(true);
    setVistoria(null);
    setAgentSignature([]);
    setAgentSignatureImage(null);
    setLastPdf(null);
    setAcknowledgementHistory([]);
    loadDados();
    return () => { mountedRef.current = false; };
  }, [id, requestedTrainingMode, trainingLoading, profile?.uid]);

  const refreshAcknowledgementHistory = useCallback(() => {
    if (!vistoria?.id) {
      setAcknowledgementHistory([]);
      return;
    }
    setAcknowledgementHistory(listAcknowledgementHistory(vistoria.id));
  }, [vistoria?.id]);

  const populateReport = (v: ReturnType<typeof normalizar>, nome: string, tecnico?: TecnicoVistoria | null) => {
    if (!v) return;
    let respostas: Record<string, string> = {};
    try { respostas = JSON.parse(v.respostasJson || '{}'); } catch { /* noop */ }
    initReport({
      vistoriaId: v.id || '',
      protocolo: protocolDisplay(v.protocolo).value,
      endereco: v.endereco || '',
      municipio: v.municipio || '',
      agenteNome: tecnico?.nome || nome,
      dataVistoria: v.dataVistoria || new Date().toISOString(),
      formularioId: v.formularioId || 'Padrão',
      nivelRisco: v.nivelRisco || 'r1',
      pontuacaoTotal: v.pontuacaoTotal ?? 0,
      calculoRisco: v.calculoRisco ?? null,
      respostas,
      latitude: v.latitude ?? null,
      longitude: v.longitude ?? null,
      foto_url: v.foto_url ?? v.fotosUrls?.[0] ?? null,
      fotosUrls: v.fotosUrls ?? (v.foto_url ? [v.foto_url] : null),
      modoTreinamento: isolatedMode,
      responsavelNome: v.responsavelNome ?? '',
      condutaRecomendada: '',
      observacoesTecnicas: '',
      cargo: 'Agente de Defesa Civil',
    });
    if (tecnico?.cargo) updateReportField('cargo', tecnico.cargo);
  };

  const refreshEvidenceMedia = useCallback(async () => {
    if (!id) return;
    const request = ++evidenceRequestRef.current;
    const localOwnerUid = trainingProfile?.uid;
    const cached = isolatedMode && localOwnerUid
      ? getTrainingVistoriaById(id as string, localOwnerUid)
      : getOfficialVistoriaById(id as string);
    const local = cached && (isolatedMode || canReadCachedInspection(profile, cached)) ? cached : null;
    try {
      const evidence = await loadInspectionEvidence(supabase, id, local, isolatedMode);
      if (!evidence) return;
      const refreshed = await resolverMidias({ foto_url: evidence.primary, fotosUrls: evidence.extras });
      if (!mountedRef.current || request !== evidenceRequestRef.current) return;
      setVistoria((previous: any) => previous?.id === id ? {
        ...previous, foto_url: refreshed.foto_url, fotosUrls: refreshed.fotosUrls,
      } : previous);
      if (currentDraftIdRef.current === id) {
        updateReportField('foto_url', refreshed.foto_url);
        updateReportField('fotosUrls', refreshed.fotosUrls);
      }
    } catch { /* Retain the displayed evidence and show sync status independently. */ }
  }, [id, isolatedMode, trainingProfile?.uid, activeProfile?.uid]);

  useFocusEffect(useCallback(() => {
    refreshAcknowledgementHistory();
    void refreshEvidenceMedia();
    setQeRefresh(value => value + 1);
  }, [refreshAcknowledgementHistory, refreshEvidenceMedia]));

  const loadDados = async () => {
    const request = ++loadRequestRef.current;
    try {
      if (testMode && profile?.uid) {
        const local = getTrainingVistoriaById(id, profile.uid);
        if (!local || local.training_class_id) return;
        const norm = normalizar(local);
        setVistoria(norm);
        populateReport(norm, norm.agenteNome || profile.name || '—');
        prefillTermoForm(norm);
        return;
      }
      if (requestedTrainingMode) {
        if (!trainingProfile || !isTrainingActive || isExpired() || !(await revalidate())) {
          await exit();
          router.replace('/(auth)/treinamento');
          return;
        }

        const local = getTrainingVistoriaById(id as string, trainingProfile.uid);
        if (!local) {
          Alert.alert('Vistoria nao encontrada', 'Esta vistoria nao pertence ao treinamento ativo neste aparelho.');
          router.replace('/(panel)/treinamento');
          return;
        }
        if (local) {
          const norm = normalizar(local);
          setVistoria(norm);
          populateReport(norm, norm.agenteNome || activeProfile?.name || '—');
          prefillTermoForm(norm);
          return;
        }
      }

      // 1. Tentar Supabase
      const { data, error } = await supabase
        .from('vistorias')
        .select('id, nivelRisco, pontuacaoTotal, calculoRisco, endereco, enderecoRua, enderecoNumero, enderecoBairro, municipio, municipio_agente, latitude, longitude, dataVistoria, agenteNome, agenteUid, respostasJson, formularioId, responsavelNome, fotoUrl, fotosUrls, protocolo, laudo_url, laudo_gerado_em')
        .eq('id', id)
        .single();

      if (!error && data) {
        if (!mountedRef.current || request !== loadRequestRef.current) return;
        const norm = await resolverMidias(normalizar(data));
        if (!mountedRef.current || request !== loadRequestRef.current) return;
        const tecnico = await carregarTecnico(norm.id, norm.agenteNome);
        if (!mountedRef.current || request !== loadRequestRef.current) return;
        const localSync = getOfficialVistoriaById(id as string);
        norm.sincronizado = localSync?.sincronizado ?? 1;
        norm.erro_sync = localSync?.erro_sync ?? null;
        setVistoria(norm);
        populateReport(norm, norm.agenteNome || activeProfile?.name || '—', tecnico);
        prefillTermoForm(norm);
        if (profile?.uid && !isolatedMode) {
          registrarAuditoria({
            acao: 'vistoria_acessada',
            adminUid: profile.uid,
            adminNome: profile.name || '—',
            adminRole: profile.role,
            municipio: norm.municipio || profile.municipio || '',
            organizationId: profile.organizationId ?? null,
            alvoId: norm.id,
          });
        }
        return;
      }

      // 2. Fallback: SQLite local
      const local = getOfficialVistoriaById(id as string);
      if (local && canReadCachedInspection(profile, local)) {
        const norm = await resolverMidias(normalizar(local));
        if (!mountedRef.current || request !== loadRequestRef.current) return;
        setVistoria(norm);
        populateReport(norm, norm.agenteNome || activeProfile?.name || '—', lerTecnicoLocal(norm.id));
        prefillTermoForm(norm);
        return;
      }

    } catch {
      if (requestedTrainingMode) {
        Alert.alert('Falha ao abrir vistoria', 'Nao foi possivel abrir esta vistoria de treinamento.');
        router.replace('/(panel)/treinamento');
        return;
      }
    } finally {
      if (request === loadRequestRef.current && mountedRef.current) setLoading(false);
    }
  };

  /** Pré-preenche os campos do modal do Termo de Interdição com dados da vistoria */
  const prefillTermoForm = (v: any) => {
    if (!v) return;
    setTermoForm(prev => ({
      ...prev,
      nomeNotificado: v.responsavelNome || '',
      enderecoRua: v.enderecoRua || '',
      enderecoNumero: v.enderecoNumero || '',
      bairro: v.enderecoBairro || '',
      cidade: v.municipio || '',
      complemento: referenciaDoLocal(v.respostasJson) || prev.complemento,
    }));
  };

  const tecnicoNome = (draft && draft.vistoriaId === vistoria?.id ? draft.agenteNome : '') || vistoria?.agenteNome || activeProfile?.name || '';
  // Na Vistoria Geral cada assinatura já sai com o nome de quem assinou.
  const outroTecnico = !vistoriaClassificadaPeloVistoriador(vistoria?.formularioId, vistoria?.calculoRisco)
    && tecnicoEhOutraPessoa(tecnicoNome, vistoria?.agenteNome, activeProfile?.name);

  // Trocou o técnico depois de gerar: o arquivo desta tela já não vale.
  const lastPdfUri = lastPdf && lastPdf.tecnico === (tecnicoNome || '—') ? lastPdf.uri : null;

  const buildDados = (agentSignatureStrokes: SignatureStroke[] | null = agentSignature): LaudoData => {
    // O rascunho do relatório guarda tanto o solicitante quanto os textos
    // revisados pelo agente ("Revisar relatório técnico"). Sem ele, o PDF
    // saía sem o nome do solicitante e sem as observações editadas.
    const draftAtual = draft && draft.vistoriaId === vistoria?.id ? draft : null;
    const policy = resolveInspectionDocumentPolicy({
      authorId: isolatedMode ? activeProfile?.uid : vistoria?.agenteUid,
      actorId: activeProfile?.uid,
      mediaPending: mediaStatus?.pending_count ?? null,
      mediaKnown: mediaStatus?.expected_count != null,
      mediaWaived: Boolean(mediaStatus?.waiver_reason?.trim()),
      otherTechnician: outroTecnico,
    });
    return {
      id: vistoria?.id || '',
      protocolo: protocolDisplay(vistoria?.protocolo).value,
      nivelRisco: vistoria?.nivelRisco || 'r1',
      pontuacaoTotal: vistoria?.pontuacaoTotal ?? 0,
      endereco: vistoria?.endereco || '—',
      municipio: vistoria?.municipio || '—',
      dataVistoria: vistoria?.dataVistoria || null,
      agenteNome: tecnicoNome || '—',
      formularioId: vistoria?.formularioId || 'Padrão',
      respostasJson: vistoria?.respostasJson || '{}',
      calculoRisco: vistoria?.calculoRisco ?? null,
      foto_url: vistoria?.foto_url ?? (vistoria?.fotosUrls?.[0] ?? null),
      fotosUrls: vistoria?.fotosUrls ?? (vistoria?.foto_url ? [vistoria.foto_url] : null),
      modoTreinamento: isolatedMode,
      layout: layoutRef.current,
      documentStatus: !isolatedMode && !isConnected ? 'preliminary' : policy.documentStatus,
      mediaCompleteness: mediaStatus ?? { expected_count: null, available_count: 0, pending_count: null },
      mediaWaiverReason: mediaStatus?.waiver_reason || undefined,
      mediaRevision: mediaStatus?.revision ?? null,
      agentSignatureStrokes: policy.canSignAsAuthor ? agentSignatureStrokes : null,
      agentSignatureImageBase64: policy.canSignAsAuthor ? agentSignatureImage : null,
      responsavelNome: draftAtual?.responsavelNome || vistoria?.responsavelNome || undefined,
      bairro: vistoria?.enderecoBairro || undefined,
      latitude: vistoria?.latitude ?? null,
      longitude: vistoria?.longitude ?? null,
      assinanteNome: policy.canSignAsAuthor ? activeProfile?.name : undefined,
      assinanteFuncao: policy.canSignAsAuthor ? funcaoAssinante : undefined,
      assinanteCrea: funcaoAssinante === 'engenheiro' ? creaAssinante : undefined,
      cargo: draftAtual?.cargo || undefined,
      condutaRecomendada: draftAtual?.condutaRecomendada || undefined,
      observacoesTecnicas: draftAtual?.observacoesTecnicas || undefined,
    };
  };

  const ensureTrainingActionsAllowed = async () => {
    if (!formalTrainingMode) return true;
    if (!isExpired() && await revalidate()) return true;
    await exit();
    Alert.alert('Treinamento encerrado', 'O prazo desta turma terminou. O acesso ao modo treinamento foi bloqueado.');
    router.replace('/(auth)/treinamento');
    return false;
  };

  const salvarLaudoNoStorage = async (uri: string, preliminar: boolean) => {
    if (isolatedMode || !vistoria?.id) return;
    const agora = new Date().toISOString();
    if (!isConnected) {
      queueLaudoUpload(vistoria.id, await persistPendingLaudo(vistoria.id, uri, preliminar), agora);
      setVistoria((prev: any) => prev ? { ...prev, laudo_gerado_em: agora } : prev);
      return;
    }
    if (preliminar) {
      try {
        // A preliminar fica no histórico de versões; a cópia oficial continua sendo a final.
        if (await officialCopyIsFinal(vistoria.id)) return;
      } catch {
        queueLaudoUpload(vistoria.id, await persistPendingLaudo(vistoria.id, uri, true), agora);
        return;
      }
    }
    const municipio = vistoria.municipio || municipioParam || activeProfile?.municipio || 'geral';
    const laudoUrl = await uploadLaudoPdf(uri, vistoria.id, municipio);
    if (laudoUrl) {
      updateLaudoUrl(vistoria.id, laudoUrl, agora);
      const storedPath = laudoUrl.startsWith('laudos:') ? laudoUrl.slice('laudos:'.length) : laudoUrl;
      const { error } = await supabase.rpc('finalize_inspection_laudo_generation', {
        p_inspection_id: vistoria.id,
        p_storage_path: storedPath,
        p_generated_at: agora,
      });
      if (!error) void syncPendentes().catch(() => null);
      setVistoria((prev: any) => prev ? { ...prev, laudo_url: laudoUrl, laudo_gerado_em: agora } : prev);
    } else {
      queueLaudoUpload(vistoria.id, await persistPendingLaudo(vistoria.id, uri, preliminar), agora);
    }
  };

  const laudoExpirado = (): boolean => {
    if (!vistoria?.laudo_gerado_em) return false;
    const geradoEm = new Date(vistoria.laudo_gerado_em).getTime();
    return (Date.now() - geradoEm) / (1000 * 60 * 60 * 24) >= 7;
  };

  const prepararCiencia = async (
    documentType: GeneratedDocumentType,
    payload: object,
    html: string,
    uri: string
  ) => {
    if (!vistoria?.id || !activeProfile?.uid || !isAcknowledgementEnabled(documentType, profile?.organizationId, isolatedMode)) {
      return { documentId: null, errorCode: null, errorMessage: null, enabled: false, cancelled: false, pdfUri: uri };
    }
    try {
      const document = await issueDocument({
        vistoriaId: vistoria.id,
        documentType,
        templateVersion: DOCUMENT_TEMPLATE_VERSIONS[documentType],
        payload,
        pdfUri: uri,
        previewHtml: html,
        createdBy: activeProfile.uid,
        trainingMode: isolatedMode,
      });
      if (!document) {
        return { documentId: null, errorCode: null, errorMessage: null, enabled: true, cancelled: true, pdfUri: uri };
      }
      refreshAcknowledgementHistory();
      return { documentId: document.id, errorCode: null, errorMessage: null, enabled: true, cancelled: false, pdfUri: document.pdfLocalUri || uri };
    } catch (error) {
      logger.warn('vistoria', 'Documento gerado sem preparar ciência eletrônica', {
        documentType,
        vistoriaId: vistoria.id,
        erro: error instanceof Error ? error.message : String(error),
      });
      return {
        documentId: null,
        errorCode: error instanceof DocumentPublicationError ? 'publication_pending' : 'local_preparation_failed',
        errorMessage: error instanceof Error ? error.message : String(error),
        enabled: true,
        cancelled: false,
        pdfUri: uri,
      };
    }
  };

  /**
   * Após gerar o PDF: a ciência NÃO é cobrada aqui — virou um passo próprio
   * e visível na tela (linha "Ciência do morador"). Só bloqueia quando a
   * versão do documento não pôde ser preservada localmente.
   */
  const liberarDocumento = async (
    result: Awaited<ReturnType<typeof prepararCiencia>>,
    liberar: () => Promise<unknown>,
  ) => {
    const decision = resolveDocumentRelease(result);
    if (decision === 'blocked') {
      Alert.alert(
        'Documento não liberado',
        result.errorCode === 'publication_pending' && result.errorMessage
          ? result.errorMessage
          : 'A versão usada na geração não foi preservada. Tente gerar novamente.',
      );
      return;
    }
    await liberar();
  };

  /** Uma emissão por vez nesta vistoria, com o indicador de carregamento. */
  const executarComTrava = async (falha: string, acao: () => Promise<void>) => {
    if (!vistoria?.id) return;
    await withDocumentLock(vistoria.id, async () => {
      try {
        if (!(await ensureTrainingActionsAllowed())) return;
        await acao();
      } catch (error) {
        logger.error('vistoria', falha, {
          vistoriaId: vistoria.id,
          erro: error instanceof Error ? error.message : String(error),
        });
        Alert.alert('Erro', falha);
      } finally {
        setGerando(false);
      }
    });
  };

  const podeEmitir = async () => isolatedMode || !profile?.uid || allowPdfGeneration(isConnected);

  /** Gera e preserva uma versão do relatório. Devolve null quando nada deve ser liberado. */
  const emitirRelatorio = async (agentSignatureStrokes?: SignatureStroke[]) => {
    if (!terms.inspection_report.enabled) {
      Alert.alert('Modelo desativado', MODELO_DESATIVADO);
      return null;
    }
    if (!(await podeEmitir())) return null;
    setGerando(true);
    const dados = buildDados(agentSignatureStrokes);
    const html = await buildLaudoHtml(await comIdentidade(dados));
    const { uri } = await Print.printToFileAsync({ html, base64: false });
    const emitido = await prepararCiencia('report', dados, html, uri);
    if (emitido.cancelled) return null;
    if (emitido.enabled && !emitido.documentId) {
      await liberarDocumento(emitido, async () => {});
      return null;
    }
    setLastPdf({ uri: emitido.pdfUri, tecnico: dados.agenteNome });

    // O PDF completo do app é a cópia oficial enviada ao Storage.
    salvarLaudoNoStorage(emitido.pdfUri, dados.documentStatus !== 'final').catch(() => null);
    return emitido;
  };

  const gerarPdf = (agentSignatureStrokes?: SignatureStroke[]) => executarComTrava(
    'Não foi possível gerar o PDF. Tente novamente.',
    async () => {
      const emitido = await emitirRelatorio(agentSignatureStrokes);
      if (!emitido) return;

      if (profile?.uid && !isolatedMode) {
        registrarAuditoria({
          acao: 'laudo_gerado',
          adminUid: profile.uid,
          adminNome: profile.name || '—',
          adminRole: profile.role,
          municipio: vistoria?.municipio || profile.municipio || '',
          organizationId: profile.organizationId ?? null,
          alvoId: vistoria?.id,
          detalhes: { protocolo: vistoria?.protocolo, nivel_risco: vistoria?.nivelRisco, layout: layoutRef.current },
        });
      }

      await liberarDocumento(emitido, async () => {
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(emitido.pdfUri, {
            mimeType: 'application/pdf',
            dialogTitle: 'TCS — Relatório de Risco',
            UTI: 'com.adobe.pdf',
          });
        } else {
          Alert.alert('PDF Gerado', `Arquivo salvo em:\n${emitido.pdfUri}`);
        }
      });
    },
  );

  /**
   * PDF já existente para imprimir ou compartilhar: nunca cria versão nova.
   * 'indisponivel' significa que há um documento, mas ele não pode ser aberto agora.
   */
  const pdfExistente = async (): Promise<string | null | 'indisponivel'> => {
    if (lastPdfUri) return lastPdfUri;
    const preservado = vistoria?.id ? findPreservedDocument(vistoria.id) : null;
    if (preservado) return (await preservedPdfUri(preservado)) ?? 'indisponivel';
    if (!isolatedMode && vistoria?.laudo_gerado_em && (documentsLoading || documentsError)) return 'indisponivel';
    return null;
  };

  const temPdfExistente = () => Boolean(lastPdfUri || (vistoria?.id && findPreservedDocument(vistoria.id)));

  const avisarPdfIndisponivel = () => Alert.alert(
    'Documento indisponível agora',
    'Não foi possível abrir a versão já gerada. Confira a conexão e tente novamente; nenhuma versão nova foi criada.',
  );

  const imprimir = (agentSignatureStrokes?: SignatureStroke[]) => executarComTrava(
    'Não foi possível abrir a impressão.',
    async () => {
      setGerando(true);
      const existente = await pdfExistente();
      if (existente === 'indisponivel') { avisarPdfIndisponivel(); return; }
      if (existente) { await Print.printAsync({ uri: existente }); return; }
      const emitido = await emitirRelatorio(agentSignatureStrokes);
      if (!emitido) return;
      await liberarDocumento(emitido, () => Print.printAsync({ uri: emitido.pdfUri }));
    },
  );

  const compartilhar = (agentSignatureStrokes?: SignatureStroke[]) => executarComTrava(
    'Não foi possível compartilhar o laudo.',
    async () => {
      setGerando(true);
      const protocolo = protocolDisplay(vistoria?.protocolo).value;
      let uri = await pdfExistente();
      if (uri === 'indisponivel') { avisarPdfIndisponivel(); return; }
      let emitido = null;
      if (!uri) {
        emitido = await emitirRelatorio(agentSignatureStrokes);
        if (!emitido) return;
        uri = emitido.pdfUri;
      }
      const arquivo = uri;

      const enviar = async () => {
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(arquivo, {
            mimeType: 'application/pdf',
            dialogTitle: `TCS — ${protocolo}`,
            UTI: 'com.adobe.pdf',
          });
          return;
        }
        const mensagem = buildShareMessage({
          protocolo: vistoria?.protocolo,
          endereco: vistoria?.endereco || 'Endereço não informado',
          municipio: vistoria?.municipio || municipioParam || '',
          municipio_agente: vistoria?.municipio_agente ?? null,
          nivelRisco: vistoria?.nivelRisco || 'r1',
          formularioId: vistoria?.formularioId,
          formularioTitulo: vistoria?.formularioId === 'avaliacao_arvore_cbmmg_v1' ? 'Avaliação de Árvore de Risco' : undefined,
          pontuacaoTotal: vistoria?.pontuacaoTotal,
          calculoRisco: vistoria?.calculoRisco,
          agenteNome: tecnicoNome || 'Agente',
          dataVistoria: vistoria?.dataVistoria || new Date().toISOString(),
        });
        await Share.share({ message: mensagem, title: 'TCS — Relatório de Risco' });
      };

      if (emitido) await liberarDocumento(emitido, enviar);
      else await enviar();
    },
  );

  /** Gera o Termo de Interdição */
  const gerarTermoInterdicao = async (agentSignatureStrokes?: SignatureStroke[]) => {
    if (!termoForm.nomeNotificado.trim()) {
      // Não usar Alert dentro de Modal no Android — usar estado inline
      setTermoNomeErro(true);
      return;
    }
    setTermoNomeErro(false);
    const erroCpf = erroDoCpf(termoForm.cpfNotificado, exigirCpf);
    setCpfErro(erroCpf);
    if (erroCpf || !terms.interdiction_term.enabled) return;
    setShowTermoModal(false);
    // Aguardar modal fechar antes de iniciar a geração
    await new Promise(resolve => setTimeout(resolve, 300));
    await executarComTrava('Não foi possível gerar o Termo de Interdição.', async () => {
      if (!(await podeEmitir())) return;
      setGerando(true);
      const dados = buildDados(agentSignatureStrokes);
      const notificado = dadosDoNotificado(termoForm, exigirCpf);
      const html = buildTermoInterdicaoHtml(dados, notificado);
      const { uri } = await Print.printToFileAsync({ html, base64: false });
      const emitido = await prepararCiencia('interdiction_term', { ...dados, notified: notificado }, html, uri);
      if (emitido.cancelled) return;
      if (!isolatedMode && isConnected && vistoria?.id && resolveDocumentRelease(emitido) !== 'blocked') {
        // Sem este registro o site continuava dizendo que o Termo não foi gerado.
        void supabase.rpc('mark_inspection_document_generated', { p_inspection_id: vistoria.id, p_document_type: 'termo' })
          .then(({ error }) => { if (error) logger.warn('vistoria', 'Termo gerado sem registrar no servidor', { vistoriaId: vistoria.id, code: error.code }); });
      }
      await liberarDocumento(emitido, async () => {
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(emitido.pdfUri, {
            mimeType: 'application/pdf',
            dialogTitle: 'TCS — Termo de Interdição',
            UTI: 'com.adobe.pdf',
          });
        } else {
          Alert.alert('PDF Gerado', `Termo de Interdição salvo em:\n${emitido.pdfUri}`);
        }
      });
    });
  };

  /** Ações de documento passam por aqui: assinatura do agente é pedida só 1x por sessão da tela. */
  const executarAcaoDocumento = async (
    action: 'generate' | 'print' | 'share' | 'term',
    strokes: SignatureStroke[],
  ) => {
    if (action === 'generate') await gerarPdf(strokes);
    else if (action === 'print') await imprimir(strokes);
    else if (action === 'share') await compartilhar(strokes);
    else if (action === 'term') await gerarTermoInterdicao(strokes);
  };

  const solicitarAssinaturaAgente = (action: 'generate' | 'print' | 'share' | 'term') => {
    if (gerando) return;
    if (action === 'term') {
      const semNome = !termoForm.nomeNotificado.trim();
      const erroCpf = erroDoCpf(termoForm.cpfNotificado, exigirCpf);
      setTermoNomeErro(semNome);
      setCpfErro(erroCpf);
      if (semNome || erroCpf) return;
    }
    if (!isolatedMode && (!vistoria?.agenteUid || vistoria.agenteUid !== activeProfile?.uid)) {
      if (action === 'term') {
        Alert.alert('Responsabilidade técnica', 'A emissão de termo exige o responsável técnico. Sua conta não pode assinar em nome do autor desta vistoria.');
        return;
      }
      Alert.alert('Preparar relatório preliminar', 'Só quem fez a vistoria emite o documento final. Este sai marcado como PRELIMINAR, e você pode coletar a ciência desta versão. A assinatura técnica do autor não é substituída pela sua.', [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Preparar', onPress: () => { void executarAcaoDocumento(action, []); } },
      ]);
      return;
    }
    // Com o nome de outro técnico, a linha sai em branco para ele assinar no papel.
    if (outroTecnico) {
      Alert.alert('Documento em nome de outro técnico', `O documento sai com o nome de ${tecnicoNome} e a linha de assinatura em branco, para ele assinar. A sua assinatura não entra no lugar da dele${action === 'term' ? '.' : ', e o relatório sai marcado como PRELIMINAR.'}`, [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Continuar', onPress: () => { void executarAcaoDocumento(action, []); } },
      ]);
      return;
    }
    // Reimprimir ou reenviar o documento existente não exige assinar de novo.
    if (((action === 'print' || action === 'share') && temPdfExistente()) || agentSignature.length > 0 || agentSignatureImage) {
      void executarAcaoDocumento(action, agentSignature);
      return;
    }
    // Sem nome no perfil o traço não entra em nenhum bloco de assinatura.
    if (!isolatedMode && !activeProfile?.name?.trim()) {
      Alert.alert('Complete seu nome no perfil para assinar', 'A vistoria e o rascunho continuam salvos. Depois de preencher o nome, volte e emita o documento.');
      return;
    }
    setPendingGenerationAction(action);
    // Dois modais irmãos não abrem um sobre o outro no iOS; os dados do termo ficam no estado.
    if (action === 'term') setShowTermoModal(false);
    setShowAgentSignatureModal(true);
  };

  /** Desistir descarta o rabisco: ele não pode assinar o próximo documento. */
  const cancelarAssinaturaAgente = () => {
    setShowAgentSignatureModal(false);
    setPendingGenerationAction(null);
    setAgentSignature([]);
    setAgentSignatureImage(null);
  };

  const abrirCopiaSalva = useCallback(async () => {
    if (!vistoria?.laudo_url) return;
    try {
      // O valor salvo é um caminho do Storage ("laudos:..."), não um endereço.
      const url = await getSignedUrl(vistoria.laudo_url);
      if (!url) throw new Error('signed_url_unavailable');
      await Linking.openURL(url);
    } catch {
      Alert.alert('Não foi possível abrir a cópia', 'Confira a conexão e tente novamente.');
    }
  }, [vistoria?.laudo_url]);

  /**
   * Limitador de geração (aprovado em set/2026):
   * - Primeira geração: livre.
   * - Já existe PDF: avisa para salvar/enviar o arquivo atual.
   * - Dentro da janela de 15 min: bloqueia e aponta a cópia salva.
   */
  const iniciarGeracaoLaudo = () => {
    const geradoEmMs = vistoria?.laudo_gerado_em ? new Date(vistoria.laudo_gerado_em).getTime() : null;
    if (geradoEmMs) {
      const liberaEm = geradoEmMs + PDF_COOLDOWN_MINUTES * 60_000;
      // Depois de trocar o técnico nenhuma versão serve mais: o intervalo não pode segurar a correção.
      const trocouTecnico = acknowledgementHistory.length > 0 && !temPdfExistente();
      if (Date.now() < liberaEm && !trocouTecnico) {
        Alert.alert(
          'PDF recém-gerado',
          `Este documento foi gerado às ${formatarHora(vistoria?.laudo_gerado_em)}. Salve ou envie o arquivo atual antes de criar outro — a próxima geração libera às ${formatarHora(new Date(liberaEm).toISOString())}.`,
          [
            ...(vistoria?.laudo_url && !laudoExpirado()
              ? [{ text: 'Abrir cópia salva', onPress: abrirCopiaSalva }]
              : []),
            { text: 'Entendi', style: 'cancel' as const },
          ],
        );
        return;
      }
      Alert.alert(
        'Gerar nova versão',
        'Salve ou envie o PDF atual antes de continuar. A nova geração cria uma versão oficial e a anterior sai de circulação.',
        [
          { text: 'Cancelar', style: 'cancel' as const },
          { text: 'Escolher modelo e gerar', onPress: () => setLayoutSheetVisible(true) },
        ],
      );
      return;
    }
    setLayoutSheetVisible(true);
  };

  const escolherLayoutEGerar = (layout: LaudoLayout) => {
    layoutRef.current = layout;
    setLaudoLayout(layout);
    void AsyncStorage.setItem(LAUDO_LAYOUT_STORAGE_KEY, layout).catch(() => null);
    setLayoutSheetVisible(false);
    solicitarAssinaturaAgente('generate');
  };

  const abrirCiencia = () => {
    if (documentsLoading) {
      Alert.alert('Consultando documentos', 'Aguarde a consulta das versões preservadas desta vistoria.');
      return;
    }
    if (documentsError && !activeReportAcknowledgement) {
      Alert.alert('Não foi possível consultar os documentos', 'Tente consultar novamente para abrir a versão preservada, sem gerar outro documento.', [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Tentar novamente', onPress: () => setQeRefresh(value => value + 1) },
      ]);
      return;
    }
    if (acknowledgementRequiresInspectionSync) {
      void sincronizarVistoriaAntesDaCiencia();
      return;
    }
    if (activeReportAcknowledgement) {
      router.push(`/(panel)/inspecoes/ciencia?documentId=${activeReportAcknowledgement.document.id}`);
      return;
    }
    Alert.alert(
      'Laudo ainda não gerado',
      'Gere o PDF do laudo primeiro — a ciência do morador é coletada sobre a versão oficial.',
    );
  };

  const confirmMediaWaiver = async () => {
    if (waiverLock.current || !id || mediaStatus?.revision == null) return;
    if (waiverReason.trim().length < 8) { Alert.alert('Motivo necessário', 'Explique a dispensa em pelo menos 8 caracteres.'); return; }
    waiverLock.current = true;
    setWaiverSaving(true);
    try {
      const { data, error } = await supabase.rpc('waive_inspection_missing_media', { p_inspection_id: id, p_reason: waiverReason.trim(), p_media_revision: mediaStatus.revision });
      if (error || !data?.ok) throw error || new Error('Dispensa não confirmada.');
      setWaiverVisible(false);
      setWaiverReason('');
      setQeRefresh(value => value + 1);
    } catch {
      Alert.alert('Dispensa não registrada', 'Confira a conexão e suas permissões. Se as fotos mudaram, atualize a vistoria antes de tentar novamente.');
    } finally { waiverLock.current = false; setWaiverSaving(false); }
  };

  const sincronizarVistoriaAntesDaCiencia = async () => {
    if (!isConnected) {
      Alert.alert('Conexão necessária', 'Conecte-se à internet para sincronizar a vistoria antes de coletar a ciência.');
      return;
    }
    setGerando(true);
    try {
      await forceSyncAll();
      await loadDados();
      if (getOfficialVistoriaById(id)?.sincronizado !== 1) {
        Alert.alert('Sincronização pendente', 'A vistoria ainda não foi enviada ao servidor. Revise a conexão e tente novamente.');
        return;
      }
      Alert.alert('Vistoria sincronizada', 'A vistoria foi enviada ao servidor. Toque novamente para gerar o documento e coletar a ciência.');
    } catch {
      Alert.alert('Não foi possível sincronizar', 'Tente novamente quando houver conexão estável.');
    } finally {
      setGerando(false);
    }
  };

  const escolherAssinaturaDaGaleria = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permissão necessária', 'Permita o acesso às fotos para escolher a imagem da assinatura.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [3, 1],
      quality: 0.9,
      base64: true,
    });
    const asset = result.assets?.[0];
    if (result.canceled || !asset?.base64) return;
    const mimeType = ['image/png', 'image/jpeg', 'image/webp'].includes(asset.mimeType || '')
      ? asset.mimeType!
      : 'image/jpeg';
    setAgentSignatureImage(`data:${mimeType};base64,${asset.base64}`);
    setAgentSignature([]);
  };

  const confirmarAssinaturaAgente = () => {
    if (!agentSignatureImage && !(agentSignature.length > 0 && hasMinimumSignature(agentSignature))) {
      Alert.alert('Assinatura necessária', 'Faça a assinatura completa do agente responsável antes de emitir o documento.');
      return;
    }
    const action = pendingGenerationAction;
    const signatureForDocument = agentSignature;
    setShowAgentSignatureModal(false);
    setPendingGenerationAction(null);
    if (action) void executarAcaoDocumento(action, signatureForDocument);
  };

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <LoadingState message="Preparando o resultado da vistoria..." />
      </View>
    );
  }

  if (!vistoria) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <ErrorState
          title="Não foi possível abrir a vistoria"
          message="O registro não foi encontrado no servidor nem no armazenamento offline deste aparelho."
          onRetry={() => {
            setLoading(true);
            void loadDados();
          }}
        />
      </View>
    );
  }

  const nivel = normalizarNivelRisco(vistoria?.nivelRisco || nivelParam, 'r1');
  const apresentacao = resolverApresentacaoRisco({
    formularioId: vistoria?.formularioId || formularioIdParam,
    pontuacao: vistoria?.pontuacaoTotal ?? Number(pontuacaoParam || 0),
    nivelRisco: nivel,
    calculoRisco: vistoria?.calculoRisco,
  });
  // Tokens do tema: a cor do preenchimento (amarelo em R2) não serve para ícone nem borda.
  const nivelToken = apresentacao.nivelCompatibilidade.toUpperCase() as RiskCode;
  const label = apresentacao.label;
  const riskVariant = nivel.toUpperCase() as RiskCode;
  const isAvaliacaoArvore = (vistoria?.formularioId || formularioIdParam) === 'avaliacao_arvore_cbmmg_v1';
  // Risco oficial usa o selo do kit; metodologias próprias (árvore) mantêm o próprio rótulo.
  const codigoRisco = !isAvaliacaoArvore && /^r[1-4]$/.test(apresentacao.codigo)
    ? apresentacao.codigo.toUpperCase() as RiskCode
    : null;
  const isAltoRisco = nivel === 'r3' || nivel === 'r4';
  // Escala R1–R4: as faixas vêm do mesmo cálculo gravado na vistoria (nunca fixas aqui). Sem elas, só os níveis.
  // Classificação escolhida pelo vistoriador não tem pontuação nem faixas a exibir.
  const doVistoriador = vistoriaClassificadaPeloVistoriador(vistoria?.formularioId || formularioIdParam, vistoria?.calculoRisco);
  const faixasCalculo = doVistoriador ? [] : parseCalculoRiscoSnapshot(vistoria?.calculoRisco)?.limites ?? [];
  const escalaRisco = (['r1', 'r2', 'r3', 'r4'] as const).map((codigo, indice, todos) => {
    const limite = faixasCalculo.find(item => normalizarNivelRisco(item.nivel, 'r1') === codigo);
    const anterior = indice > 0 ? faixasCalculo.find(item => normalizarNivelRisco(item.nivel, 'r1') === todos[indice - 1]) : null;
    const maximo = limite && Number.isFinite(Number(limite.max)) ? Number(limite.max) : null;
    const minimo = indice === 0 ? 0 : anterior && Number.isFinite(Number(anterior.max)) ? Number(anterior.max) : null;
    const faixa = maximo === null || minimo === null ? null
      : codigo === 'r4' ? `acima de ${formatarPontuacaoRisco(minimo)}`
      : `${formatarPontuacaoRisco(minimo)} a ${formatarPontuacaoRisco(maximo)}`;
    return { codigo, faixa };
  });
  const currentAcknowledgements = acknowledgementHistory.filter(item => item.document.status !== 'superseded');
  // O laudo técnico pode ser preparado como 'report' (tela de resultado) ou
  // como 'technical_report' (tela de laudo). A ciência do morador vale para
  // qualquer uma das duas versões — considerá-las separadas deixava a
  // ciência coletada invisível.
  const reportAcknowledgements = currentAcknowledgements.filter(
    item => item.document.documentType === 'report' || item.document.documentType === 'technical_report',
  );
  const activeReportAcknowledgement = reportAcknowledgements.find(item => item.event)
    ?? reportAcknowledgements[0] ?? null;
  const acknowledgementRequiresInspectionSync = !isolatedMode && !vistoria?.protocolo;
  const displayedEvidence = Array.from(new Set([
    vistoria?.foto_url,
    ...(vistoria?.fotosUrls ?? []),
  ].filter((value): value is string => Boolean(value))));

  // ── Resumo de andamento (QE + ciência) para a timeline ──
  const activeTermoAcknowledgement = currentAcknowledgements.find(
    item => item.document.documentType === 'interdiction_term',
  ) ?? null;

  const qeLinha: { icon: keyof typeof Feather.glyphMap; detail: string; tone: 'done' | 'pending' | 'warning' | 'muted' } = (() => {
    if (isolatedMode) return { icon: 'clock', detail: 'Não se aplica ao modo treinamento', tone: 'muted' };
    if (qeError) return { icon: 'alert-circle', detail: qeError, tone: 'warning' };
    if (qeLoading) return { icon: 'clock', detail: 'Verificando status da revisão…', tone: 'muted' };
    if (!qe) return { icon: 'help-circle', detail: 'Revisão ainda não localizada no servidor.', tone: 'muted' };
    if (qe.status === 'pendente') return { icon: 'clock', detail: 'Na fila do supervisor — não bloqueia seu trabalho', tone: 'pending' };
    if (qe.status === 'aprovada') return { icon: 'check-circle', detail: `Aprovada${qe.nota != null ? ` · nota ${qe.nota}/10` : ''}`, tone: 'done' };
    return { icon: 'rotate-ccw', detail: `Devolvida para correção${qe.ciclo > 1 ? ` · ciclo ${qe.ciclo}` : ''}`, tone: 'warning' };
  })();

  // Com a ciência desligada, só aparece onde já houve coleta.
  const mostrarCiencia = terms.acknowledgement_receipt.enabled || Boolean(activeReportAcknowledgement?.event);
  const cienciaStatus = activeReportAcknowledgement?.historyStatus ?? null;
  const cienciaLinha: { icon: keyof typeof Feather.glyphMap; detail: string; tone: 'done' | 'pending' | 'warning' | 'muted' } = (() => {
    if (acknowledgementRequiresInspectionSync) {
      return { icon: 'upload-cloud', detail: 'Sincronize a vistoria para liberar a coleta', tone: 'muted' };
    }
    if (!activeReportAcknowledgement) {
      return { icon: 'circle', detail: 'Disponível após gerar o laudo', tone: 'pending' };
    }
    if (cienciaStatus === 'confirmed') return { icon: 'check-circle', detail: 'Coletada e confirmada', tone: 'done' };
    if (cienciaStatus === 'refused') return { icon: 'check-circle', detail: 'Recusa registrada', tone: 'done' };
    if (cienciaStatus === 'unable_to_sign') return { icon: 'check-circle', detail: 'Impossibilidade registrada', tone: 'done' };
    if (cienciaStatus === 'pending_sync') return { icon: 'upload-cloud', detail: 'Coletada — aguardando sincronização', tone: 'pending' };
    if (cienciaStatus === 'sync_failed') return { icon: 'alert-circle', detail: 'Falha na sincronização — toque para revisar', tone: 'warning' };
    if (cienciaStatus === 'document_blocked') return { icon: 'alert-circle', detail: activeReportAcknowledgement.document.syncBlockCode ? documentBlockedMessage(activeReportAcknowledgement.document.syncBlockCode) : 'Documento bloqueado — a ciência está preservada no aparelho', tone: 'warning' };
    return { icon: 'circle', detail: 'Pendente — colete com o morador', tone: 'pending' };
  })();

  const cienciaBadge = !activeReportAcknowledgement
    ? undefined
    : cienciaStatus === 'confirmed'
      ? 'Coletada'
      : 'Pendente';
  const cienciaBadgeVariant = cienciaStatus === 'confirmed' ? 'success' as const : 'neutral' as const;

  const versaoAtual = activeReportAcknowledgement?.document.documentVersion ?? null;
  const laudoSubtitulo = vistoria?.laudo_gerado_em
    ? `Gerado ${formatarDataCurta(vistoria.laudo_gerado_em)} às ${formatarHora(vistoria.laudo_gerado_em)}${versaoAtual ? ` · versão ${versaoAtual}` : ''}`
    : 'Não gerado ainda — toque para ver as opções';

  // CPF mask
  const handleCpfChange = (t: string) => {
    const limpo = t.replace(/\D/g, '').substring(0, 11);
    let formatted = limpo;
    if (limpo.length > 9) formatted = `${limpo.slice(0, 3)}.${limpo.slice(3, 6)}.${limpo.slice(6, 9)}-${limpo.slice(9)}`;
    else if (limpo.length > 6) formatted = `${limpo.slice(0, 3)}.${limpo.slice(3, 6)}.${limpo.slice(6)}`;
    else if (limpo.length > 3) formatted = `${limpo.slice(0, 3)}.${limpo.slice(3)}`;
    setTermoForm(f => ({ ...f, cpfNotificado: formatted }));
  };

  // Phone mask
  const handlePhoneChange = (t: string) => {
    const limpo = t.replace(/\D/g, '').substring(0, 11);
    let formatted = limpo;
    if (limpo.length > 6) formatted = `(${limpo.slice(0, 2)}) ${limpo.slice(2, 7)}-${limpo.slice(7)}`;
    else if (limpo.length > 2) formatted = `(${limpo.slice(0, 2)}) ${limpo.slice(2)}`;
    setTermoForm(f => ({ ...f, telefone: formatted }));
  };

  // ── Opções do dropdown do laudo ──
  const laudoSheetOptions = (() => {
    const opts: {
      key: string;
      title: string;
      subtitle?: string;
      icon: React.ComponentProps<typeof Feather>['name'];
    }[] = [];
    if (!vistoria?.laudo_gerado_em) {
      opts.push({ key: 'gerar', title: 'Gerar PDF', subtitle: 'Escolher o modelo e assinar', icon: 'file-text' });
    } else {
      if (vistoria.laudo_url && !laudoExpirado()) {
        opts.push({ key: 'abrir', title: 'Abrir cópia salva', subtitle: `Gerada às ${formatarHora(vistoria.laudo_gerado_em)}`, icon: 'download' });
      }
      opts.push({ key: 'imprimir', title: 'Imprimir', subtitle: lastPdfUri ? 'Usa o arquivo gerado agora' : temPdfExistente() ? 'Usa a versão já gerada' : 'Gera e imprime', icon: 'printer' });
      opts.push({ key: 'compartilhar', title: 'Compartilhar', subtitle: 'WhatsApp, e-mail e outros', icon: 'share-2' });
      opts.push({ key: 'nova_versao', title: 'Gerar nova versão', subtitle: `Limite: 1 geração a cada ${PDF_COOLDOWN_MINUTES} min`, icon: 'refresh-cw' });
    }
    if (acknowledgementHistory.length > 0) {
      opts.push({ key: 'versoes', title: 'Histórico de versões', subtitle: `${acknowledgementHistory.length} versão(ões) registrada(s)`, icon: 'clock' });
    }
    // Modelo desligado: nada novo; a cópia já gerada continua acessível.
    return terms.inspection_report.enabled
      ? opts
      : opts.filter(opt => opt.key !== 'gerar' && opt.key !== 'nova_versao');
  })();

  const onLaudoSheetSelect = (key: string) => {
    setLaudoSheetVisible(false);
    if (key === 'gerar' || key === 'nova_versao') iniciarGeracaoLaudo();
    else if (key === 'abrir') abrirCopiaSalva();
    else if (key === 'imprimir') solicitarAssinaturaAgente('print');
    else if (key === 'compartilhar') solicitarAssinaturaAgente('share');
    else if (key === 'versoes') setVersionsSheetVisible(true);
  };

  // ── Opções do sheet de versões ──
  const versionsOptions = acknowledgementHistory.map(item => ({
    key: item.document.id,
    title: `Versão ${item.document.documentVersion} · ${item.document.documentType === 'interdiction_term' ? 'Termo de interdição' : item.document.documentType === 'technical_report' ? 'Laudo técnico' : 'Relatório técnico'}`,
    subtitle: `${formatarDataCurta(item.document.createdAtDevice)} às ${formatarHora(item.document.createdAtDevice)} · ${statusCienciaLabel(item.historyStatus)}`,
    icon: (item.document.status === 'superseded' ? 'archive' : 'file-text') as 'archive' | 'file-text',
    selected: item.document.status !== 'superseded',
  }));

  const onVersionSelect = (key: string) => {
    setVersionsSheetVisible(false);
    const item = acknowledgementHistory.find(h => h.document.id === key);
    if (item && item.document.status !== 'superseded') {
      router.push(`/(panel)/inspecoes/ciencia?documentId=${item.document.id}`);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader
        title="Classificação de risco"
        subtitle={protocolDisplay(vistoria?.protocolo).isOfficial ? protocolDisplay(vistoria?.protocolo).value : undefined}
        backLabel="Vistorias"
        onBack={() => safeBack(formalTrainingMode ? '/(panel)/treinamento' : '/(panel)/inspecoes')}
        style={{ paddingTop: insets.top + Spacing[2], minHeight: insets.top + 56 }}
      />

      <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}>
        {/* RESUMO — só o selo de risco mantém cor semântica; resto neutro */}
        <View style={styles.summaryCard}>
          {codigoRisco ? (
            <View style={styles.summaryTopRow}>
              <RiskBadge code={codigoRisco} size={56} />
              <View style={styles.rowCopy}>
                <Text style={[styles.summaryMeta, { color: theme.textSecondary }]}>{doVistoriador ? 'Classificação do vistoriador' : 'Calculado pelo formulário'}</Text>
                <Text style={[styles.summaryTitle, { color: theme.text }]}>{label}</Text>
              </View>
              {doVistoriador ? null : (
                <View style={styles.summaryPontos}>
                  <Text style={[TextStyles.title1, TabularNums, { color: theme.text }]}>{formatarPontuacaoRisco(vistoria?.pontuacaoTotal ?? 0)}</Text>
                  <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>pontos</Text>
                </View>
              )}
            </View>
          ) : (
            <View style={styles.summaryTopRow}>
              <Badge label={label} variant={riskVariant} showDot />
              <Text style={[styles.summaryPoints, { color: theme.textSecondary }]}>
                {doVistoriador ? 'Classificação do vistoriador' : `${formatarPontuacaoRisco(vistoria?.pontuacaoTotal ?? 0)} pontos`}
              </Text>
            </View>
          )}
          <Text style={[styles.summaryTitle, { color: theme.text }]}>Coleta concluída</Text>
          <Text style={[styles.summaryMeta, { color: theme.textSecondary }]}>
            {tecnicoNome || 'Agente responsável'}
            {' · '}
            {formatarDataCurta(vistoria?.dataVistoria ?? null)} às {formatarHora(vistoria?.dataVistoria ?? null)}
          </Text>
        </View>

        {codigoRisco ? (
          <InsetGroup header="Escala de risco">
            {escalaRisco.map(({ codigo, faixa }) => {
              const atual = codigo.toUpperCase() === codigoRisco;
              return (
                <React.Fragment key={codigo}>
                  <InsetRow
                    leading={<RiskBadge code={codigo.toUpperCase() as RiskCode} size={40} />}
                    title={`${codigo.toUpperCase()} · ${RISK_LABELS[codigo.toUpperCase() as RiskCode]}`}
                    subtitle={faixa || undefined}
                    trailing={atual ? <Badge label="Atual" variant="neutral" size="sm" /> : undefined}
                    chevron={false}
                  />
                  {atual && apresentacao.conduta ? (
                    <View style={[styles.condutaIndicada, { borderColor: theme.primary }]}>
                      <Text style={[styles.condutaTitle, { color: theme.primaryText }]}>Conduta indicada</Text>
                      <Text style={[styles.condutaText, { color: theme.text }]}>{apresentacao.conduta}</Text>
                    </View>
                  ) : null}
                </React.Fragment>
              );
            })}
          </InsetGroup>
        ) : null}
        <InsetGroup header="Endereço" separatorInset={58}>
          <InsetRow
            leading={<IconTile icon="map-pin" color="red" />}
            title={vistoria?.endereco || 'Endereço não informado'}
          />
          {typeof vistoria?.latitude === 'number' && typeof vistoria?.longitude === 'number' ? (
            <InsetRow
              leading={<IconTile icon="crosshair" color="teal" />}
              title="Coordenadas"
              value={`${vistoria.latitude.toFixed(5)}, ${vistoria.longitude.toFixed(5)}`}
            />
          ) : null}
        </InsetGroup>

        {/* ANDAMENTO — timeline do processo (QE é retroativa, nunca bloqueia) */}
        <InsetGroup header="Situação da vistoria" footer="Sincronização, revisão e ciência têm estados independentes" separatorInset={58}>
          <InsetRow
            leading={<IconTile icon="check" color="green" />}
            title="Coleta salva"
            subtitle="O protocolo identifica a vistoria; os anexos podem ter pendências."
          />

          <View>
            <InsetRow
              leading={<IconTile icon="upload-cloud" />}
              title="Sincronização e fotos"
              subtitle={isolatedMode ? 'Registro de treinamento neste aparelho' : mediaError
                ? 'Não foi possível conferir os anexos no servidor. Toque para tentar novamente.'
                : mediaStatus?.expected_count != null
                  ? `${mediaStatus.available_count} de ${mediaStatus.expected_count} fotos disponíveis${mediaStatus.pending_count ? ' — há anexos pendentes' : ''}`
                  : vistoria?.sincronizado === 0
                    ? 'Há dados ou anexos pendentes neste aparelho. Toque para sincronizar.'
                    : `Dados recebidos. ${mediaStatus?.available_count ?? displayedEvidence.length} fotos disponíveis; total esperado não informado.`}
              onPress={isolatedMode ? undefined : async () => {
                if (!isConnected) { Alert.alert('Sem conexão', 'As imagens locais serão enviadas quando houver conexão.'); return; }
                const syncResult = await forceSyncAll();
                await loadDados();
                setQeRefresh(value => value + 1);
                if (syncResult.falha > 0) Alert.alert('Sincronização pendente', 'Ainda há dados ou anexos neste aparelho aguardando envio. Confira o erro exibido nesta tela; os registros foram preservados.');
              }}
            />
            {vistoria?.erro_sync ? <Text style={[styles.rowNote, { color: theme.warningText }]}>{vistoria.erro_sync}</Text> : null}
            {mediaStatus?.waiver_reason ? <Text style={[styles.rowNote, { color: theme.warningText }]}>Dispensa registrada nesta versão das evidências: {mediaStatus.waiver_reason}</Text> : null}
            {!isolatedMode && canReviewInspectionQuality(profile?.role) && Boolean(mediaStatus?.pending_count) && !mediaStatus?.waiver_reason && mediaStatus?.revision != null ? <Button variant="ghost" label="Registrar dispensa motivada de evidências" disabled={!isConnected} onPress={() => setWaiverVisible(true)} style={styles.rowButton} /> : null}
          </View>

          <View>
            <InsetRow
              leading={<IconTile icon={qeLinha.icon} color={qeLinha.tone === 'done' ? 'green' : qeLinha.tone === 'warning' ? 'orange' : 'gray'} />}
              title="Revisão de qualidade"
              subtitle={qeLinha.detail}
            />
            {qe?.status === 'devolvida' && qe.parecer ? (
              <Text style={[styles.rowNote, { color: theme.warningText }]}>
                Parecer: {qe.parecer}
                {'\n'}O reenvio para nova revisão ainda não está disponível. Registre a correção nas fotos ou no relatório técnico e avise o supervisor.
              </Text>
            ) : null}
            {qeError ? <Button label="Tentar consultar novamente" variant="ghost" onPress={() => setQeRefresh(value => value + 1)} style={styles.rowButton} /> : null}
            {!isolatedMode && canReviewInspectionQuality(profile?.role) ? (
              <Button label="Abrir revisão de qualidade" variant="ghost" onPress={() => router.push('/(panel)/qe')} style={styles.rowButton} />
            ) : null}
          </View>

          {mostrarCiencia ? (
            <InsetRow
              leading={<IconTile icon={cienciaLinha.icon} color={cienciaLinha.tone === 'done' ? 'green' : cienciaLinha.tone === 'warning' ? 'orange' : 'gray'} />}
              title="Ciência do morador"
              subtitle={cienciaLinha.detail}
            />
          ) : null}
        </InsetGroup>

        {isAvaliacaoArvore && (
          <View style={[styles.condutaCard, { backgroundColor: theme[`risco${nivelToken}Light`], borderColor: theme[`risco${nivelToken}Text`] }]}>
            <Feather name={apresentacao.codigo === 'risco_iminente' ? 'alert-triangle' : 'clipboard'} size={20} color={theme[`risco${nivelToken}Text`]} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.condutaTitle, { color: theme.text }]}>Conduta metodológica</Text>
              <Text style={[styles.condutaText, { color: theme.text }]}>{apresentacao.conduta}</Text>
            </View>
          </View>
        )}

        {/* DOCUMENTOS — ações reunidas em dropdown (OptionSheet) */}
        <InsetGroup header="Documentos" footer="Gerar, abrir, imprimir ou compartilhar" separatorInset={58}>
          <TouchableOpacity
            style={styles.row}
            onPress={() => setLaudoSheetVisible(true)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Abrir opções do laudo técnico"
            disabled={gerando}
          >
            {gerando
              ? <View style={styles.rowSpinner}><ActivityIndicator size="small" color={theme.textSecondary} /></View>
              : <IconTile icon="file-text" />}
            <View style={styles.rowCopy}>
              <Text style={[styles.rowTitle, { color: theme.text }]}>Laudo técnico (PDF)</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textSecondary }]}>{laudoSubtitulo}</Text>
            </View>
            <Feather name="chevron-down" size={20} color={theme.textTertiary} />
          </TouchableOpacity>

          {mostrarCiencia ? (
            <InsetRow
              leading={<IconTile icon="check-square" />}
              title={documentsLoading ? 'Consultando documentos preservados…' : activeReportAcknowledgement ? 'Coletar ou consultar ciência do morador' : 'Ciência do morador — gerar documento primeiro'}
              subtitle={documentsError ? 'Falha ao consultar documentos no servidor. Toque para tentar novamente.' : cienciaLinha.detail}
              trailing={cienciaBadge ? <Badge label={cienciaBadge} variant={cienciaBadgeVariant} size="sm" /> : undefined}
              accessibilityHint={cienciaBadge ? `Situação: ${cienciaBadge}` : undefined}
              chevron
              onPress={abrirCiencia}
            />
          ) : null}

          {terms.interdiction_term.enabled && isAltoRisco && !isAvaliacaoArvore && (
            <InsetRow
              leading={<IconTile icon="alert-triangle" color="red" />}
              title="Termo de interdição"
              subtitle={`Documento oficial — ${label}`}
              onPress={() => setShowTermoModal(true)}
              disabled={gerando}
            />
          )}
        </InsetGroup>

        {/* REGISTRO */}
        <InsetGroup header="Registro" footer="Revisão, ciência e evidências" separatorInset={58}>
          <InsetRow
            leading={<IconTile icon="edit-3" />}
            title="Revisar relatório técnico"
            subtitle="Editar textos e personalizar o documento"
            onPress={() => router.push('/(panel)/inspecoes/relatorio')}
          />
          {activeTermoAcknowledgement && (
            <InsetRow
              leading={<IconTile icon="check-square" />}
              title={`Ciência do termo · versão ${activeTermoAcknowledgement.document.documentVersion}`}
              subtitle={statusCienciaLabel(activeTermoAcknowledgement.historyStatus)}
              onPress={() => router.push(`/(panel)/inspecoes/ciencia?documentId=${activeTermoAcknowledgement.document.id}`)}
            />
          )}
          {!formalTrainingMode && (
            <View>
              <InsetRow
                leading={<IconTile icon="camera" />}
                title="Evidências fotográficas"
                subtitle={displayedEvidence.length > 0
                  ? `${displayedEvidence.length} de 3 fotos registradas`
                  : 'Adicionar fotos que sustentem a avaliação'}
                onPress={() => router.push({ pathname: '/(panel)/inspecoes/foto', params: { id } })}
              />
              {displayedEvidence.length > 0 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.evidenceStrip}>
                  {displayedEvidence.map((uri, index) => (
                    <TouchableOpacity
                      key={`${uri}-${index}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Ampliar foto ${index + 1}`}
                      onPress={() => setFotoAmpliada(uri)}
                    >
                      <Image source={{ uri }} style={styles.evidenceThumb} resizeMode="cover" />
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
            </View>
          )}
        </InsetGroup>
      </ScrollView>

      <InspectionPhotoViewer key={fotoAmpliada ?? 'closed'} uri={fotoAmpliada} onClose={() => setFotoAmpliada(null)} />

      <Modal visible={waiverVisible} transparent animationType={reduzirMovimento ? 'fade' : 'slide'} onRequestClose={() => { if (!waiverSaving) setWaiverVisible(false); }}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.modalOverlay, { backgroundColor: theme.overlay }]}>
          <View style={[styles.modalCard, { backgroundColor: theme.surface, padding: Spacing[5], gap: Spacing[3] }]}>
            <Text style={{ color: theme.text, fontSize: FontSize.lg, fontWeight: '700' }}>Dispensar evidências pendentes</Text>
            <Text style={{ color: theme.textSecondary }}>O motivo e o responsável ficam registrados. As fotos não serão declaradas como recebidas. A dispensa vale somente para a versão atual das evidências.</Text>
            <TextInput accessibilityLabel="Motivo da dispensa" placeholder="Explique por que é possível emitir sem estas evidências" placeholderTextColor={theme.textSecondary} multiline maxLength={1000} editable={!waiverSaving} value={waiverReason} onChangeText={setWaiverReason} style={{ color: theme.text, borderWidth: 1, borderColor: theme.border, borderRadius: 12, minHeight: 100, padding: Spacing[3], textAlignVertical: 'top' }} />
            <Button label="Confirmar dispensa" loading={waiverSaving} disabled={waiverSaving || waiverReason.trim().length < 8} onPress={confirmMediaWaiver} />
            <Button variant="ghost" label="Cancelar" disabled={waiverSaving} onPress={() => setWaiverVisible(false)} />
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <View style={[styles.footer, { backgroundColor: theme.background, borderTopColor: theme.border, paddingBottom: Math.max(insets.bottom, Spacing[4]) }]}>
        <Button
          label="Concluir e voltar ao painel"
          onPress={() => router.replace(formalTrainingMode ? '/(panel)/treinamento' : '/(panel)/dashboard')}
          iconLeft={<Feather name="home" size={18} color={theme.onPrimary} />}
          fullWidth
        />
      </View>

      {/* Dropdown de ações do laudo */}
      <OptionSheet
        visible={laudoSheetVisible}
        title="Laudo técnico (PDF)"
        description={laudoSubtitulo}
        options={laudoSheetOptions}
        onSelect={onLaudoSheetSelect}
        onDismiss={() => setLaudoSheetVisible(false)}
      />

      {/* Escolha do modelo do relatório (persistida no aparelho) */}
      <OptionSheet
        visible={layoutSheetVisible}
        title="Modelo do relatório"
        description="Vale para este PDF; a escolha fica salva neste aparelho."
        options={LAUDO_LAYOUTS.map(l => ({
          key: l.id,
          title: l.titulo,
          subtitle: l.descricao,
          icon: 'layout' as const,
          selected: laudoLayout === l.id,
        }))}
        onSelect={key => escolherLayoutEGerar(key as LaudoLayout)}
        onDismiss={() => setLayoutSheetVisible(false)}
      />

      {/* Histórico de versões do documento */}
      <OptionSheet
        visible={versionsSheetVisible}
        title="Versões do documento"
        description="Cada geração com mudança de conteúdo cria uma versão; a ciência fica presa à versão coletada."
        options={versionsOptions}
        onSelect={onVersionSelect}
        onDismiss={() => setVersionsSheetVisible(false)}
      />

      <TermoInterdicaoModal
        riscoCodigo={codigoRisco} riscoLabel={label} endereco={vistoria?.endereco}
        visible={showTermoModal}
        form={termoForm}
        onField={(campo, valor) => { setTermoForm(f => ({ ...f, [campo]: valor })); if (campo === 'nomeNotificado') setTermoNomeErro(false); }}
        exigirCpf={exigirCpf}
        cpfErro={cpfErro}
        nomeErro={termoNomeErro}
        onCpfChange={t => { setCpfErro(undefined); handleCpfChange(t); }}
        onPhoneChange={handlePhoneChange}
        onClose={() => setShowTermoModal(false)}
        onConfirm={() => solicitarAssinaturaAgente('term')}
        protocolo={protocolDisplay(vistoria?.protocolo).value}
      />

      <Modal
        visible={showAgentSignatureModal}
        animationType={reduzirMovimento ? 'fade' : 'slide'}
        transparent
        onRequestClose={cancelarAssinaturaAgente}
      >
        <View style={[styles.modalOverlay, { backgroundColor: theme.overlay }]}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalKav}>
            <View style={[styles.signatureModalCard, { backgroundColor: theme.surfaceHighlight }]}>
              <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
                <View style={[styles.modalHeaderIcon, { backgroundColor: theme.secondary }]}>
                  <Feather name="edit-3" size={20} color={theme.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.modalTitle, { color: theme.text }]}>Assinatura do agente</Text>
                  <Text style={[styles.modalSubtitle, { color: theme.textSecondary }]}>Será incorporada à versão imutável do documento.</Text>
                </View>
                <TouchableOpacity onPress={cancelarAssinaturaAgente} style={styles.modalClose} accessibilityLabel="Fechar">
                  <Feather name="x" size={22} color={theme.textSecondary} />
                </TouchableOpacity>
              </View>
              <ScrollView style={styles.signatureScroll} contentContainerStyle={styles.signatureModalContent} scrollEnabled={!assinando} keyboardShouldPersistTaps="handled">
                <Text style={[styles.signatureNotice, { color: theme.textSecondary }]}>Assine como agente responsável pela vistoria antes de gerar, imprimir ou compartilhar.</Text>
                {vistoriaClassificadaPeloVistoriador(vistoria?.formularioId || formularioIdParam, vistoria?.calculoRisco) && (
                  <EscolhaFuncaoAssinante
                    funcao={funcaoAssinante}
                    onChange={setFuncaoAssinante}
                    assinanteNome={activeProfile?.name || ''}
                    respostasJson={vistoria?.respostasJson}
                    crea={creaAssinante}
                    onCreaChange={setCreaAssinante}
                  />
                )}
                {agentSignatureImage ? (
                  <View style={[styles.signatureImagePreview, { borderColor: theme.border, backgroundColor: theme.background }]}>
                    <Image source={{ uri: agentSignatureImage }} style={styles.signatureImage} resizeMode="contain" />
                  </View>
                ) : (
                  <SignaturePad
                    value={agentSignature}
                    onChange={(value) => {
                      if (value.length > 0) setAgentSignatureImage(null);
                      setAgentSignature(value);
                    }}
                    color={theme.text}
                    borderColor={theme.border}
                    backgroundColor={theme.background}
                    textColor={theme.textSecondary}
                    onInteractionChange={setAssinando}
                  />
                )}
                <View style={styles.signatureSourceActions}>
                  <TouchableOpacity
                    style={[styles.signatureSourceButton, { borderColor: theme.border }]}
                    onPress={() => void escolherAssinaturaDaGaleria()}
                  >
                    <Feather name="image" size={16} color={theme.primary} />
                    <Text style={[styles.signatureSourceText, { color: theme.primary }]}>Usar imagem da assinatura</Text>
                  </TouchableOpacity>
                  {agentSignatureImage && (
                    <TouchableOpacity
                      style={[styles.signatureSourceButton, { borderColor: theme.border }]}
                      onPress={() => setAgentSignatureImage(null)}
                    >
                      <Feather name="edit-3" size={16} color={theme.textSecondary} />
                      <Text style={[styles.signatureSourceText, { color: theme.textSecondary }]}>Assinar à mão</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </ScrollView>
              <View style={[styles.modalActions, { borderTopColor: theme.border }]}>
                <Button label="Cancelar" variant="ghost" onPress={cancelarAssinaturaAgente} style={{ flex: 1 }} />
                <Button label="Assinar e continuar" onPress={confirmarAssinaturaAgente} style={{ flex: 2 }} />
              </View>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  signatureScroll: { flexGrow: 0, flexShrink: 1 },
  container: { flex: 1 },
  scrollContent: { paddingVertical: 16, paddingBottom: 100, gap: 20 },
  summaryCard: { marginHorizontal: 16, gap: 6 },
  summaryPontos: { alignItems: 'flex-end' },
  summaryTopRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 },
  summaryPoints: { ...TextStyles.subhead, ...TabularNums },
  summaryTitle: { ...TextStyles.title2 },
  summaryAddress: { ...TextStyles.body },
  summaryMeta: { ...TextStyles.footnote },

  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10, minHeight: 60 },
  rowSpinner: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  rowCopy: { flex: 1, minWidth: 0 },
  rowTitle: { ...TextStyles.body },
  rowSubtitle: { ...TextStyles.subhead, marginTop: 1 },
  rowNote: { ...TextStyles.footnote, marginLeft: 58, marginRight: 16, marginBottom: 10 },
  rowButton: { marginHorizontal: 16, marginBottom: 10 },

  condutaCard: { flexDirection: 'row', gap: 12, padding: 16, marginHorizontal: 16, borderRadius: SpacingAlias.radiusLg, borderWidth: 1, alignItems: 'flex-start' },
  condutaIndicada: { marginHorizontal: 16, marginBottom: 12, padding: 12, borderWidth: 1.5, borderRadius: SpacingAlias.radiusMd },
  condutaTitle: { fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5 },
  condutaText: { fontSize: 13, lineHeight: 20 },

  evidenceStrip: { gap: 10, paddingHorizontal: 16, paddingBottom: 12 },
  evidenceThumb: { width: 92, height: 72, borderRadius: 12 },
  footer: { padding: 24, paddingBottom: 40, borderTopWidth: 1 },

  // Modal
  modalOverlay: { flex: 1, justifyContent: 'flex-end' },
  modalKav: { flex: 1, justifyContent: 'flex-end' },
  modalCard: {
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    maxHeight: '90%',
  },
  signatureModalCard: {
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    maxHeight: '94%',
  },
  modalHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 20, paddingTop: 24, paddingBottom: 16,
    borderBottomWidth: 1,
  },
  modalHeaderIcon: {
    width: 40, height: 40, borderRadius: 12,
    justifyContent: 'center', alignItems: 'center',
  },
  modalTitle: { fontSize: 18, fontWeight: '700' },
  modalSubtitle: { fontSize: 13, fontWeight: '500', marginTop: 2 },
  modalScroll: { paddingHorizontal: 20, paddingVertical: 16, paddingBottom: 10 },
  signatureModalContent: { padding: 20 },
  signatureNotice: { fontSize: 13, lineHeight: 19, marginBottom: 14 },
  signatureImagePreview: { height: 180, borderRadius: 14, borderWidth: 1, overflow: 'hidden', justifyContent: 'center' },
  signatureImage: { width: '100%', height: '100%' },
  signatureSourceActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  signatureSourceButton: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12 },
  signatureSourceText: { fontSize: 13, fontWeight: '700' },
  modalField: { marginTop: 12 },
  modalRow: { flexDirection: 'row', gap: 10 },
  modalActions: {
    flexDirection: 'row', gap: 12, padding: 20, paddingBottom: 36,
    borderTopWidth: 1,
  },
  modalClose: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  modalCancel: { flex: 1 },
  modalConfirm: { flex: 2 },
});
