import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TouchableOpacity,
  ScrollView,
  Alert,
  TextInput,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useTheme } from '../../../context/ThemeContext';
import { supabase } from '../../../utils/supabase';
import { logger } from '../../../utils/logger';
import { generateUUID } from '../../../utils/uuid';
import { LoadingState } from '../../../components/ui/LoadingState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { EmptyState } from '../../../components/ui/EmptyState';
import { AppHeader, Badge, Button, ConfirmSheet, FormField, IconTile, InsetGroup, Segmented, StateBanner } from '../../../components/ui';
import { Spacing } from '../../../constants/Spacing';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TabularNums, TextStyles } from '../../../constants/Typography';
import { useReducedMotion } from '../../../components/ui/useReducedMotion';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';

// ─── Types ──────────────────────────────────────────────────────────────────

type TipoPergunta = 'cards' | 'multipla_escolha' | 'texto' | 'foto';

interface OpcaoModel {
  id: string;
  texto: string;
  pesoRisco: number;
}

interface PerguntaModel {
  id: string;
  texto: string;
  tipo: TipoPergunta;
  obrigatoria: boolean;
  grupo: string;
  opcoes: OpcaoModel[];
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function gerarId(): string {
  return generateUUID();
}

function perguntaVazia(): PerguntaModel {
  return {
    id: gerarId(),
    texto: '',
    tipo: 'cards',
    obrigatoria: false,
    grupo: '',
    opcoes: [],
  };
}

function opcaoVazia(): OpcaoModel {
  return { id: gerarId(), texto: '', pesoRisco: 0 };
}

const TIPO_LABELS: Record<TipoPergunta, string> = {
  cards: 'Cartões',
  multipla_escolha: 'Lista',
  texto: 'Texto',
  foto: 'Foto',
};

const TIPO_ICONS: Record<TipoPergunta, string> = {
  cards: 'grid',
  multipla_escolha: 'list',
  texto: 'type',
  foto: 'camera',
};

// ─── Component ───────────────────────────────────────────────────────────────

export default function EditorPerguntasScreen() {
  const { theme } = useTheme();
  const reduzirMovimento = useReducedMotion();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const params = useLocalSearchParams<{ id: string; titulo: string }>();
  const formId = params.id as string;
  const formTitulo = params.titulo as string;

  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [perguntas, setPerguntas] = useState<PerguntaModel[]>([]);
  const [statusForm, setStatusForm] = useState<string>('rascunho');
  const [versaoAtual, setVersaoAtual] = useState<number>(1);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [previewVisible, setPreviewVisible] = useState(false);
  const [classificacao, setClassificacao] = useState<any>(null);
  const [tipoCalculo, setTipoCalculo] = useState<string>('soma_total');
  const [erro, setErro] = useState<string | null>(null);
  const [reordenando, setReordenando] = useState(false);
  const [erroPergunta, setErroPergunta] = useState<string | null>(null);
  const [removerIdx, setRemoverIdx] = useState<number | null>(null);

  // ── Load ──────────────────────────────────────────────────────────────────

  useEffect(() => {
    carregarFormulario();
  }, [formId]);

  const carregarFormulario = async () => {
    setLoading(true);
    setErro(null);
    try {
      const { data, error } = await supabase
        .from('formularios')
        .select('perguntas, status, versao, classificacao, "tipoCalculo"')
        .eq('id', formId)
        .single();

      if (error) throw error;

      const raw = data?.perguntas;
      const lista: PerguntaModel[] = Array.isArray(raw)
        // Mantém os campos que esta tela não edita (piso, condição, desenho).
        ? raw.map((p: any) => ({
            ...p,
            id: p.id ?? gerarId(),
            texto: p.texto ?? '',
            tipo: p.tipo ?? 'cards',
            obrigatoria: p.obrigatoria ?? false,
            grupo: p.grupo ?? '',
            opcoes: Array.isArray(p.opcoes)
              ? p.opcoes.map((o: any) => ({
                  ...o,
                  id: o.id ?? gerarId(),
                  texto: o.texto ?? '',
                  pesoRisco: typeof o.pesoRisco === 'number' ? o.pesoRisco : 0,
                }))
              : [],
          }))
        : [];

      setPerguntas(lista);
      setStatusForm(data?.status ?? 'rascunho');
      setVersaoAtual(data?.versao ?? 1);
      setClassificacao(data?.classificacao ?? null);
      setTipoCalculo((data as any)?.tipoCalculo ?? 'soma_total');
    } catch (e: any) {
      logger.error('form', 'Erro ao carregar perguntas', { erro: String(e) });
      setErro('Não foi possível carregar as perguntas.');
    } finally {
      setLoading(false);
    }
  };

  // ── Save ──────────────────────────────────────────────────────────────────

  const salvar = async () => {
    const invalidIdx = perguntas.findIndex(p => {
      const precisaOpcoes = p.tipo === 'cards' || p.tipo === 'multipla_escolha';
      return !p.texto.trim() || (precisaOpcoes && (p.opcoes.length === 0 || p.opcoes.some(o => !o.texto.trim())));
    });
    if (invalidIdx >= 0) {
      setEditingIdx(invalidIdx);
      setErroPergunta(`Revise a pergunta ${invalidIdx + 1}. Informe o texto${perguntas[invalidIdx].tipo === 'cards' || perguntas[invalidIdx].tipo === 'multipla_escolha' ? ' e todas as opções de resposta' : ''}.`);
      return;
    }
    setErroPergunta(null);
    setSalvando(true);
    try {
      const { data: novaVersao, error } = await supabase.rpc('update_operational_form_questions', {
        p_id: formId,
        p_perguntas: perguntas,
        p_tipo_calculo: tipoCalculo,
        p_classificacao: classificacao,
      });

      if (error) throw error;

      setVersaoAtual(novaVersao);
      logger.info('form', 'Perguntas salvas', {
        id: formId,
        qtd: perguntas.length,
        versao: novaVersao,
      });

      Alert.alert(
        'Salvo!',
        statusForm === 'publicado'
          ? `Formulário atualizado para v${novaVersao}.`
          : 'Perguntas salvas com sucesso.',
        [{ text: 'OK', onPress: () => router.back() }]
      );
    } catch (e: any) {
      logger.error('form', 'Erro ao salvar perguntas', { erro: String(e) });
      Alert.alert('Erro', 'Não foi possível salvar. Tente novamente.');
    } finally {
      setSalvando(false);
    }
  };

  // ── Question CRUD ─────────────────────────────────────────────────────────

  const adicionarPergunta = () => {
    const nova = perguntaVazia();
    const novaLista = [...perguntas, nova];
    setPerguntas(novaLista);
    setEditingIdx(novaLista.length - 1);
  };

  const deletarPergunta = (idx: number) => setRemoverIdx(idx);

  const confirmarRemocao = () => {
    const idx = removerIdx;
    setRemoverIdx(null);
    if (idx === null) return;
    const novaLista = perguntas.filter((_, i) => i !== idx);
    setPerguntas(novaLista);
    if (editingIdx === idx) setEditingIdx(null);
    else if (editingIdx !== null && editingIdx > idx) setEditingIdx(editingIdx - 1);
  };

  const moverCima = (idx: number) => {
    if (idx === 0) return;
    const novaLista = [...perguntas];
    [novaLista[idx - 1], novaLista[idx]] = [novaLista[idx], novaLista[idx - 1]];
    setPerguntas(novaLista);
    if (editingIdx === idx) setEditingIdx(idx - 1);
    else if (editingIdx === idx - 1) setEditingIdx(idx);
  };

  const moverBaixo = (idx: number) => {
    if (idx === perguntas.length - 1) return;
    const novaLista = [...perguntas];
    [novaLista[idx], novaLista[idx + 1]] = [novaLista[idx + 1], novaLista[idx]];
    setPerguntas(novaLista);
    if (editingIdx === idx) setEditingIdx(idx + 1);
    else if (editingIdx === idx + 1) setEditingIdx(idx);
  };

  const atualizarPergunta = (idx: number, patch: Partial<PerguntaModel>) => {
    setPerguntas(prev =>
      prev.map((p, i) => (i === idx ? { ...p, ...patch } : p))
    );
  };

  // ── Opcao CRUD ────────────────────────────────────────────────────────────

  const adicionarOpcao = (pergIdx: number) => {
    const p = perguntas[pergIdx];
    atualizarPergunta(pergIdx, { opcoes: [...p.opcoes, opcaoVazia()] });
  };

  const deletarOpcao = (pergIdx: number, opcIdx: number) => {
    const p = perguntas[pergIdx];
    atualizarPergunta(pergIdx, {
      opcoes: p.opcoes.filter((_, i) => i !== opcIdx),
    });
  };

  const atualizarOpcao = (
    pergIdx: number,
    opcIdx: number,
    patch: Partial<OpcaoModel>
  ) => {
    const p = perguntas[pergIdx];
    atualizarPergunta(pergIdx, {
      opcoes: p.opcoes.map((o, i) => (i === opcIdx ? { ...o, ...patch } : o)),
    });
  };

  const ajustarPeso = (pergIdx: number, opcIdx: number, delta: number) => {
    const p = perguntas[pergIdx];
    const atual = p.opcoes[opcIdx].pesoRisco;
    const novo = Math.min(100, Math.max(0, atual + delta));
    atualizarOpcao(pergIdx, opcIdx, { pesoRisco: novo });
  };

  // ─── Render helpers ───────────────────────────────────────────────────────

  const renderTipoBadge = (tipo: TipoPergunta) => (
    <View style={[styles.tipoBadge, { backgroundColor: theme.primarySubtle }]}>
      <Feather name={TIPO_ICONS[tipo] as any} size={11} color={theme.primary} />
      <Text style={[styles.tipoBadgeText, { color: theme.primaryText }]}>
        {TIPO_LABELS[tipo]}
      </Text>
    </View>
  );

  const renderOpcaoRow = (
    pergIdx: number,
    opc: OpcaoModel,
    opcIdx: number
  ) => (
    <View
      key={opc.id}
      style={[styles.opcaoRow, { borderBottomColor: theme.divider }]}
    >
      <TextInput
        style={[
          styles.input,
          { backgroundColor: theme.background, borderColor: theme.border, color: theme.text },
        ]}
        value={opc.texto}
        onChangeText={t => atualizarOpcao(pergIdx, opcIdx, { texto: t })}
        placeholder={`Opção ${opcIdx + 1}`}
        placeholderTextColor={theme.textSecondary}
      />
      <View style={styles.pesoRow}>
        <TouchableOpacity
          style={[styles.pesoBtn, { backgroundColor: theme.sunken }]}
          onPress={() => ajustarPeso(pergIdx, opcIdx, -5)}
          accessibilityRole="button"
          accessibilityLabel={`Diminuir peso da opção ${opcIdx + 1}`}
        >
          <Text style={[styles.pesoBtnText, { color: theme.text }]}>-5</Text>
        </TouchableOpacity>
        <View style={styles.pesoDisplay}>
          <Text style={[styles.pesoValue, TabularNums, { color: theme.text }]}>{opc.pesoRisco}</Text>
        </View>
        <TouchableOpacity
          style={[styles.pesoBtn, { backgroundColor: theme.sunken }]}
          onPress={() => ajustarPeso(pergIdx, opcIdx, +5)}
          accessibilityRole="button"
          accessibilityLabel={`Aumentar peso da opção ${opcIdx + 1}`}
        >
          <Text style={[styles.pesoBtnText, { color: theme.text }]}>+5</Text>
        </TouchableOpacity>
        <View style={styles.spacer} />
        <TouchableOpacity
          style={[styles.iconBtn, { backgroundColor: theme.errorLight }]}
          onPress={() => deletarOpcao(pergIdx, opcIdx)}
          accessibilityRole="button"
          accessibilityLabel={`Remover opção ${opcIdx + 1}`}
        >
          <Feather name="trash-2" size={16} color={theme.errorText} />
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderPerguntaRow = (p: PerguntaModel, idx: number) => {
    const meta = [TIPO_LABELS[p.tipo], p.obrigatoria ? 'Obrigatória' : null, p.grupo || null].filter(Boolean).join(' · ');
    return (
      <View key={p.id} style={styles.listaLinha}>
        <Pressable
          style={({ pressed }) => [styles.listaLinhaToque, pressed && { backgroundColor: theme.sunken }]}
          onPress={() => setEditingIdx(idx)}
          accessibilityRole="button"
          accessibilityLabel={`Pergunta ${idx + 1}: ${p.texto || 'sem texto'}. ${meta}`}
          accessibilityHint="Abre a edição da pergunta"
        >
          <Text style={[styles.numero, TabularNums, { color: theme.textSecondary }]}>{String(idx + 1).padStart(2, '0')}</Text>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[TextStyles.body, { color: theme.text }]} numberOfLines={2}>{p.texto || '(sem texto)'}</Text>
            <Text style={[TextStyles.footnote, { color: theme.textSecondary }]} numberOfLines={1}>{meta}</Text>
          </View>
          {!reordenando ? <Feather name="chevron-right" size={18} color={theme.textTertiary} /> : null}
        </Pressable>
        {reordenando ? (
          <View style={styles.reordenarBotoes}>
            <Pressable onPress={() => moverCima(idx)} disabled={idx === 0} style={[styles.iconBtn, { opacity: idx === 0 ? 0.3 : 1 }]} accessibilityRole="button" accessibilityLabel={`Mover pergunta ${idx + 1} para cima`}>
              <Feather name="chevron-up" size={20} color={theme.textSecondary} />
            </Pressable>
            <Pressable onPress={() => moverBaixo(idx)} disabled={idx === perguntas.length - 1} style={[styles.iconBtn, { opacity: idx === perguntas.length - 1 ? 0.3 : 1 }]} accessibilityRole="button" accessibilityLabel={`Mover pergunta ${idx + 1} para baixo`}>
              <Feather name="chevron-down" size={20} color={theme.textSecondary} />
            </Pressable>
          </View>
        ) : null}
      </View>
    );
  };

  /** Edição da pergunta em folha de tela cheia. Mesmos campos, regras e validações de antes. */
  const renderEditorModal = () => {
    const idx = editingIdx;
    const p = idx !== null ? perguntas[idx] : null;
    const temOpcoes = !!p && (p.tipo === 'cards' || p.tipo === 'multipla_escolha');
    return (
      <Modal visible={!!p} animationType={reduzirMovimento ? 'fade' : 'slide'} presentationStyle="pageSheet" onRequestClose={() => setEditingIdx(null)}>
        {p && idx !== null ? (
          <KeyboardAvoidingView style={[styles.modalContainer, { backgroundColor: theme.background }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <AppHeader
              title={`Pergunta ${idx + 1}`}
              subtitle={formTitulo}
              onBack={() => setEditingIdx(null)}
              backLabel="Perguntas"
              actionText="Concluir"
              actionLabel="Concluir edição da pergunta"
              onAction={() => setEditingIdx(null)}
              style={{ paddingTop: Spacing[2] }}
            />
            <ScrollView contentContainerStyle={styles.editorBody} keyboardShouldPersistTaps="handled">
            {/* Texto */}
            <FormField
              label="Texto da Pergunta"
              required
              value={p.texto}
              onChangeText={t => atualizarPergunta(idx, { texto: t })}
              placeholder="Digite o texto da pergunta"
              multiline
              numberOfLines={3}
            />

            {/* Tipo */}
            <Text style={[styles.label, { color: theme.textSecondary }]}>Tipo de Resposta</Text>
            <Segmented<TipoPergunta>
              accessibilityLabel="Tipo de Resposta"
              options={(['cards', 'multipla_escolha', 'texto', 'foto'] as TipoPergunta[]).map(t => ({ value: t, label: TIPO_LABELS[t] }))}
              value={p.tipo}
              onChange={t => {
                atualizarPergunta(idx, {
                  tipo: t,
                  opcoes:
                    t !== 'cards' && t !== 'multipla_escolha' ? [] : p.opcoes,
                });
              }}
              style={styles.segmented}
            />

            <Text style={[styles.label, { color: theme.textSecondary }]}>Regra de preenchimento</Text>
            <View style={styles.requiredGrid}>
              {[
                { value: true, label: 'Obrigatória', description: 'Bloqueia o avanço sem resposta', icon: 'lock' as const },
                { value: false, label: 'Opcional', description: 'Pode ser ignorada pelo agente', icon: 'unlock' as const },
              ].map(option => {
                const selected = p.obrigatoria === option.value;
                return (
                  <TouchableOpacity
                    key={option.label}
                    style={[
                      styles.requiredCard,
                      {
                        backgroundColor: selected ? theme.primarySubtle : theme.background,
                        borderColor: selected ? theme.primary : theme.border,
                      },
                    ]}
                    onPress={() => atualizarPergunta(idx, { obrigatoria: option.value })}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                  >
                    <Feather name={option.icon} size={18} color={selected ? theme.primary : theme.textSecondary} />
                    <Text style={[styles.requiredTitle, { color: theme.text }]}>{option.label}</Text>
                    <Text style={[styles.requiredDescription, { color: theme.textSecondary }]}>{option.description}</Text>
                    {selected ? <Feather name="check-circle" size={17} color={theme.primary} /> : null}
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Grupo */}
            <FormField
              label="Grupo / Fase (opcional)"
              containerStyle={styles.grupoField}
              value={p.grupo}
              onChangeText={g => atualizarPergunta(idx, { grupo: g })}
              placeholder="Ex: Cobertura, Estrutura, Fundação..."
            />

            {/* Opções */}
            {temOpcoes && (
              <View style={styles.opcoesSection}>
                <View style={styles.opcoesTitleRow}>
                  <Feather name="list" size={14} color={theme.textSecondary} />
                  <Text style={[styles.opcoesTitle, { color: theme.text }]}>
                    Opções ({p.opcoes.length})
                  </Text>
                  <Text style={[styles.pesoHeader, { color: theme.textSecondary }]}>Peso 0–100</Text>
                </View>

                {p.opcoes.length === 0 && (
                  <Text style={[styles.semOpcoes, { color: theme.textSecondary }]}>
                    Nenhuma opção adicionada ainda.
                  </Text>
                )}

                {p.opcoes.map((opc, oi) => renderOpcaoRow(idx, opc, oi))}

                <Button
                  label="Adicionar Opção"
                  variant="secondary"
                  onPress={() => adicionarOpcao(idx)}
                  iconLeft={<Feather name="plus" size={16} color={theme.primary} />}
                />
              </View>
            )}

              <Button
                label="Remover pergunta"
                variant="danger"
                onPress={() => deletarPergunta(idx)}
                iconLeft={<Feather name="trash-2" size={16} color={theme.onPrimary} />}
                style={styles.collapseBtn}
              />
            </ScrollView>
          </KeyboardAvoidingView>
        ) : null}
      </Modal>
    );
  };

  const renderPreviewModal = () => (
    <Modal
      visible={previewVisible}
      animationType={reduzirMovimento ? 'fade' : 'slide'}
      presentationStyle="pageSheet"
      onRequestClose={() => setPreviewVisible(false)}
    >
      <View style={[styles.modalContainer, { backgroundColor: theme.background }]}>
        <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
          <View style={styles.modalCopy}>
            <Text accessibilityRole="header" style={[styles.modalTitle, { color: theme.text }]}>Pré-visualização</Text>
            <Text style={[styles.modalSubtitle, { color: theme.textSecondary }]}>
              {formTitulo} · {perguntas.length} pergunta{perguntas.length !== 1 ? 's' : ''}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.iconBtn, { backgroundColor: theme.sunken }]}
            onPress={() => setPreviewVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Fechar pré-visualização"
          >
            <Feather name="x" size={20} color={theme.textSecondary} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.modalScroll}>
          {perguntas.length === 0 && (
            <Text style={[styles.semOpcoes, { color: theme.textSecondary, textAlign: 'center', marginTop: 40 }]}>
              Nenhuma pergunta adicionada.
            </Text>
          )}
          {perguntas.map((p, idx) => (
            <InsetGroup key={p.id} style={styles.group}>
              <View style={styles.cardHeader}>
                <View style={[styles.numBadge, { backgroundColor: theme.primarySubtle }]}>
                  <Text style={[styles.numText, { color: theme.primaryText }]}>{idx + 1}</Text>
                </View>
                <View style={styles.cardHeaderInfo}>
                  <Text style={[styles.previewTexto, { color: theme.text }]}>{p.texto || '(sem texto)'}</Text>
                  <View style={styles.cardHeaderMeta}>
                    {renderTipoBadge(p.tipo)}
                    {p.obrigatoria ? <Badge label="Obrigatória" variant="warning" size="sm" /> : null}
                    {p.grupo ? (
                      <Text style={[styles.grupoPreview, { color: theme.textSecondary }]}>{p.grupo}</Text>
                    ) : null}
                  </View>
                </View>
              </View>

              {p.opcoes.length > 0 && (
                <View style={styles.previewOpcoes}>
                  {p.opcoes.map((o, oi) => {
                    const cor = getPesoColor(o.pesoRisco, theme);
                    return (
                      <View key={o.id} style={styles.previewOpcaoRow}>
                        <Text style={[styles.previewOpcaoTexto, { color: theme.text }]}>
                          {oi + 1}. {o.texto || '(sem texto)'}
                        </Text>
                        <View style={[styles.pesoTag, { backgroundColor: cor.bg }]}>
                          <Text style={[styles.pesoTagText, TabularNums, { color: cor.fg }]}>
                            {o.pesoRisco}
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </InsetGroup>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );

  // ─── Loading ──────────────────────────────────────────────────────────────

  if (loading) {
    return <LoadingState message="Carregando perguntas..." />;
  }

  if (erro) {
    return <ErrorState message={erro} onRetry={carregarFormulario} />;
  }

  // ─── Main render ──────────────────────────────────────────────────────────

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <AppHeader
        title="Perguntas"
        backLabel="Modelos"
        onBack={() => router.back()}
        secondaryIcon="eye"
        secondaryLabel="Pré-visualizar"
        onSecondary={() => setPreviewVisible(true)}
        actionIcon="plus"
        actionLabel="Adicionar pergunta"
        onAction={adicionarPergunta}
        style={{ paddingTop: insets.top + Spacing[2] }}
      />

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.modeloCab}>
          <IconTile icon="clipboard" color="orange" size={44} />
          <View style={{ flex: 1 }}>
            <Text style={[TextStyles.headline, { color: theme.text }]} numberOfLines={2}>{formTitulo}</Text>
            <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>
              {perguntas.length} {perguntas.length === 1 ? 'pergunta' : 'perguntas'} · versão {versaoAtual} · {statusForm === 'publicado' ? 'Publicado' : 'Rascunho'}
            </Text>
          </View>
        </View>

        {statusForm === 'publicado' ? (
          <View style={styles.bannerWrap}>
            <StateBanner title="Nova versão ao salvar" description={`Este modelo está publicado. A alteração será registrada como versão ${versaoAtual + 1}.`} variant="info" />
          </View>
        ) : null}

        {erroPergunta ? (
          <View style={styles.bannerWrap}>
            <StateBanner title="Pergunta incompleta" description={erroPergunta} variant="danger" />
          </View>
        ) : null}

        {perguntas.length === 0 ? (
          <EmptyState
            icon="list"
            title="Nenhuma pergunta"
            description="Adicione perguntas ao modelo."
            actionLabel="Adicionar pergunta"
            onAction={adicionarPergunta}
          />
        ) : (
          <>
            <View style={styles.secaoCab}>
              <Text style={[TextStyles.footnote, { color: theme.textSecondary, textTransform: 'uppercase' }]}>Perguntas</Text>
              {perguntas.length > 1 ? (
                <Pressable onPress={() => setReordenando(r => !r)} accessibilityRole="button" hitSlop={8}>
                  <Text style={[TextStyles.body, { color: theme.primaryText }]}>{reordenando ? 'Concluir' : 'Reordenar'}</Text>
                </Pressable>
              ) : null}
            </View>
            <InsetGroup style={styles.group}>
              {perguntas.map((p, idx) => renderPerguntaRow(p, idx))}
            </InsetGroup>
          </>
        )}

      </ScrollView>

      <View style={[styles.rodape, { backgroundColor: theme.background, borderTopColor: theme.border, paddingBottom: Math.max(bottomPad, 12) }]}>
        <Button
          label={statusForm === 'publicado' ? `Salvar versão ${versaoAtual + 1}` : 'Salvar'}
          variant="primary"
          size="lg"
          onPress={salvar}
          loading={salvando}
          disabled={salvando}
          fullWidth
        />
      </View>

      {renderEditorModal()}

      <ConfirmSheet
        visible={removerIdx !== null}
        title="Remover pergunta?"
        description={removerIdx !== null ? `"${perguntas[removerIdx]?.texto || 'Pergunta ' + (removerIdx + 1)}" será removida.` : undefined}
        onDismiss={() => setRemoverIdx(null)}
        actions={[
          { label: 'Remover', variant: 'danger', onPress: confirmarRemocao },
          { label: 'Cancelar', variant: 'ghost', onPress: () => setRemoverIdx(null) },
        ]}
      />

      {/* ── Preview modal ── */}
      {renderPreviewModal()}
    </KeyboardAvoidingView>
  );
}

// ─── Helper: peso color ───────────────────────────────────────────────────────

/** Peso não é risco: cor neutra, nunca a escala R1–R4. */
function getPesoColor(_peso: number, theme: ReturnType<typeof useTheme>['theme']): { bg: string; fg: string } {
  return { bg: theme.sunken, fg: theme.text };
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1 },

  toolbar: { minHeight: 58, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  toolbarActions: { flexDirection: 'row', gap: 8 },
  bannerWrap: { paddingHorizontal: 16 },
  secaoCab: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 },
  modeloCab: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  listaLinha: { flexDirection: 'row', alignItems: 'center' },
  listaLinhaToque: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  numero: { ...TextStyles.footnote, width: 24 },
  reordenarBotoes: { flexDirection: 'row', paddingRight: 8 },
  rodape: { paddingHorizontal: 16, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },

  // Scroll
  scroll: { paddingTop: 16, paddingBottom: 80 },

  // Question card
  group: { marginBottom: 12 },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  numBadge: {
    width: 30,
    height: 30,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  numText: { fontSize: 14, fontWeight: '700' },
  cardHeaderInfo: { flex: 1, minWidth: 0 },
  cardTextoPreview: { ...TextStyles.body, marginBottom: 4 },
  cardHeaderMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  cardActions: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 6 },
  spacer: { flex: 1 },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Tipo badge
  tipoBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tipoBadgeText: { fontSize: 11, fontWeight: '700' },

  // Grupo preview
  grupoPreview: { ...TextStyles.footnote },

  // Editor body
  editorBody: { padding: 16 },
  label: { ...TextStyles.footnote, textTransform: 'uppercase', marginBottom: 6, marginTop: 16 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 44,
    fontSize: 15,
  },
  segmented: { minHeight: 48 },
  grupoField: { marginTop: 16 },

  requiredGrid: { flexDirection: 'row', gap: 10 },
  requiredCard: { flex: 1, minHeight: 126, borderWidth: 1, borderRadius: 12, padding: 12, gap: 6 },
  requiredTitle: { ...TextStyles.subhead, fontWeight: '600' },
  requiredDescription: { flex: 1, fontSize: 12, lineHeight: 16 },

  // Opções section
  opcoesSection: { marginTop: 16 },
  opcoesTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  opcoesTitle: { fontSize: 13, fontWeight: '700', flex: 1 },
  pesoHeader: { fontSize: 12, fontWeight: '600' },
  semOpcoes: { ...TextStyles.footnote, marginBottom: 10 },

  // Opção row
  opcaoRow: {
    gap: 8,
    marginBottom: 12,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pesoRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pesoBtn: {
    width: 44,
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pesoBtnText: { fontSize: 14, fontWeight: '700' },
  pesoDisplay: { minWidth: 40, alignItems: 'center' },
  pesoValue: { fontSize: 17, fontWeight: '700' },

  collapseBtn: { marginTop: 16 },

  addPerguntaBtn: { marginHorizontal: 16, marginTop: 8 },

  // Preview modal
  modalContainer: { flex: 1 },
  modalHeader: {
    paddingTop: 60,
    paddingBottom: 16,
    paddingHorizontal: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  modalCopy: { flex: 1 },
  modalTitle: { ...TextStyles.title3 },
  modalSubtitle: { ...TextStyles.footnote, marginTop: 2 },
  modalScroll: { paddingTop: 16, paddingBottom: 60 },

  // Preview card
  previewTexto: { ...TextStyles.body, marginBottom: 6 },
  previewOpcoes: { paddingHorizontal: 16, paddingVertical: 6 },
  previewOpcaoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  previewOpcaoTexto: { ...TextStyles.subhead, flex: 1, marginRight: 8 },
  pesoTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    minWidth: 36,
    alignItems: 'center',
  },
  pesoTagText: { fontSize: 12, fontWeight: '800' },
});
