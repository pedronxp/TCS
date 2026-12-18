import React, { useEffect, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  TextInput, ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Image,
  Modal, useWindowDimensions,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useTheme } from '../../../context/ThemeContext';
import { useReport } from '../../../context/ReportContext';
import {
  formatarPontuacaoRisco,
  normalizarNivelRisco,
  parseCalculoRiscoSnapshot,
  resolverApresentacaoRisco,
} from '../../../utils/riscoUtils';
import { parseProtocolo } from '../../../utils/uuid';
import { buildTermoInterdicaoHtml, buildLaudoHtml, LaudoData } from '../../../utils/laudoPdfBuilder';
import { comIdentidade } from '../../../utils/comIdentidade';
import { useDocumentTerms } from '../../../context/DocumentTermsContext';
import { dadosDoNotificado, erroDoCpf, MODELO_DESATIVADO } from '../../../utils/documentTerms';
import { buildShareMessage } from '../../../utils/shareUtils';
import { useAuth } from '../../../context/AuthContext';
import { useConnectivity } from '../../../context/ConnectivityContext';
import { useTraining } from '../../../context/TrainingContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../../../utils/supabase';
import { notificarDocumentoGerado } from '../../../services/NotificationService';
import { allowPdfGeneration, findPreservedDocument, issueDocument, preservedPdfUri, withDocumentLock } from '../../../services/InspectionDocumentService';
import { syncPendentes } from '../../../services/SyncService';
import { salvarTecnico } from '../../../services/InspectionTechnicianService';
import { documentReleaseMessage, resolveDocumentRelease } from '../../../services/DocumentReleaseWorkflow';
import { DOCUMENT_TEMPLATE_VERSIONS, GeneratedDocumentType, isAcknowledgementEnabled } from '../../../types/documentAcknowledgement';
import { vistoriaClassificadaPeloVistoriador,
  ASSETS,
  getObservacaoCondicionalRiscoKey,
  getPerguntaIdFromObservacaoCondicionalRiscoKey,
} from '../../../utils/formulariosAssets';
import { safeBack } from '../../../utils/navigationUtils';
import { AppHeader, Badge, Button, EmptyState, FormField, FormSheet, IconTile, InsetGroup, InsetRow, RiskBadge, StateBanner, type RiskCode } from '../../../components/ui';
import { Spacing, SpacingAlias } from '../../../constants/Spacing';
import { TabularNums, TextStyles } from '../../../constants/Typography';
import { protocolDisplay } from '../../../utils/protocoloDisplay';
import { TermoInterdicaoModal } from '../../../components/TermoInterdicaoModal';
import { useReducedMotion } from '../../../components/ui/useReducedMotion';
import { textoDaSelecaoMultipla } from '../../../utils/respostaMultipla';
import { referenciaDoLocal } from '../../../utils/localVistoria';

// ─── Form JSONs (require() deve ser estático no RN) ───────────────────────────
const FORM_JSONS: Record<string, any> = {
  ...ASSETS,
};

// ─── Tipos ────────────────────────────────────────────────────────────────────
interface ItemResolvido {
  perguntaId: string;
  pergunta: string;
  resposta: string;
  tipo: string;
  pesoRisco: number;
  observacao?: string;
}

interface GrupoResolvido {
  grupo: string;
  faseId: string;
  peso?: number;
  itens: ItemResolvido[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Resolve IDs de respostas em textos legíveis, agrupados por fase */
function resolverRespostas(formularioId: string, respostas: Record<string, string>, calculoRisco?: unknown): GrupoResolvido[] {
  const calculo = parseCalculoRiscoSnapshot(calculoRisco);
  const itensPorPerguntaId = new Map((calculo?.itens || []).map(item => [item.perguntaId, item]));

  // Formulários publicados no servidor usam UUID; o código de sistema vem no
  // snapshot do cálculo e permite reencontrar o modelo nativo equivalente.
  const form = FORM_JSONS[formularioId]
    || (calculo?.formularioSystemCode ? FORM_JSONS[calculo.formularioSystemCode] : undefined);
  if (!form) {
    const grupos = new Map<string, GrupoResolvido>();
    if (calculo?.itens?.length) {
      for (const item of calculo.itens) {
        const faseId = item.faseId || item.grupo || 'snapshot';
        const grupo = item.grupo || 'Itens avaliados';
        if (!grupos.has(faseId)) grupos.set(faseId, { grupo, faseId, itens: [] });
        grupos.get(faseId)!.itens.push({
          perguntaId: item.perguntaId,
          pergunta: item.pergunta,
          resposta: item.resposta,
          tipo: 'cards',
          pesoRisco: item.pesoRisco,
          observacao: item.observacao,
        });
      }
    }

    // Respostas em texto (justificativas, observações) não entram no snapshot
    // de pontuação — sem esta etapa elas sumiriam do relatório.
    const jaResolvidas = new Set(Array.from(grupos.values()).flatMap(g => g.itens.map(i => i.perguntaId)));
    const livres = Object.entries(respostas)
      .filter(([k]) => !jaResolvidas.has(k))
      .filter(([k]) => !getPerguntaIdFromObservacaoCondicionalRiscoKey(k))
      .filter(([, v]) => String(v ?? '').trim())
      .map(([k, v]) => ({ perguntaId: k, pergunta: k, resposta: String(v), tipo: 'texto', pesoRisco: 0 }));
    if (livres.length) {
      grupos.set('respostas_livres', { grupo: 'Respostas registradas', faseId: 'respostas_livres', itens: livres });
    }

    return Array.from(grupos.values());
  }

  const grupos: GrupoResolvido[] = [];
  for (const fase of form.fases || []) {
    const itens: ItemResolvido[] = [];
    for (const p of fase.perguntas || []) {
      if (p.tipo === 'foto') continue;
      const raw = respostas[p.id];
      const itemCalculado = itensPorPerguntaId.get(p.id);
      if ((raw === undefined || raw === null || raw === '') && !itemCalculado) continue;

      let respostaTexto = itemCalculado?.resposta ?? raw;
      let pesoRisco = itemCalculado?.pesoRisco ?? 0;
      if (!itemCalculado && (p.tipo === 'cards' || p.tipo === 'multipla_escolha')) {
        const op = (p.opcoes || []).find((o: any) => o.id === raw);
        if (op) { respostaTexto = op.texto; pesoRisco = op.pesoRisco ?? 0; }
        if (p.multiplaSelecao) respostaTexto = textoDaSelecaoMultipla(raw, p.opcoes || []);
      } else if (!itemCalculado && p.unidade && p.tipoEntrada === 'numero_decimal') {
        respostaTexto = `${respostaTexto} ${p.unidade}`;
      }

      const observacaoKey = getObservacaoCondicionalRiscoKey(p.id);
      const observacao = itemCalculado?.observacao || respostas[observacaoKey]?.trim() || undefined;
      itens.push({ perguntaId: p.id, pergunta: p.texto, resposta: respostaTexto, tipo: p.tipo, pesoRisco, observacao: observacao || undefined });
    }
    if (itens.length) grupos.push({ grupo: fase.titulo, faseId: fase.id, peso: fase.peso, itens });
  }
  return grupos;
}

/** Cor do indicador por pesoRisco: preenchimento para o ponto, tinta legível para o texto. */
function pesoColor(p: number, theme: ReturnType<typeof useTheme>['theme']) {
  if (p === 0) return { fill: theme.success, ink: theme.successText, soft: theme.successLight };
  if (p <= 0.6) return { fill: theme.warning, ink: theme.warningText, soft: theme.warningLight };
  return { fill: theme.error, ink: theme.errorText, soft: theme.errorLight };
}

/** Formata data ISO em pt-BR */
function fmtData(iso: string | null | undefined) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

/** Texto de observações que está dentro de uma versão já gerada. */
function observacoesDaVersao(snapshot: string): string {
  try { return String(JSON.parse(snapshot)?.payload?.observacoesTecnicas ?? '').trim(); } catch { return ''; }
}

// ─── Tela principal ───────────────────────────────────────────────────────────
export default function RelatorioScreen() {
  const { theme } = useTheme();
  const reduzirMovimento = useReducedMotion();
  const { width: larguraTela } = useWindowDimensions();
  const telaCompacta = larguraTela <= 430;
  const insets = useSafeAreaInsets();
  const { draft, updateField } = useReport();
  const { profile } = useAuth();
  const { isOnlineReal } = useConnectivity();
  const { isExpired, exit, revalidate, trainingProfile } = useTraining();
  const [gerando, setGerando] = useState(false);
  const [docTracking, setDocTracking] = useState<{
    relatorio_gerado_em?: string | null;
    termo_gerado_em?: string | null;
  }>({});
  const isTrainingReport = !!draft?.modoTreinamento;

  useEffect(() => {
    let alive = true;
    setDocTracking({});
    if (!draft?.vistoriaId || draft.modoTreinamento) {
      return () => { alive = false; };
    }
    supabase
      .from('vistorias')
      .select('relatorio_gerado_em, termo_gerado_em')
      .eq('id', draft.vistoriaId)
      .single()
      .then(({ data }) => { if (alive && data) setDocTracking(data); });
    return () => { alive = false; };
  }, [draft?.vistoriaId, draft?.modoTreinamento]);

  // Resolve respostas em textos legíveis agrupados por fase
  const grupos = useMemo<GrupoResolvido[]>(() => {
    if (!draft) return [];
    return resolverRespostas(draft.formularioId, draft.respostas || {}, draft.calculoRisco);
  }, [draft?.formularioId, draft?.respostas, draft?.calculoRisco]);

  const totalRespondidas = useMemo(() => grupos.reduce((acc, g) => acc + g.itens.length, 0), [grupos]);

  const [showTermoModal, setShowTermoModal] = useState(false);
  type CampoEditavel = 'condutaRecomendada' | 'observacoesTecnicas' | 'agenteNome' | 'cargo';
  const [edicao, setEdicao] = useState<{ campo: CampoEditavel; titulo: string; texto: string; multiline: boolean; dica: string } | null>(null);
  const abrirEdicao = (campo: CampoEditavel, titulo: string, multiline: boolean, dica: string) =>
    setEdicao({ campo, titulo, texto: String(draft?.[campo] ?? ''), multiline, dica });
  /** Nome e cargo valem para todos os documentos da vistoria, no app e no site. */
  const concluirEdicao = async () => {
    if (!edicao || !draft) return;
    const { campo, texto } = edicao;
    const anterior = draft[campo];
    setEdicao(null);
    updateField(campo, texto);
    if (isTrainingReport || !draft.vistoriaId || (campo !== 'agenteNome' && campo !== 'cargo') || texto === anterior) return;
    const resultado = await salvarTecnico(draft.vistoriaId, {
      nome: campo === 'agenteNome' ? texto : draft.agenteNome,
      cargo: campo === 'cargo' ? texto : draft.cargo,
    }).catch(() => 'recusado' as const);
    if (resultado === 'recusado') {
      updateField(campo, anterior);
      Alert.alert('Alteração não salva', 'O nome anterior foi mantido. Confira o nome (de 3 a 120 letras). Só quem fez a vistoria ou a gestão da organização pode trocar o técnico.');
      return;
    }
    Alert.alert(
      resultado === 'salvo' ? 'Técnico atualizado' : 'Técnico salvo no aparelho',
      `${resultado === 'salvo' ? 'O app e o site passam a usar este nome e cargo.' : 'Sem resposta do servidor. O site passa a usar este nome e cargo na próxima sincronização.'} Documentos já gerados não mudam: gere de novo.`,
    );
  };
  const terms = useDocumentTerms();
  const exigirCpf = terms.interdiction_term.requireCpf;
  const [cpfErro, setCpfErro] = useState<string>();
  const [termoForm, setTermoForm] = useState({
    nomeNotificado: '',
    cpfNotificado: '',
    enderecoRua: '',
    enderecoNumero: '',
    complemento: '',
    bairro: '',
    cidade: '',
    telefone: '',
  });

  const ensureTrainingActionsAllowed = async () => {
    if (!isTrainingReport) return true;
    if (!isExpired() && await revalidate()) return true;
    await exit();
    Alert.alert('Treinamento encerrado', 'O prazo desta turma terminou. O acesso ao modo treinamento foi bloqueado.');
    router.replace('/(auth)/treinamento');
    return false;
  };

  const prepararCiencia = async (
    documentType: GeneratedDocumentType,
    payload: object,
    html: string,
    pdfUri: string,
  ) => {
    const autor = (isTrainingReport ? trainingProfile?.uid : undefined) ?? profile?.uid;
    if (
      !draft?.vistoriaId
      || !autor
      || !isAcknowledgementEnabled(documentType, profile?.organizationId, isTrainingReport)
    ) {
      return { documentId: null, enabled: false, errorMessage: null, cancelled: false };
    }
    try {
      const document = await issueDocument({
        vistoriaId: draft.vistoriaId,
        documentType,
        templateVersion: DOCUMENT_TEMPLATE_VERSIONS[documentType],
        payload,
        pdfUri,
        previewHtml: html,
        createdBy: autor,
        // Sem isto o documento de treino entrava na fila de envio como se fosse oficial.
        trainingMode: isTrainingReport,
      });
      if (!document) return { documentId: null, enabled: true, errorMessage: null, cancelled: true };
      if (!isTrainingReport) void syncPendentes().catch(() => null);
      return { documentId: document.id, enabled: true, errorMessage: null, cancelled: false };
    } catch (error) {
      return {
        documentId: null,
        enabled: true,
        errorMessage: error instanceof Error ? error.message : String(error),
        cancelled: false,
      };
    }
  };

  const liberarDocumento = async (
    result: Awaited<ReturnType<typeof prepararCiencia>>,
    titulo: string,
    liberarSemCiencia: () => Promise<unknown>,
  ) => {
    const decision = resolveDocumentRelease(result);
    // Ciência desligada: o documento continua preservado, só não é cobrada.
    if (decision === 'share' || (decision === 'collect_acknowledgement' && !terms.acknowledgement_receipt.enabled)) {
      await liberarSemCiencia();
      return;
    }
    const copy = documentReleaseMessage(result, titulo);
    if (decision === 'collect_acknowledgement' && result.documentId) {
      Alert.alert(copy.title, copy.message, [
        { text: 'Depois', style: 'cancel' },
        { text: 'Coletar ciência', onPress: () => router.push(`/(panel)/inspecoes/ciencia?documentId=${result.documentId}`) },
      ]);
      return;
    }
    Alert.alert(copy.title, `${copy.message}\n\nDetalhe: ${result.errorMessage || 'erro desconhecido'}`);
  };

  const abrirModalTermo = async () => {
    if (!(await ensureTrainingActionsAllowed())) return;

    const abrir = () => {
      const r = draft?.respostas || {};
      setTermoForm({
        nomeNotificado: r['Responsável'] || r['Nome do Responsável'] || '',
        cpfNotificado: r['CPF do Responsável'] || r['CPF'] || '',
        enderecoRua: referenciaDoLocal(r) ? '' : draft?.endereco || '',
        enderecoNumero: r['Número'] || '',
        bairro: r['Bairro'] || '',
        cidade: draft?.municipio || '',
        complemento: r['Complemento'] || referenciaDoLocal(r),
        telefone: r['Telefone de Contato'] || r['Telefone'] || '',
      });
      setShowTermoModal(true);
    };

    if (!isTrainingReport && docTracking.termo_gerado_em) {
      Alert.alert(
        'Termo já gerado',
        `O Termo de Interdição foi gerado em ${fmtData(docTracking.termo_gerado_em)}.\nDeseja gerar um novo documento?`,
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Gerar novamente', onPress: abrir },
        ],
      );
      return;
    }
    abrir();
  };

  if (!draft) {
    return (
      <View style={[s.container, { backgroundColor: theme.background, justifyContent: 'center', alignItems: 'center' }]}>
        <EmptyState
          icon="file-text"
          title="Nenhum relatório ativo"
          description="Conclua uma vistoria para gerar o relatório técnico."
          actionLabel="Voltar às vistorias"
          onAction={() => safeBack('/(panel)/inspecoes')}
        />
      </View>
    );
  }

  const apresentacao = resolverApresentacaoRisco({
    formularioId: draft.formularioId,
    pontuacao: draft.pontuacaoTotal,
    nivelRisco: draft.nivelRisco,
    calculoRisco: draft.calculoRisco,
  });
  const label = apresentacao.label;
  const isAvaliacaoArvore = draft.formularioId === 'avaliacao_arvore_cbmmg_v1';
  const doVistoriador = vistoriaClassificadaPeloVistoriador(draft.formularioId, draft.calculoRisco);
  const formularioLabel = isAvaliacaoArvore
    ? 'Avaliação de Árvore de Risco'
    : String((ASSETS as Record<string, any>)[draft.formularioId]?.titulo ?? '');
  const proto = parseProtocolo(draft.protocolo);
  // Risco oficial usa o selo do kit; a árvore (CBMMG) mantém o próprio rótulo, sem R1–R4.
  const codigoRisco = isAvaliacaoArvore
    ? null
    : normalizarNivelRisco(draft.nivelRisco, 'r1').toUpperCase() as RiskCode;

  const exportarPDF = async () => {
    if (!(await ensureTrainingActionsAllowed())) return;

    if (!isTrainingReport && docTracking.relatorio_gerado_em) {
      Alert.alert(
        'Relatório já gerado',
        `Este relatório foi gerado em ${fmtData(docTracking.relatorio_gerado_em)}.\nGerar novamente cria outra versão. As anteriores não mudam.`,
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Gerar novamente', onPress: executarExportarPDF },
        ],
      );
      return;
    }
    await executarExportarPDF();
  };

  const podeEmitir = async () => isTrainingReport || allowPdfGeneration(isOnlineReal);

  const registrarRelatorioGerado = () => {
    if (isTrainingReport || !draft.vistoriaId) return;
    void supabase.rpc('mark_inspection_document_generated', {
      p_inspection_id: draft.vistoriaId,
      p_document_type: 'relatorio',
    }).then(() => {});
    setDocTracking(t => ({ ...t, relatorio_gerado_em: new Date().toISOString() }));
    notificarDocumentoGerado('relatorio', draft.endereco || '').catch(() => null);
  };

  const executarExportarPDF = async () => {
    await withDocumentLock(draft.vistoriaId, emitirPdf);
  };

  const emitirPdf = async () => {
    if (!terms.inspection_report.enabled) {
      Alert.alert('Modelo desativado', MODELO_DESATIVADO);
      return;
    }
    if (!(await ensureTrainingActionsAllowed()) || !(await podeEmitir())) return;

    setGerando(true);
    try {
      const dados: LaudoData = {
        documentStatus: 'preliminary',
        id: draft.vistoriaId,
        protocolo: draft.protocolo,
        nivelRisco: draft.nivelRisco,
        pontuacaoTotal: draft.pontuacaoTotal,
        endereco: draft.endereco,
        municipio: draft.municipio,
        dataVistoria: draft.dataVistoria,
        agenteNome: draft.agenteNome,
        formularioId: draft.formularioId,
        respostasJson: JSON.stringify(draft.respostas || {}),
        calculoRisco: draft.calculoRisco ?? null,
        condutaRecomendada: draft.condutaRecomendada,
        observacoesTecnicas: draft.observacoesTecnicas,
        cargo: draft.cargo,
        latitude: draft.latitude,
        longitude: draft.longitude,
        foto_url: draft.foto_url ?? null,
        fotosUrls: draft.fotosUrls ?? (draft.foto_url ? [draft.foto_url] : null),
        responsavelNome: draft.responsavelNome || (draft.respostas || {})['Responsável'] || (draft.respostas || {})['Nome do Responsável'],
        bairro: (draft.respostas || {})['Bairro'],
        modoTreinamento: isTrainingReport,
      };
      const html = await buildLaudoHtml(await comIdentidade(dados));
      const { uri } = await Print.printToFileAsync({ html, base64: false });
      const acknowledgementDocument = await prepararCiencia('report', dados, html, uri);
      if (acknowledgementDocument.cancelled) return;
      const protocolo = draft.protocolo || '';
      registrarRelatorioGerado();
      await liberarDocumento(acknowledgementDocument, 'Relatório', async () => {
        const ok = await Sharing.isAvailableAsync();
        if (ok) {
          await Sharing.shareAsync(uri, {
            mimeType: 'application/pdf',
            dialogTitle: protocolo ? `TCS — ${protocolo}` : 'TCS — Relatório de Risco',
            UTI: 'com.adobe.pdf',
          });
        } else {
          const { Share } = require('react-native');
          const mensagem = buildShareMessage({
            protocolo,
            endereco: draft.endereco || 'Endereço não informado',
            municipio: draft.municipio || '',
            nivelRisco: draft.nivelRisco || 'r1',
            formularioId: draft.formularioId,
            formularioTitulo: isAvaliacaoArvore ? 'Avaliação de Árvore de Risco' : undefined,
            pontuacaoTotal: draft.pontuacaoTotal,
            calculoRisco: draft.calculoRisco,
            agenteNome: draft.agenteNome || profile?.name || 'Agente',
            dataVistoria: draft.dataVistoria || new Date().toISOString(),
          });
          await Share.share({ message: mensagem, title: 'TCS — Relatório de Risco' });
        }
      });
    } catch {
      Alert.alert('Erro', 'Não foi possível gerar o PDF.');
    } finally {
      setGerando(false);
    }
  };

  const gerarTermoInterdicao = async () => {
    await withDocumentLock(draft.vistoriaId, emitirTermo);
  };

  const emitirTermo = async () => {
    if (!(await ensureTrainingActionsAllowed())) return;

    if (!termoForm.nomeNotificado.trim()) {
      Alert.alert('Campo obrigatório', 'Preencha o nome do notificado.');
      return;
    }
    const erroCpf = erroDoCpf(termoForm.cpfNotificado, exigirCpf);
    setCpfErro(erroCpf);
    if (erroCpf || !terms.interdiction_term.enabled) return;
    if (!(await podeEmitir())) return;
    setGerando(true);
    setShowTermoModal(false);
    try {
      const laudoData: LaudoData = {
        id: draft.vistoriaId || '',
        protocolo: draft.protocolo,
        dataVistoria: draft.dataVistoria || new Date().toISOString(),
        municipio: draft.municipio || '—',
        agenteNome: draft.agenteNome || '—',
        cargo: draft.cargo,
        nivelRisco: draft.nivelRisco || 'r1',
        pontuacaoTotal: draft.pontuacaoTotal || 0,
        endereco: draft.endereco || '—',
        modoTreinamento: isTrainingReport,
      };

      const notificado = dadosDoNotificado(termoForm, exigirCpf);
      const html = buildTermoInterdicaoHtml(laudoData, notificado);

      const { uri } = await Print.printToFileAsync({ html, base64: false });
      const acknowledgementDocument = await prepararCiencia(
        'interdiction_term',
        { ...laudoData, notified: notificado },
        html,
        uri,
      );
      if (acknowledgementDocument.cancelled) return;
      // Registrar geração
      if (!isTrainingReport && draft?.vistoriaId) {
        const agora = new Date().toISOString();
        supabase.rpc('mark_inspection_document_generated', {
          p_inspection_id: draft.vistoriaId,
          p_document_type: 'termo',
        }).then(() => {});
        setDocTracking(t => ({ ...t, termo_gerado_em: agora }));
        notificarDocumentoGerado('termo', draft?.endereco || '').catch(() => null);
      }
      await liberarDocumento(acknowledgementDocument, 'Termo', async () => {
        const ok = await Sharing.isAvailableAsync();
        if (ok) {
          await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Termo de Interdição', UTI: 'com.adobe.pdf' });
        } else {
          Alert.alert('PDF Gerado', `Salvo em:\n${uri}`);
        }
      });
    } catch {
      Alert.alert('Erro', 'Não foi possível gerar o Termo de Interdição.');
    } finally {
      setGerando(false);
    }
  };

  const handleCpfChange = (t: string) => {
    const limpo = t.replace(/\D/g, '').substring(0, 11);
    let formatted = limpo;
    if (limpo.length > 9) formatted = `${limpo.slice(0, 3)}.${limpo.slice(3, 6)}.${limpo.slice(6, 9)}-${limpo.slice(9)}`;
    else if (limpo.length > 6) formatted = `${limpo.slice(0, 3)}.${limpo.slice(3, 6)}.${limpo.slice(6)}`;
    else if (limpo.length > 3) formatted = `${limpo.slice(0, 3)}.${limpo.slice(3)}`;
    setTermoForm(f => ({ ...f, cpfNotificado: formatted }));
  };

  const handlePhoneChange = (t: string) => {
    const limpo = t.replace(/\D/g, '').substring(0, 11);
    let formatted = limpo;
    if (limpo.length > 6) formatted = `(${limpo.slice(0, 2)}) ${limpo.slice(2, 7)}-${limpo.slice(7)}`;
    else if (limpo.length > 2) formatted = `(${limpo.slice(0, 2)}) ${limpo.slice(2)}`;
    setTermoForm(f => ({ ...f, telefone: formatted }));
  };

  const imprimir = () => {
    const preservado = findPreservedDocument(draft.vistoriaId);
    const observacoes = String(draft.observacoesTecnicas ?? '').trim();
    // O PDF guardado não muda: sem avisar, a impressão saía sem o texto que o agente acabou de escrever.
    if (preservado && observacoes && observacoes !== observacoesDaVersao(preservado.contentSnapshot) && terms.inspection_report.enabled) {
      Alert.alert(
        'As observações mudaram',
        'O relatório já gerado não tem o texto atual das observações. Qual você quer imprimir?',
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'O já gerado', onPress: () => { void executarImpressao(false); } },
          { text: 'Gerar com o texto atual', onPress: () => { void executarImpressao(true); } },
        ],
      );
      return;
    }
    void executarImpressao(false);
  };

  const executarImpressao = (novaVersao: boolean) => withDocumentLock(draft.vistoriaId, () => emitirImpressao(novaVersao));

  const emitirImpressao = async (novaVersao: boolean) => {
    if (!(await ensureTrainingActionsAllowed())) return;

    setGerando(true);
    try {
      // Havendo versão preservada, imprime exatamente ela, sem criar outra.
      const preservado = novaVersao ? null : findPreservedDocument(draft.vistoriaId);
      if (preservado) {
        const existente = await preservedPdfUri(preservado);
        if (existente) await Print.printAsync({ uri: existente });
        else Alert.alert('Documento indisponível agora', 'Não foi possível abrir a versão já gerada. Confira a conexão; nenhuma versão nova foi criada.');
        return;
      }
      if (!terms.inspection_report.enabled) {
        Alert.alert('Modelo desativado', MODELO_DESATIVADO);
        return;
      }
      if (!(await podeEmitir())) return;
      const dados: LaudoData = {
        documentStatus: 'preliminary',
        id: draft.vistoriaId,
        protocolo: draft.protocolo,
        nivelRisco: draft.nivelRisco,
        pontuacaoTotal: draft.pontuacaoTotal,
        endereco: draft.endereco,
        municipio: draft.municipio,
        dataVistoria: draft.dataVistoria,
        agenteNome: draft.agenteNome,
        formularioId: draft.formularioId,
        respostasJson: JSON.stringify(draft.respostas || {}),
        calculoRisco: draft.calculoRisco ?? null,
        condutaRecomendada: draft.condutaRecomendada,
        observacoesTecnicas: draft.observacoesTecnicas,
        cargo: draft.cargo,
        latitude: draft.latitude,
        longitude: draft.longitude,
        foto_url: draft.foto_url ?? null,
        fotosUrls: draft.fotosUrls ?? (draft.foto_url ? [draft.foto_url] : null),
        responsavelNome: draft.responsavelNome || (draft.respostas || {})['Responsável'] || (draft.respostas || {})['Nome do Responsável'],
        bairro: (draft.respostas || {})['Bairro'],
        modoTreinamento: isTrainingReport,
      };

      const html = await buildLaudoHtml(await comIdentidade(dados));
      const { uri } = await Print.printToFileAsync({ html, base64: false });
      const acknowledgementDocument = await prepararCiencia('report', dados, html, uri);
      if (acknowledgementDocument.cancelled) return;
      registrarRelatorioGerado();
      await liberarDocumento(acknowledgementDocument, 'Relatório', () => Print.printAsync({ uri }));
    } catch {
      Alert.alert('Erro', 'Não foi possível abrir a impressão.');
    } finally {
      setGerando(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[s.container, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View>
        <AppHeader
          title="Relatório técnico"
          subtitle={protocolDisplay(draft.protocolo).value}
          backLabel="Vistoria"
          onBack={() => safeBack(isTrainingReport ? '/(panel)/treinamento' : '/(panel)/inspecoes')}
          actionIcon={terms.inspection_report.enabled ? 'share-2' : undefined}
          actionLabel="Compartilhar relatório"
          onAction={terms.inspection_report.enabled && !gerando ? exportarPDF : undefined}
          style={{ paddingTop: insets.top + Spacing[2], minHeight: insets.top + 56 }}
        />
      </View>

      <ScrollView contentContainerStyle={[s.scroll, telaCompacta && s.scrollCompacto]} keyboardShouldPersistTaps="handled">

        {/* ── Identificação e risco ─────────────────────────────────────── */}
        <View style={s.hero}>
          <View style={s.riskRow}>
            {codigoRisco && <RiskBadge code={codigoRisco} size={56} />}
            <View style={s.flex}>
              <Text style={[s.riskCaption, { color: theme.textSecondary }]}>{isAvaliacaoArvore ? 'RESULTADO DA AVALIAÇÃO' : doVistoriador ? 'CLASSIFICAÇÃO DO VISTORIADOR' : 'NÍVEL DE RISCO'}</Text>
              <Text style={[s.riskLabel, { color: theme.text }]}>{label}</Text>
              {totalRespondidas > 0 ? (
                <Text style={[s.riskPoints, { color: theme.textSecondary }]}>
                  {`${totalRespondidas} ${totalRespondidas === 1 ? 'pergunta' : 'perguntas'}${grupos.length > 0 ? ` · ${grupos.length} ${grupos.length === 1 ? 'etapa' : 'etapas'}` : ''}`}
                </Text>
              ) : null}
            </View>
            {doVistoriador ? null : <Text style={[s.riskScore, TabularNums, { color: theme.text }]}>{formatarPontuacaoRisco(draft.pontuacaoTotal)}<Text style={s.riskScoreUnit}> pontos</Text></Text>}
          </View>
        </View>

        <InsetGroup header={proto ? 'Protocolo oficial' : 'Protocolo'}>
          {proto ? (
            <InfoItem label="Órgão" value={`${proto.prefix} · ${proto.cidade}`} theme={theme} />
          ) : (
            <InfoItem label="Protocolo" value={protocolDisplay(draft.protocolo).value} theme={theme} />
          )}
          {proto ? <InfoItem label="Código" value={`${proto.date} · ${proto.hash}`} theme={theme} /> : null}
        </InsetGroup>

        <InsetGroup header="Dados da vistoria">
          <InfoItem label="Endereço"   value={draft.endereco}    theme={theme} />
          <InfoItem label="Município"  value={draft.municipio}   theme={theme} />
          <InfoItem label="Solicitante" value={draft.responsavelNome || (draft.respostas || {})['Responsável'] || (draft.respostas || {})['Nome do Responsável'] || ''} theme={theme} />
          <InfoItem label="Data / Hora" value={(draft.dataVistoria ? fmtData(draft.dataVistoria) : '')} theme={theme} />
          <InfoItem label="Agente"     value={draft.agenteNome}  theme={theme} />
          <InfoItem label="Formulário" value={formularioLabel} theme={theme} />
        </InsetGroup>

        {/* ── Respostas agrupadas por fase ─────────────────────────────── */}
        {grupos.map(g => (
          <InsetGroup key={g.faseId} header={g.peso !== undefined ? `${g.grupo} · Peso ${g.peso}` : g.grupo}>
            {g.itens.map(item => {
              const tom = pesoColor(item.pesoRisco, theme);
              return (
                <View key={item.perguntaId} style={s.itemRow}>
                  {/* Indicador de severidade */}
                  <View style={[s.dot, { backgroundColor: doVistoriador ? theme.border : tom.fill }]} />
                  <View style={s.flex}>
                    <Text style={[s.itemPergunta, { color: theme.textSecondary }]}>{item.pergunta}</Text>
                    <Text style={[s.itemResposta, { color: theme.text }]}>{item.resposta}</Text>
                    {item.observacao && (
                      <View style={[s.itemObsBox, { backgroundColor: theme.iconBackground }]}>
                        <Text style={[s.itemObsLabel, { color: theme.textSecondary }]}>Observação do agente</Text>
                        <Text style={[s.itemObsText, { color: theme.text }]}>{item.observacao}</Text>
                      </View>
                    )}
                  </View>
                  {item.pesoRisco > 0 && !doVistoriador && (
                    <View style={[s.pesoBadge, { backgroundColor: tom.soft }]}>
                      <Text style={[s.pesoBadgeText, { color: tom.ink }]}>+{formatarPontuacaoRisco(item.pesoRisco)}</Text>
                    </View>
                  )}
                </View>
              );
            })}
          </InsetGroup>
        ))}

        {grupos.length === 0 && (
          <Text style={[s.emptyText, { color: theme.textSecondary }]}>
            Nenhuma resposta registrada.
          </Text>
        )}

        {/* Textos editáveis pelo agente: linhas com lápis que abrem a folha de edição */}
        <InsetGroup header="Conteúdo editável" footer="O que você edita aqui entra no PDF do relatório, inclusive nome e cargo na assinatura." separatorInset={16}>
          <InsetRow
            title="Conduta recomendada"
            subtitle={draft.condutaRecomendada || 'Toque para preencher'}
            subtitleLines={0}
            trailing={<Feather name="edit-2" size={16} color={theme.primaryText} />}
            chevron={false}
            onPress={() => abrirEdicao('condutaRecomendada', 'Conduta recomendada', true, 'Descreva a conduta recomendada...')}
          />
          <InsetRow
            title="Observações técnicas (opcional)"
            subtitle={draft.observacoesTecnicas || 'Toque para preencher'}
            subtitleLines={0}
            trailing={<Feather name="edit-2" size={16} color={theme.primaryText} />}
            chevron={false}
            onPress={() => abrirEdicao('observacoesTecnicas', 'Observações técnicas', true, 'Condições climáticas, acesso, particularidades do local...')}
          />
          <InsetRow
            title="Nome do técnico"
            subtitle={draft.agenteNome || 'Toque para preencher'}
            trailing={<Feather name="edit-2" size={16} color={theme.primaryText} />}
            chevron={false}
            onPress={() => abrirEdicao('agenteNome', 'Nome do técnico', false, '')}
          />
          <InsetRow
            title="Cargo / função"
            subtitle={draft.cargo || 'Ex: Agente de Defesa Civil'}
            trailing={<Feather name="edit-2" size={16} color={theme.primaryText} />}
            chevron={false}
            onPress={() => abrirEdicao('cargo', 'Cargo / função', false, 'Ex: Agente de Defesa Civil')}
          />
        </InsetGroup>

        {/* Documentos já gerados para esta vistoria */}
        {!isTrainingReport && (docTracking.relatorio_gerado_em || docTracking.termo_gerado_em) ? (
          <InsetGroup header="Documentos gerados" separatorInset={58}>
            {docTracking.relatorio_gerado_em ? (
              <InsetRow
                title="Relatório já gerado"
                subtitle={`${fmtData(docTracking.relatorio_gerado_em)}`}
                leading={<IconTile icon="file-text" color="green" />}
                trailing={<Badge label="Gerado" variant="success" size="sm" />}
                chevron={false}
              />
            ) : null}
            {docTracking.termo_gerado_em ? (
              <InsetRow
                title="Termo de Interdição já gerado"
                subtitle={`${fmtData(docTracking.termo_gerado_em)}`}
                leading={<IconTile icon="alert-octagon" color="red" />}
                trailing={<Badge label="Gerado" variant="warning" size="sm" />}
                chevron={false}
              />
            ) : null}
          </InsetGroup>
        ) : null}

        {!isTrainingReport ? (
          <StateBanner
            variant="info"
            title="Este PDF sai como preliminar"
            description="Sai sem assinatura. A versão final é assinada por quem fez a vistoria, em Resultado › Laudo técnico (PDF)."
          />
        ) : null}

        {/* ── Exportação: o botão principal fica fixo no rodapé; as demais ações, em lista ── */}
        <InsetGroup header="Exportar relatório" style={s.exportGroup}>
          {terms.interdiction_term.enabled && !isAvaliacaoArvore && (draft.nivelRisco === 'r3' || draft.nivelRisco === 'r4') ? (
            <InsetRow
              title={gerando ? 'Gerando...' : 'Gerar termo de interdição'}
              leading={<IconTile icon="alert-octagon" color="red" />}
              tone="danger"
              onPress={abrirModalTermo}
              disabled={gerando}
            />
          ) : null}
          {terms.inspection_report.enabled || findPreservedDocument(draft.vistoriaId) ? (
            <InsetRow
              title="Imprimir"
              leading={<IconTile icon="printer" color="gray" />}
              onPress={imprimir}
              disabled={gerando}
              accessibilityHint="Imprimir relatório"
            />
          ) : null}
          {terms.inspection_report.enabled ? (
            <InsetRow
              title="Compartilhar"
              leading={<IconTile icon="share-2" color="blue" />}
              onPress={exportarPDF}
              disabled={gerando}
              accessibilityHint="Compartilhar relatório"
            />
          ) : null}
        </InsetGroup>

      </ScrollView>

      {terms.inspection_report.enabled ? (
        <View style={[s.footerFixo, { backgroundColor: theme.background, borderTopColor: theme.border }]}>
          <Button
            label={gerando ? 'Gerando PDF...' : 'Baixar PDF Vistoria'}
            accessibilityLabel="Baixar PDF da vistoria"
            onPress={exportarPDF}
            disabled={gerando}
            size="lg"
            fullWidth
            iconLeft={gerando
              ? <ActivityIndicator size="small" color={theme.onPrimary} />
              : <Feather name="download" size={20} color={theme.onPrimary} />}
          />
        </View>
      ) : null}

      <FormSheet
        visible={edicao !== null}
        title={edicao?.titulo ?? ''}
        onCancel={() => setEdicao(null)}
        onSubmit={() => void concluirEdicao()}
      >
        {edicao ? (
          <FormField
            label={edicao.titulo}
            value={edicao.texto}
            onChangeText={texto => setEdicao(atual => (atual ? { ...atual, texto } : atual))}
            placeholder={edicao.dica || undefined}
            multiline={edicao.multiline}
            autoFocus
            inputStyle={edicao.multiline ? { minHeight: 120 } : undefined}
          />
        ) : null}
      </FormSheet>

      <TermoInterdicaoModal
        riscoCodigo={codigoRisco} riscoLabel={label} endereco={draft.endereco}
        visible={showTermoModal}
        form={termoForm}
        onField={(campo, valor) => setTermoForm(f => ({ ...f, [campo]: valor }))}
        exigirCpf={exigirCpf}
        cpfErro={cpfErro}
        onCpfChange={t => { setCpfErro(undefined); handleCpfChange(t); }}
        onPhoneChange={handlePhoneChange}
        onClose={() => setShowTermoModal(false)}
        onConfirm={gerarTermoInterdicao}
        protocolo={protocolDisplay(draft.protocolo).value}
      />

    </KeyboardAvoidingView>
  );
}

// ─── InfoItem ──────────────────────────────────────────────────────────────────
function InfoItem({ label, value, theme }: { label: string; value: string; theme: any }) {
  if (!value || !String(value).trim()) return null;
  return (
    <View style={s.infoRow}>
      <Text style={[s.infoLabel, { color: theme.textSecondary }]}>{label}</Text>
      <Text style={[s.infoValue, { color: theme.text }]}>{value}</Text>
    </View>
  );
}

// ─── Styles ────────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },

  scroll: { paddingVertical: 20, paddingBottom: 60, gap: 20 },
  scrollCompacto: { paddingTop: 12, paddingBottom: 40, gap: 16 },
  inset: { marginHorizontal: 16 },
  cell: { paddingHorizontal: 16, paddingVertical: 10, gap: 2 },

  // Identificação e risco
  hero: { marginHorizontal: 16, gap: 14 },
  riskScore: { ...TextStyles.title1 },
  riskScoreUnit: { ...TextStyles.footnote },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { width: 40, height: 40, borderRadius: 9 },
  brandName: { ...TextStyles.headline },
  brandSub: { ...TextStyles.footnote },
  riskRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  riskCaption: { ...TextStyles.footnote },
  riskLabel: { ...TextStyles.title2 },
  riskPoints: { ...TextStyles.subhead, ...TabularNums },
  coverageText: { ...TextStyles.footnote },
  strong: { fontWeight: '700' },

  infoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingVertical: 11 },
  infoLabel: { ...TextStyles.body, width: 104 },
  infoValue: { ...TextStyles.body, flex: 1, textAlign: 'right' },

  // Item de resposta
  itemRow: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
  dot: { width: 8, height: 8, borderRadius: 4, flexShrink: 0, marginTop: 5 },
  itemPergunta: { ...TextStyles.footnote },
  itemResposta: { ...TextStyles.body },
  itemObsBox: { marginTop: 8, borderRadius: SpacingAlias.radiusMd, padding: 10 },
  itemObsLabel: { ...TextStyles.footnote, fontWeight: '600' },
  itemObsText: { ...TextStyles.subhead },
  pesoBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  pesoBadgeText: { fontSize: 13, fontWeight: '700', ...TabularNums },

  emptyText: { ...TextStyles.subhead, textAlign: 'center', marginHorizontal: 16 },
  assinaturaLinha: { width: 160, borderTopWidth: 1, marginTop: 16 },

  // Exportação
  exportGroup: { marginHorizontal: 16 },
  footerFixo: { padding: 16, borderTopWidth: StyleSheet.hairlineWidth },
  exportLabel: { ...TextStyles.footnote, marginLeft: 16 },

  // Modal
  modalOverlay: { flex: 1, justifyContent: 'flex-end' },
  modalKav: { flex: 1, justifyContent: 'flex-end' },
  modalCard: {
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    maxHeight: '90%',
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
  modalClose: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  modalScroll: { paddingHorizontal: 20, paddingVertical: 16, paddingBottom: 10 },
  modalField: { marginTop: 12 },
  modalRow: { flexDirection: 'row', gap: 10 },
  modalActions: {
    flexDirection: 'row', gap: 12, padding: 20, paddingBottom: 36,
    borderTopWidth: 1,
  },
  modalCancel: { flex: 1 },
  modalConfirm: { flex: 2 },
});
