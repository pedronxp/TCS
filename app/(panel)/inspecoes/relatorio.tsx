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
import { documentReleaseMessage, resolveDocumentRelease } from '../../../services/DocumentReleaseWorkflow';
import { DOCUMENT_TEMPLATE_VERSIONS, GeneratedDocumentType, isAcknowledgementEnabled } from '../../../types/documentAcknowledgement';
import {
  ASSETS,
  getObservacaoCondicionalRiscoKey,
  getPerguntaIdFromObservacaoCondicionalRiscoKey,
} from '../../../utils/formulariosAssets';
import { safeBack } from '../../../utils/navigationUtils';
import { AppHeader, Button, EmptyState, FormField, InsetGroup, RiskBadge, StateBanner, type RiskCode } from '../../../components/ui';
import { SpacingAlias } from '../../../constants/Spacing';
import { TabularNums, TextStyles } from '../../../constants/Typography';
import { protocolDisplay } from '../../../utils/protocoloDisplay';
import { useReducedMotion } from '../../../components/ui/useReducedMotion';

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

// ─── Componente campo editável ─────────────────────────────────────────────────
interface EditableFieldProps {
  label: string;
  value: string;
  placeholder?: string;
  multiline?: boolean;
  onSave: (v: string) => void;
  theme: any;
}

function EditableField({ label, value, placeholder, multiline = true, onSave, theme }: EditableFieldProps) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);

  const handleSave = () => { onSave(text); setEditing(false); };

  return (
    <View style={ef.wrapper}>
      <View style={ef.labelRow}>
        <Text style={[ef.label, { color: theme.textSecondary }]}>{label.toUpperCase()}</Text>
        {!editing && (
          <TouchableOpacity accessibilityRole="button" onPress={() => { setText(value); setEditing(true); }} style={ef.editBtn}>
            <Feather name="edit-2" size={14} color={theme.primaryText} />
            <Text style={[ef.editText, { color: theme.primaryText }]}>Editar</Text>
          </TouchableOpacity>
        )}
      </View>
      {editing ? (
        <View>
          <TextInput
            style={[ef.input, { backgroundColor: theme.background, borderColor: theme.primary, color: theme.text, minHeight: multiline ? 90 : 44 }]}
            value={text} onChangeText={setText} multiline={multiline}
            placeholder={placeholder} placeholderTextColor={theme.textSecondary}
            textAlignVertical="top" autoFocus
          />
          <View style={ef.actionRow}>
            <Button label="Cancelar" variant="ghost" size="sm" onPress={() => setEditing(false)} />
            <Button label="Salvar" size="sm" onPress={handleSave} iconLeft={<Feather name="check" size={14} color={theme.onPrimary} />} />
          </View>
        </View>
      ) : (
        <Text style={[ef.content, { color: value ? theme.text : theme.textSecondary, fontStyle: value ? 'normal' : 'italic' }]}>
          {value || (placeholder || 'Toque em Editar para preencher...')}
        </Text>
      )}
    </View>
  );
}

const ef = StyleSheet.create({
  wrapper: { gap: 4 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  label: { ...TextStyles.footnote, flex: 1 },
  editBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4, minHeight: 44, minWidth: 64 },
  editText: { ...TextStyles.subhead },
  input: { borderRadius: SpacingAlias.radiusMd, borderWidth: 1.5, padding: 12, fontSize: 15, lineHeight: 22 },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 8, justifyContent: 'flex-end' },
  content: { fontSize: 15, lineHeight: 22 },
});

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
  const { isExpired, exit, revalidate } = useTraining();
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
    if (
      !draft?.vistoriaId
      || !profile?.uid
      || !isAcknowledgementEnabled(documentType, profile.organizationId, isTrainingReport)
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
        createdBy: profile.uid,
      });
      if (!document) return { documentId: null, enabled: true, errorMessage: null, cancelled: true };
      void syncPendentes().catch(() => null);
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
        enderecoRua: draft?.endereco || '',
        enderecoNumero: r['Número'] || '',
        bairro: r['Bairro'] || '',
        cidade: draft?.municipio || '',
        complemento: r['Complemento'] || '',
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
  const formularioLabel = isAvaliacaoArvore
    ? 'Avaliação de Árvore de Risco - CBMMG'
    : draft.formularioId;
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
        `Este relatório foi gerado em ${fmtData(docTracking.relatorio_gerado_em)}.\nGerar novamente criará um novo arquivo no seu dispositivo.`,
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
        foto_url: draft.foto_url ?? null,
        fotosUrls: draft.fotosUrls ?? (draft.foto_url ? [draft.foto_url] : null),
        responsavelNome: draft.responsavelNome || (draft.respostas || {})['Responsável'] || (draft.respostas || {})['Nome do Responsável'],
        bairro: (draft.respostas || {})['Bairro'],
        modoTreinamento: isTrainingReport,
      };
      const html = await buildLaudoHtml(dados);
      const { uri } = await Print.printToFileAsync({ html, base64: false });
      const acknowledgementDocument = await prepararCiencia('report', dados, html, uri);
      if (acknowledgementDocument.cancelled) return;
      const protocolo = draft.protocolo || '';
      // Registrar geração
      if (!isTrainingReport && draft.vistoriaId) {
        const agora = new Date().toISOString();
        supabase.rpc('mark_inspection_document_generated', {
          p_inspection_id: draft.vistoriaId,
          p_document_type: 'relatorio',
        }).then(() => {});
        setDocTracking(t => ({ ...t, relatorio_gerado_em: agora }));
        notificarDocumentoGerado('relatorio', draft.endereco || '').catch(() => null);
      }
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
            formularioTitulo: isAvaliacaoArvore ? 'Avaliação de Árvore de Risco - CBMMG' : undefined,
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

  const imprimir = async () => {
    await withDocumentLock(draft.vistoriaId, emitirImpressao);
  };

  const emitirImpressao = async () => {
    if (!(await ensureTrainingActionsAllowed())) return;

    setGerando(true);
    try {
      // Havendo versão preservada, imprime exatamente ela, sem criar outra.
      const preservado = findPreservedDocument(draft.vistoriaId);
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
        foto_url: draft.foto_url ?? null,
        fotosUrls: draft.fotosUrls ?? (draft.foto_url ? [draft.foto_url] : null),
        responsavelNome: draft.responsavelNome || (draft.respostas || {})['Responsável'] || (draft.respostas || {})['Nome do Responsável'],
        bairro: (draft.respostas || {})['Bairro'],
        modoTreinamento: isTrainingReport,
      };

      const html = await buildLaudoHtml(dados);
      const { uri } = await Print.printToFileAsync({ html, base64: false });
      const acknowledgementDocument = await prepararCiencia('report', dados, html, uri);
      if (acknowledgementDocument.cancelled) return;
      await liberarDocumento(acknowledgementDocument, 'Relatório', () => Print.printAsync({ html }));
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
      <View style={{ paddingTop: insets.top }}>
        <AppHeader
          title="Relatório técnico"
          subtitle={`${protocolDisplay(draft.protocolo).value} · ${label}`}
          onBack={() => safeBack(isTrainingReport ? '/(panel)/treinamento' : '/(panel)/inspecoes')}
        />
      </View>

      <ScrollView contentContainerStyle={[s.scroll, telaCompacta && s.scrollCompacto]} keyboardShouldPersistTaps="handled">

        {/* ── Identificação e risco ─────────────────────────────────────── */}
        <View style={[s.hero, { backgroundColor: theme.surface }]}>
          <View style={s.brandRow}>
            <Image source={require('../../../assets/brand/tcs-mark-v5.webp')} style={s.logo} resizeMode="contain" />
            <View style={s.flex}>
              <Text style={[s.brandName, { color: theme.text }]}>Defesa Civil</Text>
              <Text style={[s.brandSub, { color: theme.textSecondary }]}>RELATÓRIO DE RISCO</Text>
            </View>
          </View>
          <View style={s.riskRow}>
            {codigoRisco && <RiskBadge code={codigoRisco} size={56} />}
            <View style={s.flex}>
              <Text style={[s.riskCaption, { color: theme.textSecondary }]}>{isAvaliacaoArvore ? 'RESULTADO CBMMG' : 'NÍVEL DE RISCO'}</Text>
              <Text style={[s.riskLabel, { color: theme.text }]}>{label}</Text>
              <Text style={[s.riskPoints, { color: theme.textSecondary }]}>{formatarPontuacaoRisco(draft.pontuacaoTotal)} pontos acumulados</Text>
            </View>
          </View>
          <Text style={[s.coverageText, { color: theme.textSecondary }]}>
            <Text style={[s.strong, { color: theme.text }]}>{totalRespondidas}</Text>
            {telaCompacta ? ' perguntas · ' : ' perguntas respondidas · '}
            <Text style={[s.strong, { color: theme.text }]}>{grupos.length}</Text>
            {telaCompacta ? ' etapas' : ' elementos avaliados'}
          </Text>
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
          <InfoItem label="Data / Hora" value={fmtData(draft.dataVistoria)} theme={theme} />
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
                  <View style={[s.dot, { backgroundColor: tom.fill }]} />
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
                  {item.pesoRisco > 0 && (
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

        {/* Textos editáveis pelo agente */}
        <InsetGroup header="Conteúdo editável">
          <View style={s.cell}>
            <EditableField
              label="Conduta Recomendada"
              value={draft.condutaRecomendada}
              placeholder="Descreva a conduta recomendada..."
              onSave={v => updateField('condutaRecomendada', v)}
              theme={theme}
            />
          </View>
          <View style={s.cell}>
            <EditableField
              label="Observações Técnicas (opcional)"
              value={draft.observacoesTecnicas}
              placeholder="Condições climáticas, acesso, particularidades do local..."
              onSave={v => updateField('observacoesTecnicas', v)}
              theme={theme}
            />
          </View>
        </InsetGroup>

        {/* Assinatura — editável */}
        <InsetGroup header="Assinatura">
          <View style={s.cell}>
            <View style={[s.assinaturaLinha, { borderColor: theme.textSecondary }]} />
            <EditableField
              label="Nome do Técnico"
              value={draft.agenteNome}
              multiline={false}
              onSave={v => updateField('agenteNome', v)}
              theme={theme}
            />
          </View>
          <View style={s.cell}>
            <EditableField
              label="Cargo / Função"
              value={draft.cargo}
              multiline={false}
              placeholder="Ex: Agente de Defesa Civil"
              onSave={v => updateField('cargo', v)}
              theme={theme}
            />
          </View>
        </InsetGroup>

        {/* Banners de rastreamento de documentos */}
        {!isTrainingReport && docTracking.relatorio_gerado_em && (
          <View style={s.inset}>
            <StateBanner
              variant="success"
              title="Relatório já gerado"
              description={`${fmtData(docTracking.relatorio_gerado_em)} · arquivo no seu dispositivo`}
            />
          </View>
        )}
        {!isTrainingReport && docTracking.termo_gerado_em && (
          <View style={s.inset}>
            <StateBanner
              variant="warning"
              title="Termo de Interdição já gerado"
              description={`${fmtData(docTracking.termo_gerado_em)} · arquivo no seu dispositivo`}
            />
          </View>
        )}

        {/* ── Exportação ────────────────────────────────────────────────── */}
        <View style={[s.inset, s.exportActions]}>
          <Text style={[s.exportLabel, { color: theme.textSecondary }]}>EXPORTAR RELATÓRIO</Text>

          {terms.interdiction_term.enabled && !isAvaliacaoArvore && (draft.nivelRisco === 'r3' || draft.nivelRisco === 'r4') && (
            <Button
              variant="danger"
              label={gerando ? 'Gerando...' : 'Gerar documento de intervenção'}
              onPress={abrirModalTermo}
              loading={gerando}
              disabled={gerando}
              fullWidth
              iconLeft={<Feather name="alert-octagon" size={20} color={theme.onError} />}
            />
          )}

          {terms.inspection_report.enabled ? (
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
          ) : null}

          {terms.inspection_report.enabled || findPreservedDocument(draft.vistoriaId) ? (
            <Button
              label="Imprimir"
              accessibilityLabel="Imprimir relatório"
              variant="secondary"
              onPress={imprimir}
              disabled={gerando}
              fullWidth
              iconLeft={<Feather name="printer" size={20} color={theme.primaryInk} />}
            />
          ) : null}

          {terms.inspection_report.enabled ? (
            <Button
              label="Compartilhar"
              accessibilityLabel="Compartilhar relatório"
              variant="ghost"
              onPress={exportarPDF}
              disabled={gerando}
              fullWidth
              iconLeft={<Feather name="share-2" size={20} color={theme.text} />}
            />
          ) : null}
        </View>

      </ScrollView>

      {/* ═══════════════ MODAL TERMO DE INTERDIÇÃO ═══════════════ */}
      <Modal visible={showTermoModal} animationType={reduzirMovimento ? 'fade' : 'slide'} transparent>
        <View style={[s.modalOverlay, { backgroundColor: theme.overlay }]}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={s.modalKav}
          >
            <View style={[s.modalCard, { backgroundColor: theme.surfaceHighlight }]}>
              <View style={[s.modalHeader, { borderBottomColor: theme.border }]}>
                <View style={[s.modalHeaderIcon, { backgroundColor: theme.errorLight }]}>
                  <Feather name="alert-triangle" size={20} color={theme.error} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[s.modalTitle, { color: theme.text }]}>Termo de Interdição</Text>
                  <Text style={[s.modalSubtitle, { color: theme.textSecondary }]}>
                    Revise os dados do notificado
                  </Text>
                </View>
                <TouchableOpacity onPress={() => setShowTermoModal(false)} style={s.modalClose} accessibilityRole="button" accessibilityLabel="Fechar">
                  <Feather name="x" size={22} color={theme.textSecondary} />
                </TouchableOpacity>
              </View>

              <ScrollView contentContainerStyle={s.modalScroll} keyboardShouldPersistTaps="handled">
                <FormField
                  label="Nome do Notificado"
                  containerStyle={s.modalField}
                  placeholder="Nome completo"
                  required
                  value={termoForm.nomeNotificado}
                  onChangeText={t => setTermoForm(f => ({ ...f, nomeNotificado: t }))}
                />

                {exigirCpf ? (
                  <FormField
                    label="CPF"
                    required
                    error={cpfErro}
                    containerStyle={s.modalField}
                    placeholder="000.000.000-00"
                    keyboardType="numeric"
                    maxLength={14}
                    value={termoForm.cpfNotificado}
                    onChangeText={t => { setCpfErro(undefined); handleCpfChange(t); }}
                  />
                ) : null}

                <View style={s.modalRow}>
                  <View style={{ flex: 3 }}>
                    <FormField
                      label="Rua"
                      containerStyle={s.modalField}
                      placeholder="Logradouro"
                      value={termoForm.enderecoRua}
                      onChangeText={t => setTermoForm(f => ({ ...f, enderecoRua: t }))}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <FormField
                      label="Nº"
                      containerStyle={s.modalField}
                      placeholder="Nº"
                      keyboardType="numeric"
                      value={termoForm.enderecoNumero}
                      onChangeText={t => setTermoForm(f => ({ ...f, enderecoNumero: t }))}
                    />
                  </View>
                </View>

                <View style={s.modalRow}>
                  <View style={{ flex: 1 }}>
                    <FormField
                      label="Complemento"
                      containerStyle={s.modalField}
                      placeholder="Apto, Bloco..."
                      value={termoForm.complemento}
                      onChangeText={t => setTermoForm(f => ({ ...f, complemento: t }))}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <FormField
                      label="Bairro"
                      containerStyle={s.modalField}
                      placeholder="Bairro"
                      value={termoForm.bairro}
                      onChangeText={t => setTermoForm(f => ({ ...f, bairro: t }))}
                    />
                  </View>
                </View>

                <View style={s.modalRow}>
                  <View style={{ flex: 1 }}>
                    <FormField
                      label="Cidade"
                      containerStyle={s.modalField}
                      placeholder="Município"
                      value={termoForm.cidade}
                      onChangeText={t => setTermoForm(f => ({ ...f, cidade: t }))}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <FormField
                      label="Telefone"
                      containerStyle={s.modalField}
                      placeholder="(00) 00000-0000"
                      keyboardType="phone-pad"
                      maxLength={15}
                      value={termoForm.telefone}
                      onChangeText={handlePhoneChange}
                    />
                  </View>
                </View>
              </ScrollView>

              <View style={[s.modalActions, { borderTopColor: theme.border }]}>
                <Button label="Cancelar" variant="ghost" onPress={() => setShowTermoModal(false)} style={s.modalCancel} />
                <Button
                  label="Gerar Termo"
                  variant="danger"
                  iconLeft={<Feather name="file-text" size={18} color={theme.onError} />}
                  onPress={gerarTermoInterdicao}
                  style={s.modalConfirm}
                />
              </View>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

    </KeyboardAvoidingView>
  );
}

// ─── InfoItem ──────────────────────────────────────────────────────────────────
function InfoItem({ label, value, theme }: { label: string; value: string; theme: any }) {
  return (
    <View style={s.cell}>
      <Text style={[s.infoLabel, { color: theme.textSecondary }]}>{label}</Text>
      <Text style={[s.infoValue, { color: theme.text }]}>{value || '—'}</Text>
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
  hero: { marginHorizontal: 16, borderRadius: SpacingAlias.radiusLg, padding: 16, gap: 14 },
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

  infoLabel: { ...TextStyles.footnote },
  infoValue: { ...TextStyles.body },

  // Item de resposta
  itemRow: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
  dot: { width: 8, height: 8, borderRadius: 4, flexShrink: 0, marginTop: 5 },
  itemPergunta: { ...TextStyles.footnote },
  itemResposta: { ...TextStyles.body },
  itemObsBox: { marginTop: 8, borderRadius: SpacingAlias.radiusMd, padding: 10 },
  itemObsLabel: { ...TextStyles.footnote, fontWeight: '600' },
  itemObsText: { ...TextStyles.subhead },
  pesoBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  pesoBadgeText: { fontSize: 12, fontWeight: '700', ...TabularNums },

  emptyText: { ...TextStyles.subhead, textAlign: 'center', marginHorizontal: 16 },
  assinaturaLinha: { width: 160, borderTopWidth: 1, marginTop: 16 },

  // Exportação
  exportActions: { gap: 10 },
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
  modalSubtitle: { fontSize: 12, fontWeight: '500', marginTop: 2 },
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
