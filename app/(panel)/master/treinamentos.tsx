import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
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
  AppHeader, Button, EmptyState, FormField, InsetGroup, InsetRow, LoadingState, MetricCard, StateBanner,
} from '../../../components/ui';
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
  });
}

function getStatus(item: TrainingClass, theme: TCSTheme) {
  const now = Date.now();
  if (isTrainingClassEnded(item)) return { label: 'Encerrado', color: theme.textSecondary, background: theme.sunken, icon: 'lock' as const };
  if (now < new Date(item.inicio_em).getTime()) return { label: 'Agendado', color: theme.primaryText, background: theme.primarySubtle, icon: 'clock' as const };
  return { label: 'Ativo', color: theme.successText, background: theme.successLight, icon: 'radio' as const };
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

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background, paddingTop: insets.top }]}>
        <LoadingState message="Carregando treinamentos..." />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={{ paddingTop: insets.top }}>
        <AppHeader
          title="Treinamentos"
          subtitle="Turmas presenciais e acessos temporários"
          onBack={() => router.back()}
          actionIcon="plus"
          actionLabel="Criar turma"
          onAction={abrirCriacao}
        />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: bottomPad }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => carregar(true)} tintColor={theme.primary} />}
      >
        <View style={styles.summaryRow}>
          <MetricCard value={summary.abertas} label="Turmas abertas" style={styles.summaryBox} />
          <MetricCard value={`${summary.participantes} de ${summary.limite}`} label="Participantes" tone="success" style={styles.summaryBox} />
        </View>

        {classes.length === 0 ? (
          <EmptyState icon="users" title="Nenhuma turma criada" description="Crie um acesso coletivo para liberar o ambiente controlado de treinamento." actionLabel="Criar turma" onAction={abrirCriacao} />
        ) : (
          classes.map(item => {
            const status = getStatus(item, theme);
            const encerrada = isTrainingClassEnded(item);
            return (
              <InsetGroup key={item.id}>
                <View style={styles.classHeader}>
                  <View style={styles.flex}>
                    <Text accessibilityRole="header" style={[styles.className, { color: theme.text }]} numberOfLines={2}>{item.nome}</Text>
                    <Text style={[styles.classMeta, TabularNums, { color: theme.textSecondary }]}>
                      {fmtDateTime(item.inicio_em)} até {fmtDateTime(item.fim_em)}
                    </Text>
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: status.background }]} accessible accessibilityLabel={`Situação: ${status.label}`}>
                    <Feather name={status.icon} size={13} color={status.color} />
                    <Text style={[styles.statusText, { color: status.color }]}>{status.label}</Text>
                  </View>
                </View>

                <View style={styles.tokenRow}>
                  <View style={styles.flex}>
                    <Text style={[styles.tokenLabel, { color: theme.textSecondary }]}>Token da turma</Text>
                    <Text style={[styles.tokenText, { color: theme.text }]} selectable>{item.token}</Text>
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

                <InsetRow
                  title="Participantes"
                  value={`${item.participant_count || 0} de ${item.limite_participantes}`}
                  onPress={() => abrirParticipantes(item)}
                />
                <InsetRow title="Criado por" value={item.criado_por_nome || 'Master'} />
                {!encerrada ? (
                  <InsetRow title="Encerrar turma" tone="danger" onPress={() => encerrarTurma(item)} />
                ) : null}
              </InsetGroup>
            );
          })
        )}
      </ScrollView>

      <Modal visible={showCreate} animationType={reduzirMovimento ? 'fade' : 'slide'} transparent onRequestClose={() => setShowCreate(false)}>
        <KeyboardAvoidingView style={[styles.modalOverlay, { backgroundColor: theme.overlay }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={[styles.modalCard, { backgroundColor: theme.background }]}>
            <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
            <View style={styles.modalHeader}>
              <Text accessibilityRole="header" style={[styles.modalTitle, { color: theme.text }]}>Criar treinamento</Text>
              <Pressable
                onPress={() => setShowCreate(false)}
                disabled={creating}
                hitSlop={HitSlop}
                accessibilityRole="button"
                accessibilityLabel="Fechar"
                style={({ pressed }) => [styles.iconBtn, pressed && { backgroundColor: theme.sunken }]}
              >
                <Feather name="x" size={22} color={theme.textSecondary} />
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled">
              <FormField label="Nome da turma" value={form.nome} onChangeText={nome => setForm(prev => ({ ...prev, nome }))} placeholder="Ex: Turma Defesa Civil - manhã" />
              <FormField label="Limite de participantes" value={form.limite} onChangeText={limite => setForm(prev => ({ ...prev, limite: limite.replace(/\D/g, '') }))} keyboardType="numeric" />

              <View style={styles.formRow}>
                <FormField label="Data inicial" containerStyle={styles.flex} value={form.dataInicio} onChangeText={dataInicio => setForm(prev => ({ ...prev, dataInicio }))} placeholder="dd/mm/aaaa" />
                <FormField label="Hora inicial" containerStyle={styles.flex} value={form.horaInicio} onChangeText={horaInicio => setForm(prev => ({ ...prev, horaInicio }))} placeholder="hh:mm" />
              </View>
              <View style={styles.formRow}>
                <FormField label="Data final" containerStyle={styles.flex} value={form.dataFim} onChangeText={dataFim => setForm(prev => ({ ...prev, dataFim }))} placeholder="dd/mm/aaaa" />
                <FormField label="Hora final" containerStyle={styles.flex} value={form.horaFim} onChangeText={horaFim => setForm(prev => ({ ...prev, horaFim }))} placeholder="hh:mm" />
              </View>

              <View>
                <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>Token coletivo</Text>
                <View style={[styles.tokenInputRow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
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
                    style={({ pressed }) => [styles.iconBtn, pressed && { backgroundColor: theme.sunken }]}
                  >
                    <Feather name="refresh-cw" size={20} color={theme.primaryText} />
                  </Pressable>
                </View>
              </View>

              <StateBanner title="Formulários liberados" description="Vistoria de deslizamento e risco estrutural novo." variant="info" />
            </ScrollView>

            <View style={[styles.modalActions, { paddingBottom: Math.max(insets.bottom, 16) }]}>
              <Button label="Cancelar" variant="ghost" onPress={() => setShowCreate(false)} disabled={creating} style={styles.flex} />
              <Button
                label="Criar turma"
                onPress={criarTurma}
                loading={creating}
                disabled={creating}
                iconLeft={<Feather name="check" size={18} color={theme.onPrimary} />}
                style={styles.saveBtn}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={!!participantsClass} animationType={reduzirMovimento ? 'fade' : 'slide'} transparent onRequestClose={() => setParticipantsClass(null)}>
        <View style={[styles.modalOverlay, { backgroundColor: theme.overlay }]}>
          <View style={[styles.participantsCard, { backgroundColor: theme.background, paddingBottom: Math.max(insets.bottom, 16) }]}>
            <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
            <View style={styles.modalHeader}>
              <View style={styles.flex}>
                <Text accessibilityRole="header" style={[styles.modalTitle, { color: theme.text }]}>Participantes</Text>
                <Text style={[styles.subtitle, { color: theme.textSecondary }]}>{participantsClass?.nome}</Text>
              </View>
              <Pressable
                onPress={() => setParticipantsClass(null)}
                hitSlop={HitSlop}
                accessibilityRole="button"
                accessibilityLabel="Fechar"
                style={({ pressed }) => [styles.iconBtn, pressed && { backgroundColor: theme.sunken }]}
              >
                <Feather name="x" size={22} color={theme.textSecondary} />
              </Pressable>
            </View>
            {participantsLoading ? (
              <LoadingState mode="inline" message="Carregando participantes..." />
            ) : participants.length === 0 ? (
              <EmptyState icon="users" title="Nenhum participante" description="Ninguém entrou nesta turma ainda." />
            ) : (
              <ScrollView contentContainerStyle={styles.participantsList}>
                <InsetGroup>
                  {participants.map((p, index) => (
                    <InsetRow
                      key={p.id}
                      title={`${index + 1}. ${p.nome}`}
                      subtitle={`${p.status} · entrou em ${fmtDateTime(p.entrou_em)}`}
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

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  subtitle: { ...TextStyles.subhead, marginTop: 2 },
  scroll: { paddingVertical: 16, gap: 20 },
  summaryRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16 },
  summaryBox: { flex: 1 },
  classHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
  className: { ...TextStyles.headline },
  classMeta: { ...TextStyles.footnote, marginTop: 2 },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 10,
    minHeight: 26,
  },
  statusText: { ...TextStyles.footnote, fontWeight: FontWeight.semibold },
  tokenRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 16, paddingRight: 6, paddingVertical: 8 },
  tokenLabel: { ...TextStyles.footnote },
  tokenText: { ...TextStyles.title3, ...TextStyles.mono, letterSpacing: 1.5, marginTop: 2 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  modalOverlay: { flex: 1, justifyContent: 'flex-end' },
  modalCard: { maxHeight: '88%', borderTopLeftRadius: SpacingAlias.radiusLg, borderTopRightRadius: SpacingAlias.radiusLg },
  participantsCard: { maxHeight: '80%', borderTopLeftRadius: SpacingAlias.radiusLg, borderTopRightRadius: SpacingAlias.radiusLg },
  sheetHandle: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginTop: 8 },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: 20,
    paddingRight: 8,
    paddingVertical: 4,
  },
  modalTitle: { ...TextStyles.title3 },
  modalScroll: { padding: 16, gap: 12 },
  inputLabel: { ...TextStyles.footnote, marginBottom: 6 },
  formRow: { flexDirection: 'row', gap: 10 },
  tokenInputRow: {
    minHeight: 52,
    borderRadius: 12,
    borderWidth: 1,
    paddingLeft: 12,
    paddingRight: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tokenInput: { ...TextStyles.headline, ...TextStyles.mono, flex: 1, letterSpacing: 1 },
  modalActions: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 12 },
  saveBtn: { flex: 1.4 },
  participantsList: { paddingBottom: 8 },
});
