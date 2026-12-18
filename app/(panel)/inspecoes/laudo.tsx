import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  ActivityIndicator, Alert, Share,
  Modal, KeyboardAvoidingView, Platform
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { officialCopyIsFinal } from '../../../services/OfficialCopyService';
import { router, useLocalSearchParams } from 'expo-router';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { supabase } from '../../../utils/supabase';
import { logger } from '../../../utils/logger';
import { municipalInspectionFilter } from '../../../utils/inspectionScope';
import { buildLaudoHtml, buildTermoInterdicaoHtml, LaudoData } from '../../../utils/laudoPdfBuilder';
import { comIdentidade } from '../../../utils/comIdentidade';
import { useDocumentTerms } from '../../../context/DocumentTermsContext';
import { dadosDoNotificado, erroDoCpf, MODELO_DESATIVADO } from '../../../utils/documentTerms';
import { formatarPontuacaoRisco, parseCalculoRiscoSnapshot, resolverApresentacaoRisco } from '../../../utils/riscoUtils';
import { formatarData } from '../../../utils/htmlUtils';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { notificarDocumentoGerado } from '../../../services/NotificationService';
import { getSignedUrl, uploadLaudoPdf } from '../../../services/StorageService';
import { allowPdfGeneration, issueDocument, withDocumentLock } from '../../../services/InspectionDocumentService';
import { syncPendentes } from '../../../services/SyncService';
import { carregarTecnico } from '../../../services/InspectionTechnicianService';
import { documentReleaseMessage, resolveDocumentRelease } from '../../../services/DocumentReleaseWorkflow';
import { DOCUMENT_TEMPLATE_VERSIONS, GeneratedDocumentType, isAcknowledgementEnabled } from '../../../types/documentAcknowledgement';
import { vistoriaClassificadaPeloVistoriador,
  ASSETS,
  getObservacaoCondicionalRiscoKey,
  getPerguntaIdFromObservacaoCondicionalRiscoKey,
} from '../../../utils/formulariosAssets';
import { protocolDisplay } from '../../../utils/protocoloDisplay';
import { TermoInterdicaoModal } from '../../../components/TermoInterdicaoModal';
import { AppHeader, Badge, Button, FormField, IconTile, InsetGroup, InsetRow, LoadingState, RiskBadge, RiskPill, StateBanner, type RiskCode } from '../../../components/ui';
import { Spacing, SpacingAlias } from '../../../constants/Spacing';
import { TabularNums, TextStyles } from '../../../constants/Typography';
import { useReducedMotion } from '../../../components/ui/useReducedMotion';
import { textoDaSelecaoMultipla } from '../../../utils/respostaMultipla';
import { referenciaDoLocal } from '../../../utils/localVistoria';

// ─── Form JSONs ──────────────────────────────────────────────────────────────
const FORM_JSONS: Record<string, any> = {
  ...ASSETS,
};

function resolverItensVistoriados(
  formularioId: string,
  respostasJson: any,
  calculoRisco?: unknown,
): { grupo: string; itens: { pergunta: string; resposta: string; pesoRisco: number; observacao?: string }[] }[] {
  const calculo = parseCalculoRiscoSnapshot(calculoRisco);
  const itensPorPerguntaId = new Map((calculo?.itens || []).map(item => [item.perguntaId, item]));

  let respostas: Record<string, string> = {};
  try {
    respostas = typeof respostasJson === 'string'
      ? JSON.parse(respostasJson || '{}')
      : (respostasJson || {});
  } catch { return []; }

  // Formulários publicados no servidor usam UUID; o código de sistema vem no
  // snapshot do cálculo e permite reencontrar o modelo nativo equivalente.
  const form = FORM_JSONS[formularioId]
    || (calculo?.formularioSystemCode ? FORM_JSONS[calculo.formularioSystemCode] : undefined);
  if (!form) {
    if (calculo?.itens?.length) {
      const grupos = new Map<string, { grupo: string; itens: { pergunta: string; resposta: string; pesoRisco: number; observacao?: string }[] }>();
      for (const item of calculo.itens) {
        const key = item.faseId || item.grupo || 'snapshot';
        if (!grupos.has(key)) grupos.set(key, { grupo: item.grupo || 'Itens avaliados', itens: [] });
        grupos.get(key)!.itens.push({ pergunta: item.pergunta, resposta: item.resposta, pesoRisco: item.pesoRisco, observacao: item.observacao });
      }
      return Array.from(grupos.values());
    }

    const itens = Object.entries(respostas)
      .filter(([k]) => !getPerguntaIdFromObservacaoCondicionalRiscoKey(k))
      .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '')
      .map(([k, v]) => ({ pergunta: k, resposta: String(v), pesoRisco: 0 }));
    return itens.length ? [{ grupo: 'Respostas', itens }] : [];
  }

  const grupos: { grupo: string; itens: { pergunta: string; resposta: string; pesoRisco: number }[] }[] = [];
  for (const fase of form.fases || []) {
    const itens: { pergunta: string; resposta: string; pesoRisco: number; observacao?: string }[] = [];
    for (const p of fase.perguntas || []) {
      if (p.tipo === 'foto') continue;
      const raw = respostas[p.id];
      const itemCalculado = itensPorPerguntaId.get(p.id);
      if ((raw === undefined || raw === null || raw === '') && !itemCalculado) continue;
      let respostaTexto = itemCalculado?.resposta ?? String(raw);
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
      itens.push({ pergunta: p.texto, resposta: respostaTexto, pesoRisco, observacao: observacao || undefined });
    }
    if (itens.length) grupos.push({ grupo: fase.titulo, itens });
  }
  return grupos;
}

export default function LaudoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { theme } = useTheme();
  const reduzirMovimento = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [gerando, setGerando] = useState(false);
  const [vistoria, setVistoria] = useState<any>(null);

  const [showTermoModal, setShowTermoModal] = useState(false);
  const [termoNomeErro, setTermoNomeErro] = useState(false);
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

  useEffect(() => { if (id) loadVistoria(); }, [id]);

  const abrirModalTermo = () => {
    if (!vistoria) return;
    let respJson: any = vistoria.respostasJson || {};
    // Respostas ilegíveis não podem impedir o Termo: os campos só abrem vazios.
    if (typeof respJson === 'string') { try { respJson = JSON.parse(respJson) || {}; } catch { respJson = {}; } }

    setTermoForm({
      nomeNotificado: vistoria.responsavelNome || respJson['Responsável'] || respJson['Nome do Responsável'] || '',
      cpfNotificado: respJson['CPF do Responsável'] || respJson['CPF'] || '',
      // Local sem endereço: a referência não vira rua no termo.
      enderecoRua: vistoria.enderecoRua || (referenciaDoLocal(vistoria.respostasJson) ? '' : vistoria.endereco || ''),
      enderecoNumero: String(vistoria.enderecoNumero || respJson['Número'] || ''),
      bairro: vistoria.enderecoBairro || respJson['Bairro'] || '',
      cidade: vistoria.municipio || '',
      complemento: respJson['Complemento'] || '',
      telefone: respJson['Telefone de Contato'] || respJson['Telefone'] || '',
    });
    setShowTermoModal(true);
  };

  const loadVistoria = async () => {
    try {
      // Escopo por perfil: agente vê as próprias; gestão acompanha o município
      let query = supabase.from('vistorias').select('*').eq('id', id);
      if (profile && profile.role === 'agent') {
        query = query.eq('agenteUid', profile.uid);
      } else {
        const filtroMunicipal = municipalInspectionFilter(profile);
        if (filtroMunicipal) query = query.or(filtroMunicipal);
      }
      const { data, error } = await query.single();
      if (error) throw error;
      // Resolver paths de storage → URLs assinadas antes de usar no PDF
      if (data.fotoUrl) data.fotoUrl = await getSignedUrl(data.fotoUrl) ?? data.fotoUrl;
      if (Array.isArray(data.fotosUrls)) {
        data.fotosUrls = await Promise.all(data.fotosUrls.map(async (u: string) => await getSignedUrl(u) ?? u));
      }
      const tecnico = await carregarTecnico(data.id, data.agenteNome);
      setVistoria({ ...data, agenteNome: tecnico?.nome || data.agenteNome, tecnicoCargo: tecnico?.cargo || undefined });
    } catch (e) {
      Alert.alert('Erro', 'Não foi possível carregar o laudo.');
      router.back();
    } finally {
      setLoading(false);
    }
  };

  const prepararCiencia = async (
    documentType: GeneratedDocumentType,
    payload: object,
    html: string,
    pdfUri: string,
  ) => {
    if (!profile?.uid || !isAcknowledgementEnabled(documentType, profile.organizationId)) {
      return { documentId: null, enabled: false, errorMessage: null, cancelled: false };
    }
    try {
      const document = await issueDocument({
        vistoriaId: vistoria.id,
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
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.warn('vistoria', 'Documento técnico gerado sem preparar ciência eletrônica', {
        documentType,
        vistoriaId: vistoria.id,
        erro: errorMessage,
      });
      return { documentId: null, enabled: true, errorMessage, cancelled: false };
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

  const gerarPDF = async () => {
    if (!vistoria) return;
    if (vistoria.laudo_gerado_em) {
      Alert.alert(
        'Documento já gerado',
        `Este laudo foi gerado em ${formatarData(vistoria.laudo_gerado_em)}.\nGerar novamente cria outra versão preliminar, sem assinatura. As versões anteriores não mudam.`,
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Gerar novamente', onPress: executarGerarPDF },
        ],
      );
      return;
    }
    await executarGerarPDF();
  };

  const executarGerarPDF = async () => {
    if (!vistoria) return;
    await withDocumentLock(vistoria.id, emitirLaudo);
  };

  const emitirLaudo = async () => {
    if (!(await allowPdfGeneration(true))) return;
    setGerando(true);
    try {
      const dados: LaudoData = {
        documentStatus: 'preliminary',
        id: vistoria.id,
        protocolo: vistoria.protocolo,
        nivelRisco: vistoria.nivelRisco,
        pontuacaoTotal: vistoria.pontuacaoTotal ?? 0,
        endereco: vistoria.endereco || `${vistoria.enderecoRua || ''}, ${vistoria.enderecoNumero || ''}`,
        municipio: vistoria.municipio || '—',
        dataVistoria: vistoria.dataVistoria,
        agenteNome: vistoria.agenteNome || profile?.name || '—',
        cargo: vistoria.tecnicoCargo,
        formularioId: vistoria.formularioId || 'Padrão',
        respostasJson: typeof vistoria.respostasJson === 'string'
          ? vistoria.respostasJson
          : JSON.stringify(vistoria.respostasJson || {}),
        calculoRisco: vistoria.calculoRisco ?? null,
        bairro: vistoria.enderecoBairro,
        latitude: vistoria.latitude,
        longitude: vistoria.longitude,
        responsavelNome: vistoria.responsavelNome,
        foto_url: vistoria.fotosUrls?.[0] || vistoria.fotoUrl || null,
        fotosUrls: Array.isArray(vistoria.fotosUrls) && vistoria.fotosUrls.length > 0
          ? vistoria.fotosUrls
          : null,
      };
      const html = await buildLaudoHtml(await comIdentidade(dados));
      const { uri } = await Print.printToFileAsync({ html, base64: false });
      const acknowledgementDocument = await prepararCiencia('technical_report', dados, html, uri);
      if (acknowledgementDocument.cancelled) return;
      const agora = new Date().toISOString();
      // Esta tela só emite preliminar: não troca a cópia oficial se já existe a final assinada.
      if (!(await officialCopyIsFinal(vistoria.id))) {
        const laudoUrl = await uploadLaudoPdf(uri, vistoria.id, vistoria.municipio || 'geral');
        if (!laudoUrl) throw new Error('Falha ao enviar o documento oficial.');
        const storedPath = laudoUrl.startsWith('laudos:') ? laudoUrl.slice('laudos:'.length) : laudoUrl;
        const { error: updateError } = await supabase.rpc('finalize_inspection_laudo_generation', {
          p_inspection_id: vistoria.id,
          p_storage_path: storedPath,
          p_generated_at: agora,
        });
        if (updateError) throw updateError;
        setVistoria((v: any) => v ? { ...v, laudo_url: laudoUrl, laudo_gerado_em: agora } : v);
      }
      notificarDocumentoGerado('laudo', vistoria.endereco || '').catch(() => null);
      await liberarDocumento(acknowledgementDocument, 'Laudo', async () => {
        const canShare = await Sharing.isAvailableAsync();
        if (canShare) {
          await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Compartilhar Laudo Técnico' });
        } else {
          Alert.alert('PDF Gerado', `Arquivo salvo em: ${uri}`);
        }
      });
    } catch (e: any) {
      Alert.alert('Erro', 'Não foi possível gerar o PDF.');
      logger.error('vistoria', 'Erro PDF', { erro: String(e) });
    } finally {
      setGerando(false);
    }
  };

  const gerarTermoInterdicao = async () => {
    if (!vistoria) return;
    if (!termoForm.nomeNotificado.trim()) {
      setTermoNomeErro(true);
      return;
    }
    setTermoNomeErro(false);
    const erroCpf = erroDoCpf(termoForm.cpfNotificado, exigirCpf);
    setCpfErro(erroCpf);
    if (erroCpf || !terms.interdiction_term.enabled) return;

    if (vistoria.termo_gerado_em) {
      Alert.alert(
        'Termo já gerado',
        `O Termo de Interdição foi gerado em ${formatarData(vistoria.termo_gerado_em)}.\nGerar novamente criará um novo arquivo.`,
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Gerar novamente', onPress: executarGerarTermo },
        ],
      );
      return;
    }
    await executarGerarTermo();
  };

  const executarGerarTermo = async () => {
    if (!vistoria) return;
    setShowTermoModal(false);
    await new Promise(resolve => setTimeout(resolve, 300));
    await withDocumentLock(vistoria.id, emitirTermo);
  };

  const emitirTermo = async () => {
    if (!(await allowPdfGeneration(true))) return;
    setGerando(true);
    try {
      const laudoData = {
        id: vistoria.id || '',
        protocolo: vistoria.protocolo,
        dataVistoria: vistoria.dataVistoria || new Date().toISOString(),
        municipio: vistoria.municipio || '—',
        agenteNome: vistoria.agenteNome || profile?.name || '—',
        cargo: vistoria.tecnicoCargo,
        nivelRisco: vistoria.nivelRisco || 'r1',
        pontuacaoTotal: vistoria.pontuacaoTotal || 0,
        endereco: vistoria.endereco || '—',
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
      // Registrar geração no Supabase
      const agora = new Date().toISOString();
      supabase.rpc('mark_inspection_document_generated', {
        p_inspection_id: vistoria.id,
        p_document_type: 'termo',
      }).then(() => {});
      setVistoria((v: any) => v ? { ...v, termo_gerado_em: agora } : v);
      notificarDocumentoGerado('termo', vistoria.endereco || '').catch(() => null);
      await liberarDocumento(acknowledgementDocument, 'Termo', async () => {
        const canShare = await Sharing.isAvailableAsync();
        if (canShare) {
          await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Compartilhar Termo de Interdição', UTI: 'com.adobe.pdf' });
        } else {
          Alert.alert('PDF Gerado', `Arquivo salvo em: ${uri}`);
        }
      });
    } catch (e: any) {
      Alert.alert('Erro', 'Não foi possível gerar o Termo de Interdição.');
      logger.error('vistoria', 'Erro PDF Interdição', { erro: String(e) });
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

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <LoadingState message="Carregando laudo técnico..." />
      </View>
    );
  }

  if (!vistoria) return null;
  const apresentacao = resolverApresentacaoRisco({ formularioId: vistoria.formularioId, pontuacao: vistoria.pontuacaoTotal, nivelRisco: vistoria.nivelRisco, calculoRisco: vistoria.calculoRisco });
  const nivel = apresentacao.label;
  const riskVariant = apresentacao.nivelCompatibilidade.toUpperCase() as RiskCode;
  const isAvaliacaoArvore = vistoria.formularioId === 'avaliacao_arvore_cbmmg_v1';
  const doVistoriador = vistoriaClassificadaPeloVistoriador(vistoria.formularioId, vistoria.calculoRisco);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader
        title="Laudo técnico"
        subtitle={vistoria ? protocolDisplay(vistoria.protocolo).value : 'Relatório oficial da vistoria'}
        backLabel="Vistoria"
        onBack={() => router.back()}
        actionIcon="download"
        actionLabel="Gerar PDF"
        onAction={gerando ? undefined : gerarPDF}
        style={{ paddingTop: insets.top + Spacing[2], minHeight: insets.top + 56 }}
      />

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 120 }]}>
        {/* Banner — laudo já gerado */}
        {vistoria.laudo_gerado_em && (
          <StateBanner
            variant="success"
            title="Laudo já gerado"
            description={`${formatarData(vistoria.laudo_gerado_em)}`}
          />
        )}

        <StateBanner
          variant="info"
          title="Esta tela gera a versão preliminar"
          description="Sai sem assinatura. A versão final é assinada por quem fez a vistoria, em Resultado › Laudo técnico (PDF)."
        />

        {/* Folha do laudo: só dados já carregados; o que falta some. */}
        <View style={[styles.paper, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.paperOrg, { color: theme.textSecondary }]}>
            {`Defesa Civil${vistoria.municipio ? ` · ${vistoria.municipio}` : ''}`.toUpperCase()}
          </Text>
          <Text accessibilityRole="header" style={[styles.paperTitle, { color: theme.text }]}>Laudo técnico de vistoria</Text>
          {vistoria.protocolo ? (
            <Text selectable style={[styles.paperProtocol, { color: theme.textSecondary, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) }]}>
              {protocolDisplay(vistoria.protocolo).value}
            </Text>
          ) : null}

          <View style={styles.paperRisk}>
            <RiskBadge code={riskVariant} size={44} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.paperCaption, { color: theme.textSecondary }]}>{isAvaliacaoArvore ? 'RESULTADO DA AVALIAÇÃO' : doVistoriador ? 'CLASSIFICAÇÃO DO VISTORIADOR' : 'NÍVEL DE RISCO'}</Text>
              <Text style={[styles.nivelText, { color: theme.text }]}>{nivel}</Text>
            </View>
            {doVistoriador ? null : <Text style={[styles.pontuacao, TabularNums, { color: theme.text }]}>{formatarPontuacaoRisco(vistoria.pontuacaoTotal ?? 0)}<Text style={styles.pontuacaoUnidade}> pontos</Text></Text>}
          </View>

          <Text style={[styles.paperSection, { color: theme.textSecondary }]}>IDENTIFICAÇÃO</Text>
          <View style={[styles.paperTable, { borderColor: theme.border }]}>
            {[
              { label: 'Endereço', value: vistoria.endereco || [vistoria.enderecoRua, vistoria.enderecoNumero].filter(Boolean).join(', ') },
              { label: 'Município', value: vistoria.municipio },
              { label: 'Responsável', value: vistoria.responsavelNome },
              { label: 'Data', value: vistoria.dataVistoria ? formatarData(vistoria.dataVistoria) : '' },
              { label: 'Agente', value: vistoria.agenteNome },
            ].filter(row => row.value && String(row.value).trim()).map((row, i) => (
              <View key={row.label} style={[styles.paperRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border }]}>
                <Text style={[styles.rowLabel, { color: theme.textSecondary }]}>{row.label}</Text>
                <Text style={[styles.rowValue, { color: theme.text }]}>{row.value}</Text>
              </View>
            ))}
          </View>

          {(() => {
            const grupos = vistoria.respostasJson
              ? resolverItensVistoriados(vistoria.formularioId || '', vistoria.respostasJson, vistoria.calculoRisco)
              : [];
            if (grupos.length === 0) return null;
            const total = grupos.reduce((soma, grupo) => soma + grupo.itens.length, 0);
            const tonsResposta: Record<string, 'success' | 'warning' | 'error'> = {
              baixo: 'success', médio: 'warning', alto: 'error', iminente: 'error',
            };
            let itemIndex = 0;
            return (
              <>
                <Text style={[styles.paperSection, { color: theme.textSecondary }]}>{`ITENS VISTORIADOS · ${total}`}</Text>
                {grupos.map((grupo, gi) => (
                  <View key={gi}>
                    {grupos.length > 1 ? <Text style={[styles.paperGroup, { color: theme.text }]}>{grupo.grupo}</Text> : null}
                    {grupo.itens.map((item, ii) => {
                      const idx = ++itemIndex;
                      const resposta = item.resposta.toLowerCase();
                      const isCodigoRisco = ['r1', 'r2', 'r3', 'r4'].includes(resposta);
                      const tom = tonsResposta[resposta];
                      return (
                        <View key={ii} style={[styles.itemRow, { borderTopColor: theme.border }]}>
                          <Text style={[styles.respostaNumero, TabularNums, { color: theme.textSecondary }]}>{idx}</Text>
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.respostaPergunta, { color: theme.textSecondary }]} numberOfLines={3}>{item.pergunta}</Text>
                            {isCodigoRisco ? (
                              <RiskPill code={resposta.toUpperCase() as RiskCode} withCode />
                            ) : tom ? (
                              <Badge label={item.resposta.toUpperCase()} variant={tom} size="sm" />
                            ) : (
                              <Text style={[styles.respostaValor, { color: theme.text }]}>{item.resposta}</Text>
                            )}
                            {item.observacao ? (
                              <Text style={[styles.observacaoText, { color: theme.textSecondary }]}>{`Observação: ${item.observacao}`}</Text>
                            ) : null}
                          </View>
                          {item.pesoRisco > 0 && !doVistoriador ? (
                            <Text style={[styles.itemPontos, TabularNums, { color: theme.textSecondary }]}>{`+${formatarPontuacaoRisco(item.pesoRisco)} pts`}</Text>
                          ) : null}
                        </View>
                      );
                    })}
                  </View>
                ))}
              </>
            );
          })()}

          {apresentacao.conduta ? (
            <>
              <Text style={[styles.paperSection, { color: theme.textSecondary }]}>CONDUTA</Text>
              <Text style={[styles.rowValue, { color: theme.text }]}>{apresentacao.conduta}</Text>
            </>
          ) : null}

          {vistoria.agenteNome ? (
            <View style={styles.paperSign}>
              <View style={[styles.paperSignLine, { backgroundColor: theme.text }]} />
              <Text style={[styles.rowValue, { color: theme.text, textAlign: 'center' }]}>{vistoria.agenteNome}</Text>
              <Text style={[styles.paperProtocol, { color: theme.textSecondary, textAlign: 'center' }]}>
                {vistoria.cargo || 'Vistoriador de Proteção e Defesa Civil'}
              </Text>
            </View>
          ) : null}

          {vistoria.laudo_gerado_em ? (
            <Text style={[styles.paperProtocol, { color: theme.textSecondary, marginTop: Spacing[3] }]}>{`Gerado em ${formatarData(vistoria.laudo_gerado_em)}`}</Text>
          ) : null}
        </View>

        {/* Banner — termo já gerado */}
        {vistoria.termo_gerado_em && (
          <StateBanner
            variant="warning"
            title="Termo de interdição já gerado"
            description={`${formatarData(vistoria.termo_gerado_em)}`}
          />
        )}

        {terms.interdiction_term.enabled && !isAvaliacaoArvore && (vistoria.nivelRisco === 'r3' || vistoria.nivelRisco === 'r4') && (
          <InsetGroup style={styles.group}>
            <InsetRow
              title="Gerar termo de interdição"
              tone="danger"
              leading={<IconTile icon="alert-octagon" color="red" />}
              onPress={gerando ? undefined : abrirModalTermo}
              disabled={gerando}
              chevron
            />
          </InsetGroup>
        )}

        {!terms.technical_report.enabled ? (
          <StateBanner variant="info" title="Modelo desativado" description={MODELO_DESATIVADO} />
        ) : null}
      </ScrollView>

      {terms.technical_report.enabled ? (
        <View style={[styles.footerBar, { backgroundColor: theme.background, borderTopColor: theme.border, paddingBottom: insets.bottom + Spacing[3] }]}>
          <Button
            label="Gerar laudo preliminar (PDF)"
            onPress={gerarPDF}
            loading={gerando}
            iconLeft={<Feather name="file-text" size={20} color={theme.onPrimary} />}
            fullWidth
          />
        </View>
      ) : null}

      <TermoInterdicaoModal
        riscoCodigo={riskVariant} riscoLabel={nivel} endereco={vistoria?.endereco}
        visible={showTermoModal}
        form={termoForm}
        onField={(campo, valor) => { setTermoForm(f => ({ ...f, [campo]: valor })); if (campo === 'nomeNotificado') setTermoNomeErro(false); }}
        exigirCpf={exigirCpf}
        cpfErro={cpfErro}
        nomeErro={termoNomeErro}
        onCpfChange={t => { setCpfErro(undefined); handleCpfChange(t); }}
        onPhoneChange={handlePhoneChange}
        onClose={() => setShowTermoModal(false)}
        onConfirm={gerarTermoInterdicao}
        protocolo={protocolDisplay(vistoria?.protocolo).value}
      />

    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: Spacing[4], paddingBottom: 60, gap: Spacing[4] },
  block: { gap: Spacing[3] },
  group: { marginHorizontal: 0 },
  nivelCard: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing[4],
    borderRadius: SpacingAlias.radiusLg, padding: Spacing[4],
  },
  paper: { borderRadius: SpacingAlias.radiusLg, borderWidth: StyleSheet.hairlineWidth, padding: Spacing[4], gap: Spacing[2] },
  paperOrg: { ...TextStyles.footnote, letterSpacing: 0.5 },
  paperTitle: { ...TextStyles.title2 },
  paperProtocol: { ...TextStyles.footnote },
  paperRisk: { flexDirection: 'row', alignItems: 'center', gap: Spacing[3], marginTop: Spacing[2] },
  paperCaption: { ...TextStyles.caption },
  paperSection: { ...TextStyles.footnote, letterSpacing: 0.5, marginTop: Spacing[3] },
  paperGroup: { ...TextStyles.subhead, fontWeight: '600', marginTop: Spacing[2] },
  paperTable: { borderWidth: StyleSheet.hairlineWidth, borderRadius: SpacingAlias.radiusMd, overflow: 'hidden' },
  paperRow: { flexDirection: 'row', gap: Spacing[3], paddingHorizontal: Spacing[3], paddingVertical: 8 },
  itemRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing[3], paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
  itemPontos: { ...TextStyles.footnote, marginTop: 2 },
  paperSign: { alignItems: 'stretch', marginTop: Spacing[6], gap: 2 },
  paperSignLine: { height: StyleSheet.hairlineWidth, marginBottom: Spacing[2] },
  footerBar: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: Spacing[4], paddingTop: Spacing[3], borderTopWidth: StyleSheet.hairlineWidth },
  nivelLabel: { ...TextStyles.footnote },
  nivelText: { ...TextStyles.headline },
  pontuacao: { ...TextStyles.title1 },
  pontuacaoUnidade: { ...TextStyles.footnote },
  sectionTitle: { ...TextStyles.title3 },
  sectionHint: { ...TextStyles.footnote },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing[3], paddingHorizontal: Spacing[4], paddingVertical: 10 },
  rowLabel: { ...TextStyles.footnote, width: 92 },
  rowValue: { ...TextStyles.body, flexShrink: 1 },
  respostaNumero: { ...TextStyles.subhead, minWidth: 22 },
  respostaPergunta: { ...TextStyles.subhead, marginBottom: 6 },
  respostaValor: { ...TextStyles.headline },
  observacaoBox: { marginTop: 10, borderRadius: SpacingAlias.radiusMd, padding: 10 },
  observacaoLabel: { ...TextStyles.caption, marginBottom: 4 },
  observacaoText: { ...TextStyles.subhead, marginTop: 4 },

  // Modal (Refatorado igual ao Relatório)
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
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
  modalClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  modalTitle: { ...TextStyles.headline },
  modalSubtitle: { ...TextStyles.footnote, marginTop: 2 },
  modalScroll: { paddingHorizontal: 20, paddingVertical: 16, gap: Spacing[3] },
  modalRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  modalActions: {
    flexDirection: 'row', gap: 12, padding: 20, paddingBottom: 36,
    borderTopWidth: 1,
  },
  modalCancelBtn: { flex: 1 },
  modalGerarBtn: { flex: 2 },
});
