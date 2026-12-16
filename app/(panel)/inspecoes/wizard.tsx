import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated, View, Text, StyleSheet, TouchableOpacity, ScrollView, TextInput,
  Alert, Keyboard, KeyboardAvoidingView, Platform, Image, Modal, Pressable, type ImageSourcePropType
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../../../context/ThemeContext';
import { FieldThemeProvider } from '../../../context/FieldThemeProvider';
import { supabase } from '../../../utils/supabase';
import { insertTrainingVistoria, insertVistoria, markErroSync, markSincronizado, storeOfficialProtocol, updateAgendamentoVistoriaId, getFormularioCacheById, updateVistoriaMedia, getVistoriaById } from '../../../utils/database';
import { withInspectionSyncLock } from '../../../services/SyncService';
import { useConnectivity } from '../../../context/ConnectivityContext';
import { useAuth } from '../../../context/AuthContext';
import { useTraining } from '../../../context/TrainingContext';
import { notificarVistoriaSalva } from '../../../services/NotificationService';
import { uploadImageFromLocalUri } from '../../../services/StorageService';
import { checkRateLimit } from '../../../utils/rateLimitUtils';
import { registrarAuditoria } from '../../../utils/auditLogger';
import { logger } from '../../../utils/logger';
import { generateUUID } from '../../../utils/uuid';
import { safeBack } from '../../../utils/navigationUtils';
import { normalizeCoordinatePair } from '../../../utils/coordinateUtils';
import { capturarFotoGeorreferenciada } from '../../../services/georeferencedPhotoService';
import { InspectionPhotoGallery } from '../../../components/InspectionPhotoGallery';
import { changePhotoAnswer, collectInspectionPhotos, createCaptureGate, decodePhotoAnswer, encodePhotoAnswer, MAX_INSPECTION_PHOTOS } from '../../../utils/inspectionPhotos';
import { stripLocalMediaReferences } from '../../../utils/inspectionMedia';
import { finishInspectionMedia, prepareInspectionMedia } from '../../../services/InspectionMediaService';
import { subscriptionLimitSyncMessage } from '../../../utils/subscriptionSync';
import { WizardParams } from '../../../types/vistoria';
import {
  calcularRiscoFormulario,
  calcularRiscoPonderadoElemento,
  CalculoRiscoSnapshot,
  LimiteRisco,
  resolverApresentacaoRisco,
} from '../../../utils/riscoUtils';
import {
  ASSETS,
  calcularRaioAlvoArvore,
  filtrarPerguntasPorPontuacao,
  filtrarPerguntasVisiveis,
  filtrarRespostasPorPerguntas,
  flattenPerguntas,
  getObservacaoCondicionalRiscoConfig,
  getObservacaoCondicionalRiscoKey,
  opcaoAcionaObservacaoCondicionalRisco,
  opcaoRequerJustificativaTecnica,
  PerguntaModel,
  validarRespostaFormulario,
  classificacaoEhDoVistoriador,
} from '../../../utils/formulariosAssets';
import { SvgXml } from 'react-native-svg';
import { DESL_SVGS } from '../../../utils/deslizamentoSvgs';
import { FORM_SVGS, svgDaOpcao, svgDaPergunta } from '../../../utils/formularioSvgs';
import { alternarSelecaoMultipla, lerSelecaoMultipla } from '../../../utils/respostaMultipla';
import { descreverEndereco, REFERENCIA_LOCAL_ID } from '../../../utils/localVistoria';
import { AppHeader, Button, ConfirmSheet, EmptyState, LoadingState, RiskBadge, type RiskCode } from '../../../components/ui';
import { useReducedMotion } from '../../../components/ui/useReducedMotion';
import { FontSize, FontWeight, TextStyles } from '../../../constants/Typography';
import { ComponentSize, Spacing, SpacingAlias } from '../../../constants/Spacing';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Mapa estático de imagens locais dos formulários (require() deve ser estático no RN)
const FORM_IMAGES: Record<string, any> = {
  // Severidade por nível de pesoRisco
  nv0: require('../../../assets/formularios/imagens/nv0.webp'),
  nv1: require('../../../assets/formularios/imagens/nv1.webp'),
  nv2: require('../../../assets/formularios/imagens/nv2.webp'),
  nv3: require('../../../assets/formularios/imagens/nv3.webp'),
  nv4: require('../../../assets/formularios/imagens/nv4.webp'),
  nv5: require('../../../assets/formularios/imagens/nv5.webp'),
  nv6: require('../../../assets/formularios/imagens/nv6.webp'),
  // Inclinação de encosta
  inclinacao_10: require('../../../assets/formularios/imagens/inclinacao_10.webp'),
  inclinacao_17: require('../../../assets/formularios/imagens/inclinacao_17.webp'),
  inclinacao_30: require('../../../assets/formularios/imagens/inclinacao_30.webp'),
  inclinacao_60: require('../../../assets/formularios/imagens/inclinacao_60.webp'),
  inclinacao_90: require('../../../assets/formularios/imagens/inclinacao_90.webp'),
  // Drenagem
  drenagem_ok:       require('../../../assets/formularios/imagens/drenagem_ok.webp'),
  drenagem_precaria: require('../../../assets/formularios/imagens/drenagem_precaria.webp'),
  drenagem_sem:      require('../../../assets/formularios/imagens/drenagem_sem.webp'),
  // Vegetação
  veg_arvores:   require('../../../assets/formularios/imagens/veg_arvores.webp'),
  veg_rasteira:  require('../../../assets/formularios/imagens/veg_rasteira.webp'),
  veg_desmatada: require('../../../assets/formularios/imagens/veg_desmatada.webp'),
  veg_cultivo:   require('../../../assets/formularios/imagens/veg_cultivo.webp'),
  // Tipo de terreno
  terreno_natural: require('../../../assets/formularios/imagens/terreno_natural.webp'),
  terreno_aterro:  require('../../../assets/formularios/imagens/terreno_aterro.webp'),
  // Binários sim/não
  opcao_nao: require('../../../assets/formularios/imagens/opcao_nao.webp'),
  opcao_sim: require('../../../assets/formularios/imagens/opcao_sim.webp'),
  // Estado de conservacao
  est_bom:          require('../../../assets/formularios/imagens/est_bom.webp'),
  est_regular:      require('../../../assets/formularios/imagens/est_regular.webp'),
  est_ruim:         require('../../../assets/formularios/imagens/est_ruim.webp'),
  est_pessimo:      require('../../../assets/formularios/imagens/est_pessimo.webp'),
  // Gravidade
  grav_nenhuma:     require('../../../assets/formularios/imagens/grav_nenhuma.webp'),
  grav_leve:        require('../../../assets/formularios/imagens/grav_leve.webp'),
  grav_moderada:    require('../../../assets/formularios/imagens/grav_moderada.webp'),
  grav_severa:      require('../../../assets/formularios/imagens/grav_severa.webp'),
  // Extensao
  ext_pontual:      require('../../../assets/formularios/imagens/ext_pontual.webp'),
  ext_setorial:     require('../../../assets/formularios/imagens/ext_setorial.webp'),
  ext_generalizada: require('../../../assets/formularios/imagens/ext_generalizada.webp'),
  // Estado por elemento — imagens específicas por tipo de dano
  fund_bom:     require('../../../assets/formularios/imagens/fund_bom.webp'),
  fund_regular: require('../../../assets/formularios/imagens/fund_regular.webp'),
  fund_ruim:    require('../../../assets/formularios/imagens/fund_ruim.webp'),
  fund_pessimo: require('../../../assets/formularios/imagens/fund_pessimo.webp'),
  muro_bom:     require('../../../assets/formularios/imagens/muro_bom.webp'),
  muro_regular: require('../../../assets/formularios/imagens/muro_regular.webp'),
  muro_ruim:    require('../../../assets/formularios/imagens/muro_ruim.webp'),
  muro_pessimo: require('../../../assets/formularios/imagens/muro_pessimo.webp'),
  tal_bom:      require('../../../assets/formularios/imagens/tal_bom.webp'),
  tal_regular:  require('../../../assets/formularios/imagens/tal_regular.webp'),
  tal_ruim:     require('../../../assets/formularios/imagens/tal_ruim.webp'),
  tal_pessimo:  require('../../../assets/formularios/imagens/tal_pessimo.webp'),
  dren_bom:     require('../../../assets/formularios/imagens/dren_bom.webp'),
  dren_regular: require('../../../assets/formularios/imagens/dren_regular.webp'),
  dren_ruim:    require('../../../assets/formularios/imagens/dren_ruim.webp'),
  dren_pessimo: require('../../../assets/formularios/imagens/dren_pessimo.webp'),
  alv_bom:      require('../../../assets/formularios/imagens/alv_bom.webp'),
  alv_regular:  require('../../../assets/formularios/imagens/alv_regular.webp'),
  alv_ruim:     require('../../../assets/formularios/imagens/alv_ruim.webp'),
  alv_pessimo:  require('../../../assets/formularios/imagens/alv_pessimo.webp'),
  cob_bom:      require('../../../assets/formularios/imagens/cob_bom.webp'),
  cob_regular:  require('../../../assets/formularios/imagens/cob_regular.webp'),
  cob_ruim:     require('../../../assets/formularios/imagens/cob_ruim.webp'),
  cob_pessimo:  require('../../../assets/formularios/imagens/cob_pessimo.webp'),
};

// ─── Imagens de referência (só exibição) ─────────────────────────────────────

interface ImagemReferencia {
  chave: string;
  titulo?: string;
  descricao?: string;
  svg?: string;
  source?: ImageSourcePropType;
}

/** nv0–nv6 e opcao_sim/nao são amostras de cor, não ilustrações: ficam só no cartão da opção. */
/** Desenho da opção: svgKey do modelo e, sem ele, o mapa por código do sistema + id. */
function desenhoDaOpcao(codigo: string, perguntaId: string, op: PerguntaModel['opcoes'][number]): string | undefined {
  return (op.svgKey ? FORM_SVGS[op.svgKey] || DESL_SVGS[op.svgKey] : undefined)
    || svgDaOpcao(codigo, perguntaId, op.id);
}

function imagemDaOpcao(codigo: string, perguntaId: string, op: PerguntaModel['opcoes'][number]): ImagemReferencia | null {
  const base = { chave: op.id, titulo: op.texto, descricao: op.descricao };
  const svg = desenhoDaOpcao(codigo, perguntaId, op);
  if (svg) return { ...base, svg };
  const local = op.imagemLocal;
  if (!local || /^(nv\d|opcao_)/.test(local)) return null;
  if (FORM_IMAGES[local]) return { ...base, source: FORM_IMAGES[local] };
  return local.startsWith('http') ? { ...base, source: { uri: local } } : null;
}

function imagensDaPergunta(codigo: string, pergunta: PerguntaModel | undefined): ImagemReferencia[] {
  if (!pergunta) return [];
  const exemplo: ImagemReferencia[] = pergunta.imagemExemplo
    ? [{ chave: 'exemplo', source: { uri: pergunta.imagemExemplo } }]
    : [];
  const desenho = svgDaPergunta(codigo, pergunta.id);
  if (desenho) exemplo.push({ chave: 'exemplo', svg: desenho });
  // Na seleção múltipla os desenhos ficam nos itens: não há "a" opção para destacar.
  const opcoes = !pergunta.multiplaSelecao && (pergunta.tipo === 'cards' || pergunta.tipo === 'multipla_escolha')
    ? pergunta.opcoes.map(op => imagemDaOpcao(codigo, pergunta.id, op)).filter((item): item is ImagemReferencia => item !== null)
    : [];
  return [...exemplo, ...opcoes];
}

function DesenhoReferencia({ item }: { item: ImagemReferencia }) {
  if (item.svg) return <SvgXml xml={item.svg} width="100%" height="100%" />;
  return (
    <Image
      source={item.source!}
      style={styles.refImage}
      resizeMode="contain"
      accessibilityLabel={item.titulo ? `Imagem de referência: ${item.titulo}` : 'Imagem de referência'}
    />
  );
}

// ─── Types (mapeados de formulario_model.dart) ────────────────────────────────

/** Respostas: id_pergunta → { opcaoId | texto_livre } */
type Respostas = Record<string, string>;

/** Teto de espera do envio imediato; a vistoria já está salva no aparelho. */
export const ESPERA_MAXIMA_ENVIO_MS = 25_000;

function WizardAvaliacaoConteudo() {
  const params = useLocalSearchParams<Record<string, string>>();
  const { theme } = useTheme();
  const reduzirMovimento = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { isOnlineReal: isConnected } = useConnectivity();
  const { profile } = useAuth();
  const { session: trainingSession, trainingProfile, isTrainingActive, isExpired, exit, revalidate } = useTraining();
  const activeProfile = trainingProfile || profile;
  const formalTrainingMode = isTrainingActive && !!trainingProfile;
  const testMode = params.teste === '1' && ['owner', 'support', 'developer'].includes(profile?.role ?? '');
  const isolatedMode = formalTrainingMode || testMode;

  const [perguntas, setPerguntas] = useState<PerguntaModel[]>([]);
  const [step, setStep] = useState(0); // índice da pergunta atual
  const [respostas, setRespostas] = useState<Respostas>({});
  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [sairAberto, setSairAberto] = useState(false);
  const finalizacaoEmAndamento = useRef(false);
  const [capturandoFoto, setCapturandoFoto] = useState(false);
  const capturaEmAndamento = useRef(createCaptureGate()).current;
  const [limites, setLimites] = useState<LimiteRisco[]>([]);
  const [tipoCalculo, setTipoCalculo] = useState<string>('soma_total');
  const [faseConfigs, setFaseConfigs] = useState<{id: string; peso: number}[]>([]);
  // O rascunho é de um atendimento: agente mais agendamento ou endereço. Sem isso,
  // as respostas de um imóvel eram oferecidas na vistoria do seguinte.
  const atendimento = params.agendamentoId || [params.cep, params.rua, params.numero, params.bairro, params.municipio]
    .map(valor => String(valor || '').trim().toLowerCase())
    .concat(params.referenciaLocal ? [params.referenciaLocal.trim().toLowerCase()] : [])
    .join('|');
  const draftKey = `@draft_wizard_${testMode ? 'test_' : ''}${activeProfile?.uid || ''}_${params.formularioId}_v${params.formularioVersao || '1'}_${atendimento}`;
  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Vistoria já gravada: nenhum salvamento pendente pode recriar o rascunho.
  const rascunhoDescartado = useRef(false);
  const rascunhoPendente = useRef<{ respostas: Respostas; step: number } | null>(null);

  const gravarRascunhoPendente = () => {
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    const rascunho = rascunhoPendente.current;
    rascunhoPendente.current = null;
    if (!rascunho || rascunhoDescartado.current) return;
    AsyncStorage.setItem(draftKey, JSON.stringify(rascunho)).catch(() => null);
  };
  const riscoAnim = useRef(new Animated.Value(0)).current;
  // Visor da imagem de referência: estado só de tela, não altera respostas.
  const [referenciaAberta, setReferenciaAberta] = useState<number | null>(null);
  const [referenciaAproximada, setReferenciaAproximada] = useState(false);
  const [larguraVisor, setLarguraVisor] = useState(0);

  useEffect(() => {
    fetchPerguntas();
  }, []);

  // Carregar rascunho ao abrir
  useEffect(() => {
    AsyncStorage.getItem(draftKey).then(raw => {
      if (raw) {
        try {
          const draft = JSON.parse(raw);
          if (draft.respostas && Object.keys(draft.respostas).length > 0) {
            Alert.alert(
              'Rascunho encontrado',
              'Você tem respostas salvas deste formulário. Deseja continuar de onde parou?',
              [
                { text: 'Descartar', style: 'destructive', onPress: () => AsyncStorage.removeItem(draftKey) },
                { text: 'Continuar', onPress: () => {
                  setRespostas(draft.respostas);
                  if (draft.step) setStep(draft.step); // clamped on render: perguntasVisiveis[step] ?? step 0
                }},
              ]
            );
          }
        } catch { /* draft inválido */ }
      }
    });
    // Sair da tela antes do intervalo não pode perder a última resposta.
    return gravarRascunhoPendente;
  }, []);

  // Auto-save debounced a cada mudança nas respostas ou de pergunta
  useEffect(() => {
    if (Object.keys(respostas).length === 0) return;
    rascunhoPendente.current = { respostas, step };
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(gravarRascunhoPendente, 800);
  }, [respostas, step]);

  const setResposta = (perguntaId: string, valor: string) => {
    setRespostas(r => ({ ...r, [perguntaId]: valor }));
  };

  /**
   * Carrega as perguntas do formulário.
   * - Se isBuiltin=true: carrega do JSON asset local (offline)
   * - Se isBuiltin=false: carrega da tabela `formularios` no Supabase
   *
   * O JSON built-in usa `fases[].perguntas[]` (format herdado do Flutter).
   * O Supabase pode usar `perguntas[]` flat OR `fases[]`.
   * Ambos são aplanados em uma lista única de PerguntaModel.
   */
  const fetchPerguntas = async () => {
    try {
      if (params.isBuiltin === 'true') {
        const json = ASSETS[params.formularioId];
        if (!json) throw new Error(`Formulário builtin '${params.formularioId}' não encontrado`);
        const flat = flattenPerguntas(json);
        setPerguntas(flat);
        setLimites(json?.classificacao?.limites || []);
        setTipoCalculo(json?.tipoCalculo || 'soma_total');
        setFaseConfigs((json?.fases || []).map((f: any) => ({ id: f.id, peso: f.peso ?? 1 })));
      } else {
        // Formulário personalizado: tentar Supabase se online, senão usar cache SQLite
        let formData: { perguntas: any; classificacao: any; fases: any; tipoCalculo: any } | null = null;

        if (isConnected) {
          const { data, error } = await supabase
            .from('formularios')
            .select('perguntas, classificacao, fases, "tipoCalculo"')
            .eq('id', params.formularioId)
            .single();
          if (!error && data) {
            formData = data;
          }
        }

        // Fallback offline: carregar do cache SQLite com payload completo
        if (!formData) {
          const cached = getFormularioCacheById(params.formularioId);
          if (!cached) throw new Error(`Formulário '${params.formularioId}' não encontrado — conecte-se à internet para baixá-lo.`);
          const perguntas = JSON.parse(cached.perguntas_json || '[]');
          const classificacao = cached.classificacao_json ? JSON.parse(cached.classificacao_json) : null;
          const fases = cached.fases_json ? JSON.parse(cached.fases_json) : null;
          formData = {
            perguntas,
            classificacao,
            fases,
            tipoCalculo: cached.tipo_calculo ?? 'soma_total',
          };
        }

        // Prefer fases (nested format) over flat perguntas
        if (formData.fases && Array.isArray(formData.fases) && formData.fases.length > 0) {
          setPerguntas(flattenPerguntas({ fases: formData.fases }));
          setFaseConfigs(formData.fases.map((f: any) => ({ id: f.id, peso: f.peso ?? 1 })));
        } else {
          let raw = formData.perguntas;
          if (typeof raw === 'string') raw = JSON.parse(raw);
          setPerguntas(Array.isArray(raw) ? raw : flattenPerguntas({ fases: raw }));
        }

        // Load classification limits
        if (formData.classificacao?.limites) {
          setLimites(formData.classificacao.limites);
        }

        if (formData.tipoCalculo) {
          setTipoCalculo(formData.tipoCalculo);
        }
      }
    } catch (e: any) {
      Alert.alert('Erro', e?.message || 'Não foi possível carregar as perguntas. Verifique sua conexão e tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  // Configurações nativas (ex.: observação condicional da Edificação) residem
  // nos assets por código de sistema; formulários do banco chegam com UUID.
  const configFormularioId = params.formularioSystemCode || params.formularioId;

  const perguntasVisiveisPorResposta = useMemo(
    () => filtrarPerguntasVisiveis(perguntas, respostas),
    [perguntas, respostas],
  );
  const pontuacaoParaVisibilidade = useMemo(() => {
    const respostasAtivas = filtrarRespostasPorPerguntas(
      respostas,
      perguntasVisiveisPorResposta,
      configFormularioId,
    );
    return calcularRiscoFormulario({
      perguntas: perguntasVisiveisPorResposta,
      respostas: respostasAtivas,
      limites,
      formularioId: params.formularioId,
      formularioSystemCode: params.formularioSystemCode || undefined,
      formularioVersao: parseInt(params.formularioVersao || '1') || 1,
      tipoCalculo,
    }).pontuacaoTotal;
  }, [perguntasVisiveisPorResposta, respostas, limites, configFormularioId, params.formularioId, params.formularioVersao, tipoCalculo]);
  const perguntasVisiveis = useMemo(
    () => filtrarPerguntasPorPontuacao(perguntasVisiveisPorResposta, pontuacaoParaVisibilidade),
    [perguntasVisiveisPorResposta, pontuacaoParaVisibilidade],
  );
  const respostasVisiveis = useMemo(
    () => filtrarRespostasPorPerguntas(respostas, perguntasVisiveis, configFormularioId),
    [respostas, perguntasVisiveis, configFormularioId],
  );

  const safeStep = Math.min(step, Math.max(0, perguntasVisiveis.length - 1));
  const perguntaAtual = perguntasVisiveis[safeStep];
  const totalPerguntas = perguntasVisiveis.length;
  const progress = totalPerguntas > 0 ? ((safeStep + 1) / totalPerguntas) : 0;

  const resposta = perguntaAtual ? respostasVisiveis[perguntaAtual.id] : undefined;
  // Opções só com texto viram lista de rádio (linhas de 64 pt); com imagem continuam em grade.
  const opcoesSemImagem = Boolean(perguntaAtual?.opcoes?.every(op => !desenhoDaOpcao(configFormularioId, perguntaAtual.id, op) && !op.imagemLocal));
  const observacaoConfig = getObservacaoCondicionalRiscoConfig(configFormularioId);
  const classificacaoDoVistoriador = classificacaoEhDoVistoriador(configFormularioId);
  const opcaoSelecionada = perguntaAtual?.opcoes.find(op => op.id === resposta);
  const observacaoCondicionalAtiva = opcaoAcionaObservacaoCondicionalRisco(
    configFormularioId,
    perguntaAtual,
    resposta,
  );
  const justificativaTecnicaObrigatoriaAtiva = opcaoRequerJustificativaTecnica(
    perguntaAtual,
    resposta,
  );
  const observacaoCondicionalObrigatoriaAtiva = observacaoCondicionalAtiva && observacaoConfig?.obrigatoria === true;
  const observacaoCondicionalKey = perguntaAtual
    ? getObservacaoCondicionalRiscoKey(perguntaAtual.id)
    : '';
  const observacaoCondicionalValor = observacaoCondicionalKey
    ? (respostas[observacaoCondicionalKey] || '')
    : '';

  useEffect(() => {
    if (step !== safeStep) setStep(safeStep);
  }, [safeStep, step]);

  const erroValidacaoPergunta = (pergunta: PerguntaModel | undefined, valor: string | undefined): string | null => {
    if (!pergunta) return 'Pergunta indisponível.';
    return validarRespostaFormulario(pergunta, valor, respostas);
  };

  const podeAvancar = () => {
    if (!perguntaAtual) return false;
    if (erroValidacaoPergunta(perguntaAtual, resposta)) return false;
    if ((justificativaTecnicaObrigatoriaAtiva || observacaoCondicionalObrigatoriaAtiva) && !observacaoCondicionalValor.trim()) return false;
    return true;
  };

  const placeholderObservacaoCondicional = () => {
    const peso = Number(opcaoSelecionada?.pesoRisco ?? 0);
    if (peso >= 1) {
      return 'Descreva a evidência crítica, risco imediato, área/pessoas expostas e orientação dada em campo.';
    }
    if (peso >= 0.6) {
      return 'Descreva o dano observado, local exato, evolução aparente, elementos expostos e providência recomendada.';
    }
    return 'Descreva o sinal observado, extensão aproximada e se requer monitoramento ou medida preventiva.';
  };

  const montarSnapshotPonderado = (
    nivel: string,
    pontuacao: number,
  ): CalculoRiscoSnapshot => ({
    versaoRegra: 'ponderada_max_elemento_v2',
    escala: { min: 0, max: 10 },
    formularioId: params.formularioId,
    formularioSystemCode: params.formularioSystemCode || undefined,
    formularioVersao: parseInt(params.formularioVersao || '1') || 1,
    tipoCalculo,
    pontuacaoTotal: pontuacao,
    nivelRisco: nivel as CalculoRiscoSnapshot['nivelRisco'],
    limites,
    itens: [],
  });

  const calcularNivelRisco = (
    visiveis: PerguntaModel[] = perguntasVisiveis,
    respostasBase: Respostas = respostasVisiveis,
  ): { nivel: string; pontuacao: number; calculo: CalculoRiscoSnapshot } => {
    // ── Cálculo ponderado por elemento (Risco Estrutural) ─────────────────────
    if (tipoCalculo === 'ponderada_max_elemento') {
      // Acumula score bruto por fase
      const faseRaw: Record<string, number> = {};
      visiveis.forEach(p => {
        if (!p.faseId) return;
        const r = respostasBase[p.id];
        if (r && (p.tipo === 'cards' || p.tipo === 'multipla_escolha')) {
          const opcao = p.opcoes.find(o => o.id === r);
          if (opcao && opcao.pesoRisco > 0) {
            faseRaw[p.faseId] = (faseRaw[p.faseId] || 0) + opcao.pesoRisco;
          }
        }
      });

      // Aplica peso de cada elemento: score_elemento = raw × peso
      const weighted = Object.entries(faseRaw).map(([faseId, raw]) => {
        const cfg = faseConfigs.find(f => f.id === faseId);
        return raw * (cfg?.peso ?? 1);
      });

      const { nivel, pontuacao } = calcularRiscoPonderadoElemento(weighted);
      return { nivel, pontuacao, calculo: montarSnapshotPonderado(nivel, pontuacao) };
    }

    const calculo = calcularRiscoFormulario({
      perguntas: visiveis,
      respostas: respostasBase,
      limites,
      formularioId: params.formularioId,
      formularioSystemCode: params.formularioSystemCode || undefined,
      formularioVersao: parseInt(params.formularioVersao || '1') || 1,
      tipoCalculo,
    });
    return { nivel: calculo.nivelRisco, pontuacao: calculo.pontuacaoTotal, calculo };
  };

  // Risco calculado em tempo real — recalcula a cada resposta
  const riscoAtual = useMemo(() => {
    if (Object.keys(respostas).length === 0) return null;
    return calcularNivelRisco(perguntasVisiveis, respostasVisiveis);
  }, [respostasVisiveis, perguntasVisiveis, limites, tipoCalculo, faseConfigs]);
  const apresentacaoRiscoAtual = useMemo(() => riscoAtual
    ? resolverApresentacaoRisco({
        formularioId: params.formularioId,
        pontuacao: riscoAtual.pontuacao,
        nivelRisco: riscoAtual.nivel,
        calculoRisco: riscoAtual.calculo,
      })
    : null,
  [riscoAtual, params.formularioId]);

  // Calcula elemento atual (faseId) para exibição no header
  const elementoAtual = useMemo(() => {
    const p = perguntasVisiveis[safeStep];
    if (!p?.faseId) return null;
    const fasesUnicas = [...new Set(perguntasVisiveis.map(x => x.faseId).filter(Boolean))];
    const idx = fasesUnicas.indexOf(p.faseId);
    // Com um elemento só, "elemento 1 de 1" não informa nada e quebra a linha.
    return idx >= 0 && fasesUnicas.length > 1 ? { atual: idx + 1, total: fasesUnicas.length } : null;
  }, [perguntasVisiveis, safeStep]);

  // Anima entrada/saída do banner quando riscoAtual muda
  useEffect(() => {
    Animated.timing(riscoAnim, {
      toValue: riscoAtual ? 1 : 0,
      duration: reduzirMovimento ? 0 : 220,
      useNativeDriver: true,
    }).start();
  }, [riscoAtual, reduzirMovimento]);

  const tirarFoto = async (perguntaId: string, replaceIndex?: number) => {
    const todasFotos = collectInspectionPhotos(perguntas.filter(p => p.tipo === 'foto').map(p => respostas[p.id]));
    if (replaceIndex === undefined && todasFotos.length >= MAX_INSPECTION_PHOTOS) {
      Alert.alert('Limite atingido', `Máximo de ${MAX_INSPECTION_PHOTOS} fotos por vistoria.`);
      return;
    }
    if (!capturaEmAndamento.enter()) return;
    setCapturandoFoto(true);
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permissão negada', 'É necessário permitir o acesso à câmera para tirar fotos.');
        return;
      }
      const resultado = await capturarFotoGeorreferenciada({
        directoryName: 'fotos',
        filePrefix: 'vistoria',
      });
      if (resultado.cancelado || !resultado.foto) return;
      const outrasFotos = collectInspectionPhotos(perguntas.filter(p => p.tipo === 'foto' && p.id !== perguntaId).map(p => respostas[p.id]));
      const novasFotos = changePhotoAnswer(decodePhotoAnswer(respostas[perguntaId]), resultado.foto.uri, replaceIndex, outrasFotos);
      setResposta(perguntaId, encodePhotoAnswer(novasFotos));
      if (resultado.foto.avisoCarimbo) {
        Alert.alert('Foto salva sem carimbo visual', resultado.foto.avisoCarimbo);
      } else if (resultado.foto.semGeorreferencia) {
        Alert.alert('Foto sem localização', 'A foto foi salva com o aviso de localização indisponível. Verifique o GPS e a permissão de localização para tentar novamente.');
      }
    } catch {
      Alert.alert('Não foi possível registrar a foto', 'Tente novamente.');
    } finally {
      capturaEmAndamento.release();
      setCapturandoFoto(false);
    }
  };

  const finalizar = async () => {
    // Verifica obrigatórias
    const pendente = perguntasVisiveis.find(p => erroValidacaoPergunta(p, respostasVisiveis[p.id]));
    if (pendente) {
      Alert.alert('Revise a resposta', `${pendente.texto}\n\n${erroValidacaoPergunta(pendente, respostasVisiveis[pendente.id])}`);
      const idx = perguntasVisiveis.indexOf(pendente);
      setStep(idx);
      return;
    }
    const justificativaPendente = perguntasVisiveis.find(p => {
      const respostaId = respostasVisiveis[p.id];
      if (!opcaoRequerJustificativaTecnica(p, respostaId)) return false;
      return !String(respostas[getObservacaoCondicionalRiscoKey(p.id)] ?? '').trim();
    });
    if (justificativaPendente) {
      Alert.alert('Justificativa obrigatória', `Justifique a resposta "Inexistente" em: "${justificativaPendente.texto}"`);
      const idx = perguntasVisiveis.indexOf(justificativaPendente);
      setStep(idx);
      return;
    }

    if (formalTrainingMode && (isExpired() || !(await revalidate()))) {
      await exit();
      router.replace('/(auth)/treinamento');
      return;
    }

    if (finalizacaoEmAndamento.current) return;
    finalizacaoEmAndamento.current = true;
    setSalvando(true);
    // Fase 1: gravar no aparelho. Só uma falha aqui permite tentar de novo.
    let salva;
    try {
      if (!activeProfile?.uid) throw new Error('Perfil não carregado — tente novamente.');

      const { nivel, pontuacao, calculo } = calcularNivelRisco(perguntasVisiveis, respostasVisiveis);
      const agora = new Date().toISOString();

      // UUID via crypto (Hermes suporta desde RN 0.73+)
      const id = generateUUID();

      // A primeira foto é a miniatura principal; as demais seguem na fila genérica
      // de evidências para persistência e upload offline-first.
      const fotosRespondidas = collectInspectionPhotos(perguntas
        .filter(p => p.tipo === 'foto')
        .map(p => respostasVisiveis[p.id]));
      if (fotosRespondidas.length > MAX_INSPECTION_PHOTOS) throw new Error(`Máximo de ${MAX_INSPECTION_PHOTOS} fotos por vistoria. Remova as fotos excedentes antes de concluir.`);
      const fotoUri = fotosRespondidas[0] || null;
      const fotosAdicionais = fotosRespondidas.slice(1);

      const municipioVistoria = params.municipio || activeProfile?.municipio || '';
      const coordenadasVistoria = normalizeCoordinatePair(params.lat, params.lng);
      const vistoriaLocal = {
        id,
        agente_uid: activeProfile.uid,
        agente_nome: activeProfile.name || 'Agente',
        municipio: municipioVistoria,
        municipio_agente: activeProfile?.municipio || null,
        endereco_rua: params.rua || '',
        endereco_numero: params.numero || '',
        endereco_bairro: params.bairro || '',
        endereco_cep: params.cep || null,
        responsavel_nome: params.responsavelNome || null,
        latitude: coordenadasVistoria?.latitude ?? null,
        longitude: coordenadasVistoria?.longitude ?? null,
        data_vistoria: agora,
        formulario_id: params.formularioId,
        formulario_versao: parseInt(params.formularioVersao || '1') || 1,
        respostas_json: JSON.stringify(params.referenciaLocal
          ? { ...respostasVisiveis, [REFERENCIA_LOCAL_ID]: params.referenciaLocal }
          : respostasVisiveis),
        calculo_json: JSON.stringify(calculo),
        nivel_risco: nivel,
        pontuacao_total: pontuacao,
        foto_url: fotoUri,
        fotos_urls: fotosAdicionais.length ? JSON.stringify(fotosAdicionais) : null,
        laudo_url: null,
        laudo_gerado_em: null,
        feita_online: isolatedMode ? 0 : isConnected ? 1 : 0,
        modo_treinamento: isolatedMode ? 1 : 0,
        training_class_id: formalTrainingMode ? trainingSession?.classId ?? null : null,
        training_participant_id: formalTrainingMode ? trainingSession?.participantId ?? null : null,
        criado_em: agora,
      };

      // 1. Salvar localmente primeiro (garante zero perda de dados)
      if (isolatedMode) insertTrainingVistoria(vistoriaLocal);
      else insertVistoria(vistoriaLocal);
      logger.info('vistoria', isolatedMode ? `Vistoria de treinamento salva somente no aparelho - nível ${nivel}` : `Vistoria salva localmente - nível ${nivel}`, {
        id,
        endereco: descreverEndereco(params.rua, params.numero, null, params.referenciaLocal),
        pontuacao,
        formulario: params.formularioId,
      });
      if (!isolatedMode) {
        registrarAuditoria({
          acao: 'vistoria_criada',
          adminUid: activeProfile.uid,
          adminNome: activeProfile.name || '—',
          adminRole: activeProfile.role,
          municipio: municipioVistoria,
          organizationId: activeProfile.organizationId ?? null,
          alvoId: id,
          detalhes: { nivel_risco: nivel, formulario_id: params.formularioId },
        });
        notificarVistoriaSalva(
          descreverEndereco(params.rua, params.numero, null, params.referenciaLocal),
          nivel
        ).catch(() => null);
      }

      salva = { id, nivel, pontuacao, calculo, fotoUri, fotosAdicionais, municipio: municipioVistoria, vistoriaLocal };
    } catch (e: any) {
      logger.error('vistoria', 'Erro crítico ao salvar vistoria', { erro: e?.message });
      Alert.alert('Erro ao salvar', e?.message || 'Não foi possível salvar a vistoria. Tente novamente.');
      finalizacaoEmAndamento.current = false;
      setSalvando(false);
      return;
    }

    // A partir daqui a vistoria existe no aparelho: o rascunho some já, e a trava
    // continua ativa para que um segundo toque não crie outra vistoria.
    rascunhoDescartado.current = true;
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    AsyncStorage.removeItem(draftKey).catch(() => null);

    const { id, nivel, pontuacao, calculo, fotoUri, fotosAdicionais, vistoriaLocal } = salva;

    if (params.agendamentoId && !isolatedMode) {
      try {
        updateAgendamentoVistoriaId(params.agendamentoId, id);
      } catch {
        // não crítico — agendamento pode ser sincronizado depois
      }
    }

    // Fase 2: envio imediato. Nenhuma falha aqui desfaz o que foi salvo.
    const enviar = async () => {
      // O limite vale para o envio, nunca para a gravação local.
      if (activeProfile?.uid) {
        const { allowed, message, reason } = await checkRateLimit('criar_vistoria');
        if (!allowed) {
          const aviso = message || 'Muitas vistorias criadas hoje. Aguarde para continuar.';
          markErroSync(id, aviso);
          Alert.alert(
            reason === 'unavailable' ? 'Vistoria salva no aparelho' : 'Limite atingido',
            `${aviso} A vistoria está salva no aparelho e ficará pendente de envio.`,
          );
          return;
        }
      }
      // Primeiro cria a vistoria e aloca o protocolo. A autorização de upload
      // só existe depois disso; tentar subir a foto antes fazia o Storage negar
      // a mídia e o protocolo acabava salvo sem as evidências.
      const mediaManifest = await prepareInspectionMedia(vistoriaLocal);
      const { data, error } = await supabase.rpc('sync_finalized_inspection', { p_inspection: {
        id,
        agenteUid: vistoriaLocal.agente_uid,
        agenteNome: vistoriaLocal.agente_nome,
        municipio: vistoriaLocal.municipio,
        municipio_agente: vistoriaLocal.municipio_agente,
        enderecoRua: vistoriaLocal.endereco_rua,
        enderecoNumero: vistoriaLocal.endereco_numero,
        enderecoBairro: vistoriaLocal.endereco_bairro,
        enderecoCep: vistoriaLocal.endereco_cep,
        responsavelNome: vistoriaLocal.responsavel_nome,
        latitude: vistoriaLocal.latitude ?? null,
        longitude: vistoriaLocal.longitude ?? null,
        dataVistoria: vistoriaLocal.data_vistoria,
        formularioId: vistoriaLocal.formulario_id,
        formularioVersao: vistoriaLocal.formulario_versao,
        respostasJson: JSON.stringify(stripLocalMediaReferences(JSON.parse(vistoriaLocal.respostas_json))),
        calculoRisco: calculo,
        nivelRisco: nivel,
        pontuacaoTotal: pontuacao,
        endereco: descreverEndereco(params.rua, params.numero, params.bairro, params.referenciaLocal),
        fotoUrl: null,
        fotosUrls: [],
        media_manifest: mediaManifest,
        status: 'concluida',
      }});
      if (!error) {
        if (typeof data?.protocol === 'string') storeOfficialProtocol(id, data.protocol);
        // Regrava o solicitante após a alocação do protocolo. Isso protege o
        // dado caso uma versão anterior do servidor retorne cedo por já haver
        // protocolo para este mesmo ID.
        if (vistoriaLocal.responsavel_nome) {
          const { error: requesterError } = await supabase.rpc('update_inspection_requester', {
            p_inspection_id: id,
            p_requester_name: vistoriaLocal.responsavel_nome,
          });
          if (requesterError) logger.warn('sync', 'Solicitante ficará pendente para nova sincronização', { id, erro: requesterError.message });
        }
        const imagensLocais = [fotoUri, ...fotosAdicionais].filter((uri): uri is string => Boolean(uri));
        if (imagensLocais.length === 0) {
          markSincronizado(id);
          logger.info('sync', `Vistoria sincronizada imediatamente apos salvar`, { id });
        } else {
          const imagensRemotas: string[] = [];
          for (const imagem of imagensLocais) {
            try {
              imagensRemotas.push(imagem.startsWith('file://') ? await uploadImageFromLocalUri(imagem, id) : imagem);
            } catch (cause: any) {
              logger.warn('sync', 'Foto ficará pendente para nova sincronização', { id, erro: cause?.message });
              break;
            }
          }
          if (imagensRemotas.length === imagensLocais.length) {
            const finishedManifest = await finishInspectionMedia({ ...vistoriaLocal, foto_url: imagensRemotas[0] ?? null, fotos_urls: JSON.stringify(imagensRemotas.slice(1)) }, mediaManifest);
            const { error: mediaError } = await supabase.rpc('update_inspection_media', {
              p_inspection_id: id,
              p_primary_photo: imagensRemotas[0] ?? null,
              p_extra_photos: imagensRemotas.slice(1),
              p_media_manifest: finishedManifest,
            });
            if (!mediaError) {
              updateVistoriaMedia(id, imagensRemotas[0] ?? null, imagensRemotas.slice(1));
              markSincronizado(id);
            } else {
              markErroSync(id, subscriptionLimitSyncMessage(mediaError));
            }
          } else {
            // Keep successful uploads locally so a retry sends only missing files.
            // The original order is preserved, including any still-local slots.
            const mixedMedia = imagensLocais.map((uri, index) => imagensRemotas[index] ?? uri);
            updateVistoriaMedia(id, mixedMedia[0] ?? null, mixedMedia.slice(1));
            const partialManifest = await finishInspectionMedia({ ...vistoriaLocal, foto_url: mixedMedia[0] ?? null, fotos_urls: JSON.stringify(mixedMedia.slice(1)) }, mediaManifest);
            if (imagensRemotas.length > 0) {
              await supabase.rpc('update_inspection_media', {
                p_inspection_id: id, p_primary_photo: imagensRemotas[0], p_extra_photos: imagensRemotas.slice(1), p_media_manifest: partialManifest,
              });
            }
            markErroSync(id, 'Dados enviados; mídia local pendente de upload.');
          }
        }
      } else {
        // Sem este estado local, a falha imediata ficava apenas no log e a
        // pessoa não conseguia identificar por que o protocolo não chegou.
        markErroSync(id, subscriptionLimitSyncMessage(error));
        logger.warn('sync', `Falha no sync imediato — ficará pendente`, { id, erro: error.message });
      }

      // Vincular agendamento à vistoria criada e marcar como concluído
      if (params.agendamentoId) {
        try {
          await supabase.rpc('transition_operational_appointment', {
            p_id: params.agendamentoId,
            p_status: 'concluido',
            p_inspection_id: id,
          });
        } catch {
          // não crítico — agendamento pode ser sincronizado depois
        }
      }
    };

    // A trava dura até o envio terminar, mesmo depois de a tela parar de
    // esperar: a fila não pode mandar a mesma vistoria em paralelo.
    const enviarSobTrava = () => withInspectionSyncLock(id, async () => {
      if (getVistoriaById(id)?.sincronizado === 1) return;
      try {
        await enviar();
      } catch (e: any) {
        logger.warn('sync', 'Falha no envio imediato; a vistoria ficará pendente', { id, erro: e?.message });
        markErroSync(id, e?.message || 'Envio pendente.');
      }
    });

    if (isConnected && !isolatedMode) {
      let limiteEspera: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          enviarSobTrava(),
          new Promise<void>(resolve => { limiteEspera = setTimeout(resolve, ESPERA_MAXIMA_ENVIO_MS); }),
        ]);
      } catch {
        // só chega aqui se nem o erro pôde ser anotado: segue não sincronizada
      } finally {
        if (limiteEspera) clearTimeout(limiteEspera);
      }
    } else {
      logger.info('vistoria', isolatedMode ? `Treinamento - vistoria mantida somente no aparelho` : `Offline - vistoria ficará pendente de sincronização`, { id });
    }

    router.replace({
      pathname: '/(panel)/inspecoes/resultado',
      params: { id, formularioId: params.formularioId, nivelRisco: nivel, pontuacao: pontuacao.toString(), offline: isolatedMode || !isConnected ? '1' : '0', municipio: salva.municipio, treinamento: formalTrainingMode ? '1' : '0', teste: testMode ? '1' : '0' }
    });
  };

  const avancar = () => {
    if (!podeAvancar()) {
      if ((justificativaTecnicaObrigatoriaAtiva || observacaoCondicionalObrigatoriaAtiva) && !observacaoCondicionalValor.trim()) {
        Alert.alert('Justificativa obrigatória', 'Justifique a condição observada em campo para continuar.');
        return;
      }
      Alert.alert('Revise a resposta', erroValidacaoPergunta(perguntaAtual, resposta) || 'Responda esta pergunta para continuar.');
      return;
    }
    Keyboard.dismiss();
    if (safeStep < totalPerguntas - 1) setStep(safeStep + 1);
    else finalizar();
  };

  const referencias = imagensDaPergunta(configFormularioId, perguntaAtual);
  const referenciaDestaque = referencias.find(item => item.chave === 'exemplo')
    ?? referencias.find(item => item.chave === resposta)
    ?? referencias[0];
  const referenciaNoVisor = referenciaAberta === null ? undefined : referencias[referenciaAberta];
  const abrirReferencia = (indice: number | null) => {
    setReferenciaAproximada(false);
    setReferenciaAberta(indice);
  };
  // Cor do banner vem dos tokens do tema; R1 cobre o estado antes da primeira resposta.
  const nivelBanner = (apresentacaoRiscoAtual?.nivelCompatibilidade ?? 'r1').toUpperCase() as RiskCode;
  // Risco oficial usa o selo do kit; metodologias próprias (árvore) mantêm ícone e rótulo.
  const codigoRisco = apresentacaoRiscoAtual && /^r[1-4]$/.test(apresentacaoRiscoAtual.codigo)
    ? apresentacaoRiscoAtual.codigo.toUpperCase() as RiskCode
    : null;

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <LoadingState message="Preparando a avaliação técnica..." />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={[styles.container, { backgroundColor: theme.background }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <AppHeader
        title={params.formularioTitulo || 'Avaliação técnica'}
        subtitle={testMode
          ? 'Vistoria de teste · somente neste aparelho'
          : [params.rua, params.numero].filter(Boolean).join(', ') || 'Coleta de campo'}
        backIcon="x"
        onBack={() => setSairAberto(true)}
        actionIcon="check-circle"
        actionTone="success"
        actionLabel="Rascunho salvo neste aparelho"
        onAction={() => Alert.alert('Salvo automaticamente', 'As respostas ficam guardadas neste aparelho a cada resposta. Se sair, você pode continuar depois.')}
        style={{ paddingTop: insets.top + Spacing[2], minHeight: insets.top + 56 }}
      />

      <View style={styles.progressDock}>
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={`Pergunta ${safeStep + 1} de ${totalPerguntas}`}
          accessibilityValue={{ min: 0, max: totalPerguntas, now: safeStep + 1 }}
        >
          <View style={[styles.questionProgress, { backgroundColor: theme.border }]}>
            <View style={[styles.questionProgressFill, { backgroundColor: theme.primary, width: `${progress * 100}%` }]} />
          </View>
          <View style={styles.progressTexts}>
            <Text style={[styles.progressLabel, { color: theme.textSecondary, flexShrink: 0 }]}>
              {`Pergunta ${safeStep + 1} de ${totalPerguntas}`}
              {elementoAtual ? ` · elemento ${elementoAtual.atual} de ${elementoAtual.total}` : ''}
            </Text>
            {perguntaAtual?.grupo && new Set(perguntasVisiveis.map(p => p.grupo).filter(Boolean)).size > 1 ? <Text style={[styles.progressLabel, { color: theme.textSecondary, flex: 1, textAlign: 'right' }]} numberOfLines={1}>{perguntaAtual.grupo}</Text> : null}
          </View>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {perguntaAtual && (
          <>

            <Text style={[styles.question, { color: theme.text }]}>
              {perguntaAtual.texto}
              {perguntaAtual.obrigatoria && <Text style={{ color: theme.error }}> *</Text>}
            </Text>
            {perguntaAtual.descricao && (
              <Text style={[styles.questionDesc, { color: theme.textSecondary }]}>{perguntaAtual.descricao}</Text>
            )}
            {/* Instrução da fase: explicação, fica abaixo da pergunta */}
            {perguntaAtual.instrucao && (
              <Text style={[styles.instrucao, { color: theme.textSecondary }]}>{perguntaAtual.instrucao}</Text>
            )}

            {referenciaDestaque && (
              <View>
                <View style={[styles.refFrame, styles.refFrameRound, { backgroundColor: theme.sunken }]}>
                  <DesenhoReferencia item={referenciaDestaque} />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Ampliar imagem de referência"
                    onPress={() => { Keyboard.dismiss(); abrirReferencia(referencias.indexOf(referenciaDestaque)); }}
                    style={styles.refLupa}
                    hitSlop={8}
                  >
                    <Feather name="search" size={18} color="#FFFFFF" />
                  </Pressable>
                </View>
                <Text style={[styles.refLegend, { color: theme.textSecondary, marginTop: Spacing[2] }]}>
                  {referenciaDestaque.titulo ? `Imagem de referência · ${referenciaDestaque.titulo}` : 'Imagem de referência'}
                </Text>
              </View>
            )}

            {/* CARDS / MULTIPLA ESCOLHA */}
            {(perguntaAtual.tipo === 'cards' || perguntaAtual.tipo === 'multipla_escolha') && (
              <View style={[styles.optionsGrid, { backgroundColor: theme.surface }]} accessibilityRole={perguntaAtual.multiplaSelecao ? undefined : 'radiogroup'} accessibilityLabel={perguntaAtual.texto}>
                {perguntaAtual.opcoes.map(op => {
                  const sel = perguntaAtual.multiplaSelecao
                    ? lerSelecaoMultipla(resposta).includes(op.id)
                    : resposta === op.id;
                  const desenho = desenhoDaOpcao(configFormularioId, perguntaAtual.id, op);
                  return (
                    <TouchableOpacity
                      key={op.id}
                      accessibilityRole={perguntaAtual.multiplaSelecao ? 'checkbox' : 'radio'}
                      accessibilityState={{ checked: sel, selected: sel }}
                      accessibilityLabel={op.descricao ? `${op.texto}. ${op.descricao}` : op.texto}
                      style={[
                        styles.optionCard,
                        { backgroundColor: sel ? theme.secondary : theme.surface, borderBottomColor: theme.divider }
                      ]}
                      onPress={() => setResposta(perguntaAtual.id, perguntaAtual.multiplaSelecao
                        ? alternarSelecaoMultipla(resposta, op.id, perguntaAtual.opcoes)
                        : op.id)}
                    >
                      {/* Imagem de referência: SVG inline (prioridade) ou PNG local/URL */}
                      {desenho
                        ? <SvgXml xml={desenho} width={56} height={40} style={styles.optionSvg} />
                        : op.imagemLocal && (
                          FORM_IMAGES[op.imagemLocal]
                            ? <Image source={FORM_IMAGES[op.imagemLocal]} style={styles.optionImage} resizeMode="cover" />
                            : (op.imagemLocal.startsWith('http'))
                              ? <Image source={{ uri: op.imagemLocal }} style={styles.optionImage} resizeMode="cover" />
                              : null
                        )
                      }
                      <View style={styles.optionCopy}>
                        <Text style={[styles.optionText, { color: theme.text }]}>{op.texto}</Text>
                        {op.descricao ? <Text style={[styles.optionDesc, { color: theme.textSecondary }]}>{op.descricao}</Text> : null}
                      </View>
                      {perguntaAtual.multiplaSelecao ? (
                        <View style={[styles.marca, { borderColor: sel ? theme.primary : theme.border }]}>
                          {sel ? <Text style={[styles.marcaX, { color: theme.primary }]}>X</Text> : null}
                        </View>
                      ) : sel ? <Feather name="check-circle" size={22} color={theme.primary} /> : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {observacaoCondicionalAtiva && (
              <View style={[styles.conditionalNote, { backgroundColor: theme.surfaceHighlight, borderColor: theme.border }]}>
                <View style={styles.conditionalNoteHeader}>
                  <Feather name="edit-3" size={15} color={theme.primary} />
                  <Text style={[styles.conditionalNoteTitle, { color: theme.text }]}>
                    {justificativaTecnicaObrigatoriaAtiva
                      ? (opcaoSelecionada?.justificativaTitulo || 'Justificativa técnica obrigatória')
                      : (observacaoConfig?.titulo || 'Observação técnica da resposta')}
                  </Text>
                </View>
                <Text style={[styles.conditionalNoteDesc, { color: theme.textSecondary }]}>
                  {justificativaTecnicaObrigatoriaAtiva
                    ? (opcaoSelecionada?.justificativaDescricao || `Explique tecnicamente a condição observada em campo: ${perguntaAtual.texto} — ${opcaoSelecionada?.texto || resposta}.`)
                    : observacaoCondicionalObrigatoriaAtiva
                      ? (observacaoConfig?.descricao || `Descreva tecnicamente a condição observada em campo: ${perguntaAtual.texto} — ${opcaoSelecionada?.texto || resposta}.`)
                      : `Campo opcional para complementar: ${perguntaAtual.texto} — ${opcaoSelecionada?.texto || resposta}.`}
                </Text>
                <TextInput
                  style={[styles.conditionalNoteInput, { backgroundColor: theme.background, borderColor: theme.border, color: theme.text }]}
                  multiline
                  numberOfLines={4}
                  placeholder={justificativaTecnicaObrigatoriaAtiva
                    ? (opcaoSelecionada?.justificativaPlaceholder || 'Descreva a evidência observada, o impacto no risco e a orientação dada em campo.')
                    : placeholderObservacaoCondicional()}
                  placeholderTextColor={theme.textSecondary}
                  value={observacaoCondicionalValor}
                  onChangeText={t => setResposta(observacaoCondicionalKey, t)}
                  textAlignVertical="top"
                />
              </View>
            )}

            {/* TEXTO LIVRE */}
            {perguntaAtual.tipo === 'texto' && (
              <>
                <View style={perguntaAtual.tipoEntrada === 'numero_decimal' ? styles.numericInputRow : undefined}>
                  <TextInput
                    style={[
                      styles.textArea,
                      perguntaAtual.tipoEntrada === 'numero_decimal' && styles.numericInput,
                      perguntaAtual.tipoEntrada === 'linha' && styles.textLine,
                      perguntaAtual.textoLongo && styles.textLong,
                      { backgroundColor: theme.surfaceHighlight, borderColor: theme.border, color: theme.text },
                    ]}
                    multiline={perguntaAtual.tipoEntrada !== 'numero_decimal' && perguntaAtual.tipoEntrada !== 'linha'}
                    numberOfLines={perguntaAtual.tipoEntrada === 'numero_decimal' || perguntaAtual.tipoEntrada === 'linha' ? 1 : perguntaAtual.textoLongo ? 14 : 5}
                    keyboardType={perguntaAtual.tipoEntrada === 'numero_decimal' ? 'decimal-pad' : 'default'}
                    placeholder={perguntaAtual.placeholder || 'Digite sua resposta...'}
                    placeholderTextColor={theme.textSecondary}
                    value={resposta || ''}
                    onChangeText={t => setResposta(perguntaAtual.id, t)}
                    textAlignVertical={perguntaAtual.tipoEntrada === 'numero_decimal' || perguntaAtual.tipoEntrada === 'linha' ? 'center' : 'top'}
                  />
                  {perguntaAtual.unidade && (
                    <View style={[styles.unitBadge, { backgroundColor: theme.iconBackground, borderColor: theme.border }]}>
                      <Text style={[styles.unitText, { color: theme.text }]}>{perguntaAtual.unidade}</Text>
                    </View>
                  )}
                </View>
                {perguntaAtual.calculoDerivado === 'raio_alvo_1_5x' && calcularRaioAlvoArvore(resposta) !== null && (
                  <View style={[styles.derivedInfo, { backgroundColor: theme.iconBackground, borderColor: theme.border }]}>
                    <Feather name="target" size={16} color={theme.primary} />
                    <Text style={[styles.derivedInfoText, { color: theme.text }]}>Raio de referência dos alvos: {calcularRaioAlvoArvore(resposta)} m</Text>
                  </View>
                )}
                {!!resposta && erroValidacaoPergunta(perguntaAtual, resposta) && (
                  <Text style={[styles.validationError, { color: theme.error }]}>{erroValidacaoPergunta(perguntaAtual, resposta)}</Text>
                )}
              </>
            )}

            {/* FOTO */}
            {perguntaAtual.tipo === 'foto' && (
              <View>
                {capturandoFoto && <Text accessibilityLiveRegion="polite" style={{ color: theme.textSecondary, marginBottom: 8 }}>Preparando foto e localização…</Text>}
                <InspectionPhotoGallery
                  photos={decodePhotoAnswer(resposta).map((uri, index) => ({ id: String(index), uri }))}
                  totalCount={collectInspectionPhotos(perguntas.filter(p => p.tipo === 'foto').map(p => respostas[p.id])).length}
                  busy={capturandoFoto || salvando}
                  onAdd={() => void tirarFoto(perguntaAtual.id)}
                  onReplace={index => void tirarFoto(perguntaAtual.id, Number(index))}
                  onRemove={index => Alert.alert('Remover foto?', 'A foto será removida desta vistoria.', [
                    { text: 'Cancelar', style: 'cancel' },
                    { text: 'Remover', style: 'destructive', onPress: () => setResposta(perguntaAtual.id, encodePhotoAnswer(decodePhotoAnswer(resposta).filter((_, i) => i !== Number(index)))) },
                  ])}
                />
              </View>
            )}
          </>
        )}

        {totalPerguntas === 0 && !loading && (
          <EmptyState
            icon="file-text"
            title="Formulário sem perguntas"
            description="Este modelo ainda não está pronto para uso. Solicite a revisão de um administrador."
          />
        )}
      </ScrollView>

      <View style={[styles.footer, { backgroundColor: theme.background, borderTopColor: theme.border, paddingBottom: Math.max(insets.bottom, Spacing[4]) }]}>
        {/* Banner de risco em tempo real — aparece após primeira resposta */}
        {riscoAtual && apresentacaoRiscoAtual && (!classificacaoDoVistoriador || riscoAtual.pontuacao > 0) && (
          <Animated.View
            style={[
              styles.riscoBanner,
              {
                backgroundColor: theme[`risco${nivelBanner}Light`],
                borderColor: theme[`risco${nivelBanner}Text`],
                opacity: riscoAnim,
                transform: [{ translateY: riscoAnim.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
              },
            ]}
          >
            {codigoRisco
              ? <RiskBadge code={codigoRisco} size={24} />
              : <Feather name={apresentacaoRiscoAtual.codigo === 'risco_iminente' || riscoAtual.nivel === 'r4' || riscoAtual.nivel === 'r3' ? 'alert-triangle' : 'shield'} size={16} color={theme[`risco${nivelBanner}Text`]} />}
            <Text style={[styles.riscoBannerLabel, { color: theme.textSecondary }]}>
              {classificacaoDoVistoriador ? 'Classificação do vistoriador' : 'Risco atual'}
            </Text>
            <Text style={[styles.riscoBannerNivel, { color: theme.text }]}>
              {apresentacaoRiscoAtual.label}{classificacaoDoVistoriador ? '' : ` · ${riscoAtual.pontuacao.toLocaleString('pt-BR')} pontos`}
            </Text>
          </Animated.View>
        )}
        <View style={styles.footerActions}>
          {step > 0 && (
            <Pressable
              onPress={() => { Keyboard.dismiss(); setStep(Math.max(0, safeStep - 1)); }}
              accessibilityRole="button"
              accessibilityLabel="Pergunta anterior"
              style={({ pressed }) => [styles.prevButton, { backgroundColor: theme.primaryLight }, pressed && { opacity: 0.72 }]}
            >
              <Feather name="chevron-left" size={26} color={theme.primaryText} />
            </Pressable>
          )}
          <Button
            label={safeStep < totalPerguntas - 1 ? 'Próxima' : 'Ver resultado'}
            onPress={avancar}
            loading={salvando}
            disabled={capturandoFoto}
            style={styles.nextAction}
          />
        </View>
      </View>

      <Modal visible={Boolean(referenciaNoVisor)} transparent animationType="fade" onRequestClose={() => abrirReferencia(null)}>
        {referenciaNoVisor && referenciaAberta !== null && (
          <View style={[styles.zoomRoot, { backgroundColor: theme.overlay }]}>
            <View style={[styles.zoomCard, { backgroundColor: theme.surface, paddingBottom: Math.max(insets.bottom, Spacing[4]) }]}>
              <Text style={[styles.refLegend, styles.zoomText, { color: theme.textSecondary }]}>
                Imagem de referência{referencias.length > 1 ? ` · ${referenciaAberta + 1} de ${referencias.length}` : ''}
              </Text>
              <ScrollView
                key={referenciaNoVisor.chave}
                horizontal
                scrollEnabled={referenciaAproximada}
                onLayout={event => setLarguraVisor(event.nativeEvent.layout.width)}
                style={{ flexGrow: 0, backgroundColor: theme.sunken }}
              >
                <TouchableOpacity
                  activeOpacity={1}
                  accessibilityRole="button"
                  accessibilityLabel={referenciaAproximada ? 'Afastar imagem' : 'Aproximar imagem'}
                  onPress={() => setReferenciaAproximada(valor => !valor)}
                  style={[styles.zoomFrame, { width: larguraVisor * (referenciaAproximada ? 2 : 1) }]}
                >
                  <DesenhoReferencia item={referenciaNoVisor} />
                </TouchableOpacity>
              </ScrollView>
              <Text style={[styles.refLegend, styles.zoomText, { color: theme.textSecondary }]}>
                {referenciaAproximada ? 'Arraste para ver as laterais. Toque para afastar.' : 'Toque na imagem para aproximar.'}
              </Text>
              {referenciaNoVisor.titulo ? <Text style={[styles.zoomText, styles.zoomTitle, { color: theme.text }]}>{referenciaNoVisor.titulo}</Text> : null}
              {referenciaNoVisor.descricao ? <Text style={[styles.zoomText, styles.questionDesc, { color: theme.textSecondary }]}>{referenciaNoVisor.descricao}</Text> : null}
              <View style={styles.zoomActions}>
                {referencias.length > 1 && (
                  <View style={styles.footerActions}>
                    <Button label="Anterior" variant="ghost" disabled={referenciaAberta === 0} onPress={() => abrirReferencia(referenciaAberta - 1)} style={styles.backAction} />
                    <Button label="Próxima" variant="ghost" disabled={referenciaAberta === referencias.length - 1} onPress={() => abrirReferencia(referenciaAberta + 1)} style={styles.backAction} />
                  </View>
                )}
                <Button label="Fechar" onPress={() => abrirReferencia(null)} />
              </View>
            </View>
          </View>
        )}
      </Modal>
      <ConfirmSheet
        visible={sairAberto}
        title="Sair da coleta?"
        description="As respostas ficam salvas como rascunho neste aparelho."
        onDismiss={() => setSairAberto(false)}
        actions={[
          { label: 'Sair e continuar depois', variant: 'primary', onPress: () => { setSairAberto(false); gravarRascunhoPendente(); safeBack(formalTrainingMode ? '/(panel)/treinamento' : '/(panel)/inspecoes/selecao-formulario'); } },
          { label: 'Continuar preenchendo', variant: 'ghost', onPress: () => setSairAberto(false) },
        ]}
      />
    </KeyboardAvoidingView>
  );
}

export default function WizardAvaliacaoScreen() {
  return (
    <FieldThemeProvider>
      <WizardAvaliacaoConteudo />
    </FieldThemeProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: Spacing[4], paddingBottom: Spacing[8], gap: Spacing[4] },
  questionProgress: { height: 4, borderRadius: 2, overflow: 'hidden' },
  questionProgressFill: { height: 4, borderRadius: 2 },
  groupLabel: { flexDirection: 'row', alignItems: 'center', gap: Spacing[2], alignSelf: 'flex-start', paddingHorizontal: Spacing[3], paddingVertical: Spacing[2], borderRadius: SpacingAlias.radiusFull },
  groupText: { fontSize: 13, fontWeight: FontWeight.bold, letterSpacing: 0.6, textTransform: 'uppercase' },
  instrucao: { fontSize: FontSize.base, lineHeight: 21 },
  refFrameRound: { borderRadius: SpacingAlias.radiusLg, overflow: 'hidden' },
  refLupa: { position: 'absolute', top: 10, right: 10, width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(60,60,67,0.75)', alignItems: 'center', justifyContent: 'center' },
  refCard: { borderRadius: SpacingAlias.radiusLg, borderWidth: 1, overflow: 'hidden' },
  refFrame: { width: '100%', aspectRatio: 16 / 9 },
  refImage: { width: '100%', height: '100%' },
  refFooter: { flexDirection: 'row', alignItems: 'center', gap: Spacing[3], paddingHorizontal: Spacing[3], paddingVertical: Spacing[2] },
  refLegend: { flex: 1, fontSize: 13, lineHeight: 18 },
  zoomRoot: { flex: 1, justifyContent: 'flex-end' },
  zoomCard: { borderTopLeftRadius: SpacingAlias.radiusXl, borderTopRightRadius: SpacingAlias.radiusXl, paddingTop: Spacing[4], gap: Spacing[2] },
  zoomFrame: { height: 260 },
  zoomText: { flex: 0, paddingHorizontal: Spacing[4] },
  zoomTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
  zoomActions: { paddingHorizontal: Spacing[4], paddingTop: Spacing[2], gap: Spacing[2] },
  question: { ...TextStyles.title2 },
  progressTexts: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginTop: 6 },
  progressLabel: { ...TextStyles.footnote },
  questionDesc: { fontSize: FontSize.base, lineHeight: 20 },
  optionsGrid: { borderRadius: SpacingAlias.radiusLg, overflow: 'hidden' },
  optionCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing[3], paddingHorizontal: Spacing[4], paddingVertical: Spacing[2] + 2, minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth },
  optionCopy: { flex: 1, minWidth: 0 },

  optionImage: { width: 56, height: 40, borderRadius: 6 },
  optionSvg: { width: 56, height: 40, borderRadius: 6, overflow: 'hidden' },
  optionText: { ...TextStyles.body, fontWeight: '500' },
  optionTextLista: { textAlign: 'left', paddingRight: 24 },
  optionDesc: { ...TextStyles.footnote, marginTop: 1 },
  optionDescLista: { textAlign: 'left', marginTop: 4 },
  selectedBadge: { position: 'absolute', top: 8, right: 8, width: 22, height: 22, borderRadius: 11, justifyContent: 'center', alignItems: 'center' },
  conditionalNote: { marginTop: 18, borderRadius: 14, borderWidth: 1, padding: 14 },
  conditionalNoteHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  conditionalNoteTitle: { ...TextStyles.headline },
  conditionalNoteDesc: { ...TextStyles.footnote, marginBottom: 10 },
  conditionalNoteInput: { minHeight: 96, borderRadius: 10, borderWidth: 1, padding: 12, ...TextStyles.body },
  textArea: { borderRadius: 14, borderWidth: 1, padding: 16, ...TextStyles.body, minHeight: 140 },
  textLine: { minHeight: 56 },
  textLong: { minHeight: 320 },
  marca: { width: 26, height: 26, borderWidth: 2, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  marcaX: { fontSize: 16, lineHeight: 20, fontWeight: '800' },
  numericInputRow: { flexDirection: 'row', alignItems: 'stretch', gap: 10 },
  numericInput: { flex: 1, minHeight: 56, height: 56 },
  unitBadge: { minWidth: 58, borderRadius: 14, borderWidth: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12 },
  unitText: { ...TextStyles.headline },
  derivedInfo: { marginTop: 12, borderRadius: 12, borderWidth: 1, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  derivedInfoText: { ...TextStyles.subhead, fontWeight: '600', flex: 1 },
  validationError: { fontSize: 13, fontWeight: FontWeight.semibold, marginTop: Spacing[2] },
  footer: { padding: Spacing[4], borderTopWidth: 1 },
  footerActions: { flexDirection: 'row', gap: Spacing[2] },
  backAction: { flex: 1 },
  nextAction: { flex: 1 },
  prevButton: { width: ComponentSize.buttonLg, height: ComponentSize.buttonLg, borderRadius: SpacingAlias.radiusLg, alignItems: 'center', justifyContent: 'center' },
  progressDock: { paddingHorizontal: Spacing[4], paddingTop: Spacing[2], paddingBottom: Spacing[1] },
  riscoBanner: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  riscoBannerLabel: {
    ...TextStyles.footnote,
  },
  riscoBannerNivel: {
    ...TextStyles.subhead,
    fontWeight: '600',
    flex: 1,
    textAlign: 'right',
  },
});
