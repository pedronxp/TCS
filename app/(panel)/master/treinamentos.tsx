import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { TCSTheme } from '../../../constants/Colors';
import {
  AppHeader, Badge, EmptyState, FormField, FormSheet, IconTile, InsetGroup, InsetRow, LoadingState, MetricCard,
} from '../../../components/ui';
import { tcTile } from '../../../constants/tokens';
import { HitSlop, SpacingAlias } from '../../../constants/Spacing';
import { FontWeight, TabularNums, TextStyles } from '../../../constants/Typography';
import {
  closeTrainingClass,
  createTrainingClass,
  formatDatePtBr,
  formatTimePtBr,
  formatTrainingToken,
  generateTrainingToken,
  isTrainingClassEnded,
  listTrainingClasses,
  listTrainingParticipants,
  normalizeTrainingToken,
  parseDateTimePtBr,
  TrainingClass,
  TrainingParticipant,
} from '../../../services/TrainingService';
import { useReducedMotion } from '../../../components/ui/useReducedMotion';

type TrainingForm = {
  nome: string;
  limite: string;
  dataInicio: string;
  horaInicio: string;
  dataFim: string;
  horaFim: string;
  token: string;
};

function defaultForm(): TrainingForm {
  const inicio = new Date();
  inicio.setSeconds(0, 0);
  const fim = new Date(inicio.getTime() + 4 * 60 * 60 * 1000);
  return {
    nome: '',
    limite: '40',
    dataInicio: formatDatePtBr(inicio),
    horaInicio: formatTimePtBr(inicio),
    dataFim: formatDatePtBr(fim),
    horaFim: formatTimePtBr(fim),
    token: generateTrainingToken(),
  };
}

function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).replace(',', '');
}

function getStatus(item: TrainingClass, _theme: TCSTheme) {
  const now = Date.now();
  if (isTrainingClassEnded(item)) return { label: 'Encerrado', badge: 'neutral' as const };
  if (now < new Date(item.inicio_em).getTime()) return { label: 'Agendado', badge: 'info' as const };
  return { label: 'Ativo', badge: 'success' as const };
}

export default function MasterTreinamentosScreen() {
  const { theme } = useTheme();
  const reduzirMovimento = useReducedMotion();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const { profile } = useAuth();
  const [classes, setClasses] = useState<TrainingClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<TrainingForm>(() => defaultForm());
  const [participantsClass, setParticipantsClass] = useState<TrainingClass | null>(null);
  const [participants, setParticipants] = useState<TrainingParticipant[]>([]);
  const [participantsLoading, setParticipantsLoading] = useState(false);

  const summary = useMemo(() => {
    const abertas = classes.filter(c => !isTrainingClassEnded(c));
    return {
      abertas: abertas.length,
      participantes: abertas.reduce((sum, c) => sum + (c.participant_count || 0), 0),
      limite: abertas.reduce((sum, c) => sum + c.limite_participantes, 0),
    };
  }, [classes]);

  const carregar = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    try {
      const data = await listTrainingClasses();
      setClasses(data);
    } catch (e: any) {
      Alert.alert('Erro', e?.message || 'Não foi possível carregar os treinamentos.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    carregar();
  }, [carregar]));

  const abrirCriacao = () => {
    setForm(defaultForm());
    setShowCreate(true);
  };

  const criarTurma = async () => {
    const nome = form.nome.trim();
    const limite = Number(form.limite);
    const inicio = parseDateTimePtBr(form.dataInicio, form.horaInicio);
    const fim = parseDateTimePtBr(form.dataFim, form.horaFim);
    const token = formatTrainingToken(form.token);

    if (nome.length < 3) {
      Alert.alert('Nome da turma', 'Informe um nome de turma com pelo menos 3 caracteres.');
      return;
    }
    if (!Number.isInteger(limite) || limite < 1 || limite > 500) {
      Alert.alert('Limite inválido', 'Informe um limite entre 1 e 500 participantes.');
      return;
    }
    if (!inicio || !fim || fim.getTime() <= inicio.getTime()) {
      Alert.alert('Período inválido', 'Confira a data/hora inicial e final do treinamento.');
      return;
    }
    if (normalizeTrainingToken(token).length !== 12) {
      Alert.alert('Token inválido', 'Gere ou informe um token com 12 caracteres.');
      return;
    }

    setCreating(true);
    try {
      await createTrainingClass({
        nome,
        token,
        limiteParticipantes: limite,
        inicioEm: inicio.toISOString(),
        fimEm: fim.toISOString(),
      });
      setShowCreate(false);
      await carregar(true);
      Alert.alert('Turma criada', `Token: ${token}`);
    } catch (e: any) {
      Alert.alert('Erro', e?.message || 'Não foi possível criar a turma.');
    } finally {
      setCreating(false);
    }
  };

  const copiarToken = async (token: string) => {
    await Clipboard.setStringAsync(token);
    Alert.alert('Token copiado', token);
  };

  const compartilharToken = async (item: TrainingClass) => {
    await Share.share({
      title: 'Token de Treinamento - TCS',
      message: [
        `Treinamento: ${item.nome}`,
        `Token: ${item.token}`,
        `Período: ${fmtDateTime(item.inicio_em)} até ${fmtDateTime(item.fim_em)}`,
        `Limite: ${item.limite_participantes} participantes`,
      ].join('\n'),
    });
  };

  const abrirParticipantes = async (item: TrainingClass) => {
    setParticipantsClass(item);
    setParticipants([]);
    setParticipantsLoading(true);
    try {
      setParticipants(await listTrainingParticipants(item.id));
    } catch (e: any) {
      Alert.alert('Erro', e?.message || 'Não foi possível carregar os participantes.');
    } finally {
      setParticipantsLoading(false);
    }
  };

  const encerrarTurma = (item: TrainingClass) => {
    Alert.alert(
      'Encerrar treinamento',
      'Participantes com esse token não conseguirão acessar novamente.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Encerrar',
          style: 'destructive',
          onPress: async () => {
            try {
              await closeTrainingClass(item.id);
              await carregar(true);
            } catch (e: any) {
              Alert.alert('Erro', e?.message || 'Não foi possível encerrar o treinamento.');
            }
          },
        },
      ],
    );
  };

  const updateToken = (value: string) => {
    setForm(prev => ({ ...prev, token: formatTrainingToken(value) }));
  };

  const cabecalho = (
    <View style={{ paddingTop: insets.top }}>
      <AppHeader
        title="Treinamentos"
        onBack={() => router.back()}
        backLabel="Início"
        actionIcon="plus"
        actionLabel="Nova turma"
        onAction={abrirCriacao}
      />
    </View>
  );

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        {cabecalho}
        <LoadingState message="Carregando treinamentos..." />
      </View>
    );
  }

  const fmtCurta = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '');
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {cabecalho}

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: bottomPad }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => carregar(true)} tintColor={theme.primary} />}
      >
        <Text style={[TextStyles.subhead, styles.intro, { color: theme.textSecondary }]}>Turmas presenciais e acessos temporários.</Text>

        <View style={styles.summaryRow}>
          <MetricCard icon="book-open" value={summary.abertas} label="Turmas abertas" tone="warning" style={styles.summaryBox} />
          <MetricCard icon="users" value={summary.participantes} unit={`de ${summary.limite} vagas`} label="Participantes" tone="indigo" style={styles.summaryBox} />
        </View>

        {classes.length === 0 ? (
          <EmptyState icon="users" title="Nenhuma turma criada" description="Crie um acesso coletivo para liberar o ambiente controlado de treinamento." actionLabel="Nova turma" onAction={abrirCriacao} />
        ) : (
          classes.map(item => {
            const status = getStatus(item, theme);
            const encerrada = isTrainingClassEnded(item);
            const ocupados = item.participant_count || 0;
            const ocupacao = item.limite_participantes > 0 ? Math.min(100, (ocupados / item.limite_participantes) * 100) : 0;
            return (
              <InsetGroup key={item.id} separatorInset={16}>
                <View style={styles.classHeader}>
                  <View style={styles.flex}>
                    <Text accessibilityRole="header" style={[TextStyles.headline, { color: theme.text }]} numberOfLines={2}>{item.nome}</Text>
                    <Text style={[TextStyles.subhead, TabularNums, { color: theme.textSecondary }]}>
                      {fmtDateTime(item.inicio_em)} até {fmtDateTime(item.fim_em)}
                    </Text>
                  </View>
                  <Badge label={status.label} variant={status.badge} size="sm" />
                </View>

                <View style={styles.tokenRow}>
                  <View style={styles.flex}>
                    <Text style={[TextStyles.caption, { color: theme.textSecondary }]}>Token da turma</Text>
                    <Text
                      style={[styles.tokenText, { color: encerrada ? theme.textSecondary : theme.text }, encerrada && styles.riscado]}
                      selectable
                      accessibilityLabel={`Token ${item.token}${encerrada ? ', sem validade' : ''}`}
                    >
                      {item.token}
                    </Text>
                  </View>
                  <Pressable
                    style={({ pressed }) => [styles.iconBtn, pressed && { backgroundColor: theme.sunken }]}
                    onPress={() => copiarToken(item.token)}
                    hitSlop={HitSlop}
                    accessibilityRole="button"
                    accessibilityLabel="Copiar token"
                  >
                    <Feather name="copy" size={20} color={theme.primaryText} />
                  </Pressable>
                  <Pressable
                    style={({ pressed }) => [styles.iconBtn, pressed && { backgroundColor: theme.sunken }]}
                    onPress={() => compartilharToken(item)}
                    hitSlop={HitSlop}
                    accessibilityRole="button"
                    accessibilityLabel="Compartilhar token"
                  >
                    <Feather name="share" size={20} color={theme.primaryText} />
                  </Pressable>
                </View>

                <View style={styles.ocupacao} accessible accessibilityLabel={`Participantes: ${ocupados} de ${item.limite_participantes}`}>
                  <View style={styles.ocupacaoTopo}>
                    <Text style={[TextStyles.body, styles.flex, { color: theme.text }]}>Participantes</Text>
                    <Text style={[TextStyles.body, TabularNums, { color: theme.textSecondary }]}>{`${ocupados} de ${item.limite_participantes}`}</Text>
                  </View>
                  <View style={[styles.trilho, { backgroundColor: theme.sunken }]}>
                    <View style={[styles.trilhoValor, { width: `${ocupacao}%`, backgroundColor: theme.success }]} />
                  </View>
                </View>
                <InsetRow title="Criado por" value={item.criado_por_nome || 'Master'} />
                <InsetRow
                  leading={<IconTile icon="users" color="indigo" size={30} />}
                  title="Ver participantes"
                  onPress={() => abrirParticipantes(item)}
                />
                {!encerrada ? (
                  <InsetRow title="Encerrar turma" tone="danger" chevron={false} onPress={() => encerrarTurma(item)} />
                ) : null}
              </InsetGroup>
            );
          })
        )}
      </ScrollView>

      <FormSheet
        visible={showCreate}
        title="Nova turma"
        onCancel={() => setShowCreate(false)}
        onSubmit={() => void criarTurma()}
        submitLabel="Criar"
        submitDisabled={creating}
        submitting={creating}
      >
        <InsetGroup header="Turma">
          <FormField variant="settings" label="Nome" value={form.nome} onChangeText={nome => setForm(prev => ({ ...prev, nome }))} placeholder="Ex.: Defesa Civil · manhã" inputStyle={styles.campoEsq} />
          <FormField variant="settings" label="Limite" value={form.limite} onChangeText={limite => setForm(prev => ({ ...prev, limite: limite.replace(/\D/g, '') }))} keyboardType="numeric" placeholder="pessoas" inputStyle={styles.campoEsq} />
        </InsetGroup>
        <InsetGroup header="Período">
          <FormField variant="settings" label="Data inicial" value={form.dataInicio} onChangeText={dataInicio => setForm(prev => ({ ...prev, dataInicio }))} placeholder="dd/mm/aaaa" inputStyle={styles.campoEsq} />
          <FormField variant="settings" label="Hora inicial" value={form.horaInicio} onChangeText={horaInicio => setForm(prev => ({ ...prev, horaInicio }))} placeholder="hh:mm" inputStyle={styles.campoEsq} />
          <FormField variant="settings" label="Data final" value={form.dataFim} onChangeText={dataFim => setForm(prev => ({ ...prev, dataFim }))} placeholder="dd/mm/aaaa" inputStyle={styles.campoEsq} />
          <FormField variant="settings" label="Hora final" value={form.horaFim} onChangeText={horaFim => setForm(prev => ({ ...prev, horaFim }))} placeholder="hh:mm" inputStyle={styles.campoEsq} />
        </InsetGroup>
        <InsetGroup header="Acesso" footer="O token coletivo vale para todos os participantes até o fim do período.">
          <View style={styles.tokenInputRow}>
            <Text style={[TextStyles.body, styles.tokenRotulo, { color: theme.text }]}>Token</Text>
            <TextInput
              style={[styles.tokenInput, { color: theme.text }]}
              value={form.token}
              onChangeText={updateToken}
              autoCapitalize="characters"
              placeholder="XXXX-XXXX-XXXX"
              placeholderTextColor={theme.textSecondary}
              accessibilityLabel="Token coletivo"
            />
            <Pressable
              onPress={() => setForm(prev => ({ ...prev, token: generateTrainingToken() }))}
              hitSlop={HitSlop}
              accessibilityRole="button"
              accessibilityLabel="Gerar outro token"
              style={styles.gerar}
            >
              <Text style={[TextStyles.body, { color: theme.primaryText }]}>Gerar</Text>
            </Pressable>
          </View>
          <InsetRow title="Formulários liberados" subtitle="Vistoria de deslizamento e risco estrutural novo." chevron={false} />
        </InsetGroup>
      </FormSheet>

      <Modal visible={!!participantsClass} animationType={reduzirMovimento ? 'fade' : 'slide'} transparent onRequestClose={() => setParticipantsClass(null)}>
        <View style={[styles.modalOverlay, { backgroundColor: theme.overlay }]}>
          <View style={[styles.participantsCard, { backgroundColor: theme.background, paddingBottom: Math.max(insets.bottom, 16) }]}>
            <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
            <View style={styles.modalHeader}>
              <View style={styles.flex}>
                <Text accessibilityRole="header" style={[TextStyles.headline, { color: theme.text }]}>Participantes</Text>
                <Text style={[TextStyles.footnote, { color: theme.textSecondary }]} numberOfLines={1}>{participantsClass?.nome}</Text>
              </View>
              <Pressable
                onPress={() => setParticipantsClass(null)}
                hitSlop={HitSlop}
                accessibilityRole="button"
                style={styles.okBtn}
              >
                <Text style={[TextStyles.headline, { color: theme.primaryText }]}>OK</Text>
              </Pressable>
            </View>
            {participantsLoading ? (
              <LoadingState mode="inline" message="Carregando participantes..." />
            ) : participants.length === 0 ? (
              <EmptyState icon="users" title="Ninguém conectado" description="Nenhum participante entrou com o token desta turma ainda." />
            ) : (
              <ScrollView contentContainerStyle={styles.participantsList}>
                <InsetGroup separatorInset={60}>
                  {participants.map(p => (
                    <InsetRow
                      key={p.id}
                      leading={(
                        <View style={[styles.avatar, { backgroundColor: tcTile.indigo }]}>
                          <Text style={styles.avatarText}>{iniciais(p.nome)}</Text>
                        </View>
                      )}
                      title={p.nome}
                      subtitle={`Entrou em ${fmtCurta(p.entrou_em)}`}
                      trailing={<Badge label={p.status === 'ativo' ? 'Ativo' : p.status === 'expirado' ? 'Expirado' : 'Encerrado'} variant={p.status === 'ativo' ? 'success' : 'neutral'} size="sm" />}
                      chevron={false}
                    />
                  ))}
                </InsetGroup>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

function iniciais(nome?: string | null): string {
  const partes = (nome ?? '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  return ((partes[0][0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  intro: { marginHorizontal: 20 },
  scroll: { paddingTop: 4, paddingBottom: 16, gap: 16 },
  summaryRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 16 },
  summaryBox: { flex: 1 },
  classHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
  tokenRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 16, paddingRight: 6, paddingVertical: 6 },
  tokenText: { ...TextStyles.headline, ...TextStyles.mono, letterSpacing: 1.5, marginTop: 2 },
  riscado: { textDecorationLine: 'line-through' },
  ocupacao: { paddingHorizontal: 16, paddingVertical: 11, gap: 8 },
  ocupacaoTopo: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  trilho: { height: 4, borderRadius: 2, overflow: 'hidden' },
  trilhoValor: { height: 4, borderRadius: 2 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  okBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  modalOverlay: { flex: 1, justifyContent: 'flex-end' },
  participantsCard: { maxHeight: '80%', borderTopLeftRadius: SpacingAlias.radiusLg, borderTopRightRadius: SpacingAlias.radiusLg },
  sheetHandle: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginTop: 8 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 20, paddingRight: 8, paddingVertical: 4 },
  tokenInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingLeft: 16, paddingRight: 8 },
  tokenRotulo: { width: 112 },
  tokenInput: { ...TextStyles.body, ...TextStyles.mono, flex: 1, letterSpacing: 1, minHeight: 44 },
  gerar: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  campoEsq: { textAlign: 'left' },
  participantsList: { paddingBottom: 8 },
  avatar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  avatarText: { ...TextStyles.footnote, fontWeight: FontWeight.bold, color: '#FFFFFF' },
});
