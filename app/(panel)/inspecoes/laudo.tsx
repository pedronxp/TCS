import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  ActivityIndicator, Alert, Share,
  Modal, KeyboardAvoidingView, Platform
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { supabase } from '../../../utils/supabase';
import { logger } from '../../../utils/logger';
import { municipalInspectionFilter } from '../../../utils/inspectionScope';
import { buildLaudoHtml, buildTermoInterdicaoHtml, LaudoData } from '../../../utils/laudoPdfBuilder';
import { useDocumentTerms } from '../../../context/DocumentTermsContext';
import { dadosDoNotificado, erroDoCpf, MODELO_DESATIVADO } from '../../../utils/documentTerms';
import { formatarPontuacaoRisco, parseCalculoRiscoSnapshot, resolverApresentacaoRisco } from '../../../utils/riscoUtils';
import { formatarData } from '../../../utils/htmlUtils';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { notificarDocumentoGerado } from '../../../services/NotificationService';
import { getSignedUrl, uploadLaudoPdf } from '../../../services/StorageService';
import { allowPdfGeneration, issueDocument, withDocumentLock } from '../../../services/InspectionDocumentService';
import { syncPendentes } from '../../../services/SyncService';
import { documentReleaseMessage, resolveDocumentRelease } from '../../../services/DocumentReleaseWorkflow';
import { DOCUMENT_TEMPLATE_VERSIONS, GeneratedDocumentType, isAcknowledgementEnabled } from '../../../types/documentAcknowledgement';
import {
  ASSETS,
  getObservacaoCondicionalRiscoKey,
  getPerguntaIdFromObservacaoCondicionalRiscoKey,
} from '../../../utils/formulariosAssets';
import { AppHeader, Badge, Button, FormField, IconTile, InsetGroup, LoadingState, RiskBadge, RiskPill, StateBanner, type RiskCode } from '../../../components/ui';
import { Spacing, SpacingAlias } from '../../../constants/Spacing';
import { TabularNums, TextStyles } from '../../../constants/Typography';
import { useReducedMotion } from '../../../components/ui/useReducedMotion';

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

  const form = FORM_JSONS[formularioId];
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
    const respJson = typeof vistoria.respostasJson === 'string'
      ? JSON.parse(vistoria.respostasJson || '{}') : (vistoria.respostasJson || {});

    setTermoForm({
      nomeNotificado: vistoria.responsavelNome || respJson['Responsável'] || respJson['Nome do Responsável'] || '',
      cpfNotificado: respJson['CPF do Responsável'] || respJson['CPF'] || '',
      enderecoRua: vistoria.enderecoRua || vistoria.endereco || '',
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
      setVistoria(data);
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
        `Este laudo foi gerado em ${formatarData(vistoria.laudo_gerado_em)}.\nGerar novamente criará um novo arquivo no seu dispositivo.`,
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
        formularioId: vistoria.formularioId || 'Padrão',
        respostasJson: typeof vistoria.respostasJson === 'string'
          ? vistoria.respostasJson
          : JSON.stringify(vistoria.respostasJson || {}),
        calculoRisco: vistoria.calculoRisco ?? null,
        bairro: vistoria.enderecoBairro,
        responsavelNome: vistoria.responsavelNome,
        foto_url: vistoria.fotosUrls?.[0] || vistoria.fotoUrl || null,
        fotosUrls: Array.isArray(vistoria.fotosUrls) && vistoria.fotosUrls.length > 0
          ? vistoria.fotosUrls
          : null,
      };
      const html = await buildLaudoHtml(dados);
      const { uri } = await Print.printToFileAsync({ html, base64: false });
      const acknowledgementDocument = await prepararCiencia('technical_report', dados, html, uri);
      if (acknowledgementDocument.cancelled) return;
      const agora = new Date().toISOString();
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

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader
        title="Laudo técnico"
        subtitle="Relatório oficial da vistoria"
        onBack={() => router.back()}
        actionIcon="download"
        actionLabel="Gerar PDF"
        onAction={gerando ? undefined : gerarPDF}
        style={{ paddingTop: insets.top + Spacing[2], minHeight: insets.top + 72 }}
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Nível badge */}
        <View style={[styles.nivelCard, { backgroundColor: theme.surface }]}>
          <RiskBadge code={riskVariant} size={56} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.nivelLabel, { color: theme.textSecondary }]}>{isAvaliacaoArvore ? 'RESULTADO CBMMG' : 'NÍVEL DE RISCO'}</Text>
            <Text style={[styles.nivelText, { color: theme.text }]}>{nivel}</Text>
          </View>
          <Text style={[styles.pontuacao, TabularNums, { color: theme.text }]}>{formatarPontuacaoRisco(vistoria.pontuacaoTotal ?? 0)}<Text style={styles.pontuacaoUnidade}>pts</Text></Text>
        </View>

        {/* Banner — laudo já gerado */}
        {vistoria.laudo_gerado_em && (
          <StateBanner
            variant="success"
            title="Laudo já gerado"
            description={`${formatarData(vistoria.laudo_gerado_em)} · arquivo disponível neste dispositivo`}
          />
        )}

        <InsetGroup header="Identificação" footer="Dados vinculados ao documento" separatorInset={58} style={styles.group}>
          {[
            { icon: 'map-pin', label: 'Endereço', value: vistoria.endereco || `${vistoria.enderecoRua || ''}, ${vistoria.enderecoNumero || ''} — ${vistoria.enderecoBairro || ''}` },
            { icon: 'map', label: 'Município', value: vistoria.municipio || '—' },
            { icon: 'user', label: 'Responsável', value: vistoria.responsavelNome || '—' },
            { icon: 'calendar', label: 'Data', value: formatarData(vistoria.dataVistoria) },
            { icon: 'shield', label: 'Agente', value: vistoria.agenteNome || '—' },
          ].map(row => (
            <View key={row.label} style={styles.row}>
              <IconTile icon={row.icon as React.ComponentProps<typeof Feather>['name']} color="gray" />
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowLabel, { color: theme.textSecondary }]}>{row.label}</Text>
                <Text style={[styles.rowValue, { color: theme.text }]}>{row.value}</Text>
              </View>
            </View>
          ))}
        </InsetGroup>

        {/* Itens Vistoriados */}
        {vistoria.respostasJson && (() => {
          const grupos = resolverItensVistoriados(vistoria.formularioId || '', vistoria.respostasJson, vistoria.calculoRisco);
          if (grupos.length === 0) return null;
          const tonsResposta: Record<string, 'success' | 'warning' | 'error'> = {
            baixo: 'success', médio: 'warning', alto: 'error', iminente: 'error',
          };
          let itemIndex = 0;
          return (
            <View style={styles.block}>
              <View>
                <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.text }]}>Itens vistoriados</Text>
                <Text style={[styles.sectionHint, { color: theme.textSecondary }]}>Respostas e observações registradas</Text>
              </View>
              {grupos.map((grupo, gi) => (
                <InsetGroup key={gi} header={grupos.length > 1 ? grupo.grupo : undefined} style={styles.group}>
                  {grupo.itens.map((item, ii) => {
                    const idx = ++itemIndex;
                    const resposta = item.resposta.toLowerCase();
                    const isCodigoRisco = ['r1', 'r2', 'r3', 'r4'].includes(resposta);
                    const tom = tonsResposta[resposta];
                    return (
                      <View key={ii} style={styles.row}>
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
                          {item.observacao && (
                            <View style={[styles.observacaoBox, { backgroundColor: theme.sunken }]}>
                              <Text style={[styles.observacaoLabel, { color: theme.textSecondary }]}>Observação do agente</Text>
                              <Text style={[styles.observacaoText, { color: theme.text }]}>{item.observacao}</Text>
                            </View>
                          )}
                        </View>
                      </View>
                    );
                  })}
                </InsetGroup>
              ))}
            </View>
          );
        })()}

        {/* Banner — termo já gerado */}
        {vistoria.termo_gerado_em && (
          <StateBanner
            variant="warning"
            title="Termo de interdição já gerado"
            description={`${formatarData(vistoria.termo_gerado_em)} · arquivo disponível neste dispositivo`}
          />
        )}

        {terms.interdiction_term.enabled && !isAvaliacaoArvore && (vistoria.nivelRisco === 'r3' || vistoria.nivelRisco === 'r4') && (
          <Button
            label="Gerar termo de interdição"
            variant="danger"
            onPress={abrirModalTermo}
            disabled={gerando}
            iconLeft={<Feather name="alert-octagon" size={20} color={theme.onError} />}
            fullWidth
          />
        )}

        {terms.technical_report.enabled ? (
          <Button
            label="Gerar relatório de vistoria"
            onPress={gerarPDF}
            loading={gerando}
            iconLeft={<Feather name="file-text" size={20} color={theme.onPrimary} />}
            fullWidth
          />
        ) : (
          <StateBanner variant="info" title="Modelo desativado" description={MODELO_DESATIVADO} />
        )}
      </ScrollView>

      {/* ═══════════════ MODAL TERMO DE INTERDIÇÃO ═══════════════ */}
      <Modal visible={showTermoModal} animationType={reduzirMovimento ? 'fade' : 'slide'} transparent>
        <View style={[styles.modalOverlay, { backgroundColor: theme.overlay }]}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.modalKav}
          >
            <View style={[styles.modalCard, { backgroundColor: theme.surfaceHighlight }]}>
              <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
                <IconTile icon="alert-triangle" color="red" size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.modalTitle, { color: theme.text }]}>Termo de Interdição</Text>
                  <Text style={[styles.modalSubtitle, { color: theme.textSecondary }]}>
                    Revise os dados do notificado
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => setShowTermoModal(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Fechar"
                  style={styles.modalClose}
                >
                  <Feather name="x" size={22} color={theme.textSecondary} />
                </TouchableOpacity>
              </View>

              <ScrollView contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled">
                <FormField
                  label="Nome do Notificado"
                  required
                  error={termoNomeErro ? 'Campo obrigatório' : undefined}
                  placeholder="Nome completo"
                  value={termoForm.nomeNotificado}
                  onChangeText={t => { setTermoForm(f => ({ ...f, nomeNotificado: t })); setTermoNomeErro(false); }}
                />

                {exigirCpf ? (
                  <FormField
                    label="CPF"
                    required
                    error={cpfErro}
                    placeholder="000.000.000-00"
                    keyboardType="numeric"
                    maxLength={14}
                    value={termoForm.cpfNotificado}
                    onChangeText={t => { setCpfErro(undefined); handleCpfChange(t); }}
                  />
                ) : null}

                <View style={styles.modalRow}>
                  <FormField
                    label="Rua"
                    containerStyle={{ flex: 3 }}
                    placeholder="Logradouro"
                    value={termoForm.enderecoRua}
                    onChangeText={t => setTermoForm(f => ({ ...f, enderecoRua: t }))}
                  />
                  <FormField
                    label="Nº"
                    containerStyle={{ flex: 1 }}
                    placeholder="Nº"
                    keyboardType="numeric"
                    value={termoForm.enderecoNumero}
                    onChangeText={t => setTermoForm(f => ({ ...f, enderecoNumero: t }))}
                  />
                </View>

                <View style={styles.modalRow}>
                  <FormField
                    label="Complemento"
                    containerStyle={{ flex: 1 }}
                    placeholder="Apto, Bloco..."
                    value={termoForm.complemento}
                    onChangeText={t => setTermoForm(f => ({ ...f, complemento: t }))}
                  />
                  <FormField
                    label="Bairro"
                    containerStyle={{ flex: 1 }}
                    placeholder="Bairro"
                    value={termoForm.bairro}
                    onChangeText={t => setTermoForm(f => ({ ...f, bairro: t }))}
                  />
                </View>

                <View style={styles.modalRow}>
                  <FormField
                    label="Cidade"
                    containerStyle={{ flex: 1 }}
                    placeholder="Município"
                    value={termoForm.cidade}
                    onChangeText={t => setTermoForm(f => ({ ...f, cidade: t }))}
                  />
                  <FormField
                    label="Telefone"
                    containerStyle={{ flex: 1 }}
                    placeholder="(00) 00000-0000"
                    keyboardType="phone-pad"
                    maxLength={15}
                    value={termoForm.telefone}
                    onChangeText={handlePhoneChange}
                  />
                </View>
              </ScrollView>

              <View style={[styles.modalActions, { borderTopColor: theme.border }]}>
                <Button label="Cancelar" variant="ghost" onPress={() => setShowTermoModal(false)} style={styles.modalCancelBtn} />
                <Button
                  label="Gerar Termo"
                  variant="danger"
                  onPress={gerarTermoInterdicao}
                  iconLeft={<Feather name="file-text" size={18} color={theme.onError} />}
                  style={styles.modalGerarBtn}
                />
              </View>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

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
  nivelLabel: { ...TextStyles.footnote },
  nivelText: { ...TextStyles.headline },
  pontuacao: { ...TextStyles.title1 },
  pontuacaoUnidade: { ...TextStyles.footnote },
  sectionTitle: { ...TextStyles.title3 },
  sectionHint: { ...TextStyles.footnote },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing[3], paddingHorizontal: Spacing[4], paddingVertical: 10 },
  rowLabel: { ...TextStyles.footnote },
  rowValue: { ...TextStyles.body },
  respostaNumero: { ...TextStyles.subhead, minWidth: 22 },
  respostaPergunta: { ...TextStyles.subhead, marginBottom: 6 },
  respostaValor: { ...TextStyles.headline },
  observacaoBox: { marginTop: 10, borderRadius: SpacingAlias.radiusMd, padding: 10 },
  observacaoLabel: { ...TextStyles.caption, marginBottom: 4 },
  observacaoText: { ...TextStyles.subhead },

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
