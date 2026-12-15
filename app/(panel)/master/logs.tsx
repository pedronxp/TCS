import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, Pressable, FlatList, ScrollView,
  RefreshControl, Alert, LayoutAnimation,
  Platform, UIManager,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { useTheme } from '../../../context/ThemeContext';
import { supabase } from '../../../utils/supabase';
import { logger } from '../../../utils/logger';
import { tempoRelativo, formatarDataHora } from '../../../utils/htmlUtils';
import type { AuditAction } from '../../../utils/auditLogger';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { TCSTheme } from '../../../constants/Colors';
import { AppHeader, EmptyState, IconTile, LoadingState, MetricCard, Segmented } from '../../../components/ui';
import type { TcTileColor } from '../../../constants/tokens';
import { SpacingAlias } from '../../../constants/Spacing';
import { FontWeight, TabularNums, TextStyles } from '../../../constants/Typography';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

interface AuditLogRow {
  id: string;
  acao: AuditAction;
  ator_uid: string;
  ator_nome: string;
  ator_role: string | null;
  alvo_id: string | null;
  alvo_tipo: string | null;
  detalhes: Record<string, any> | null;
  criado_em: string;
}

type RoleFiltro = 'todos' | 'admin' | 'agente' | 'supervisor' | 'master_admin';
type FiltroPeriodo = 'todos' | 'hoje' | '7d' | '30d';

type ActionTone = 'primary' | 'success' | 'warning' | 'danger' | 'muted';
const ACAO_CONFIG: Record<string, { icon: string; tone: ActionTone; label: string }> = {
  usuario_aprovado:       { icon: 'user-check',   tone: 'success', label: 'Aprovação' },
  usuario_bloqueado:      { icon: 'user-x',       tone: 'danger', label: 'Bloqueio' },
  token_gerado:           { icon: 'key',           tone: 'primary', label: 'Token gerado' },
  token_revogado:         { icon: 'slash',         tone: 'warning', label: 'Token revogado' },
  formulario_publicado:   { icon: 'check-square',  tone: 'primary', label: 'Formulário publicado' },
  formulario_despublicado:{ icon: 'square',        tone: 'muted', label: 'Formulário despublicado' },
  formulario_excluido:    { icon: 'trash-2',       tone: 'danger', label: 'Formulário excluído' },
  formulario_criado:      { icon: 'file-plus',     tone: 'success', label: 'Formulário criado' },
  formulario_duplicado:   { icon: 'copy',          tone: 'primary', label: 'Formulário duplicado' },
};

const TONE_TILE: Record<ActionTone, TcTileColor> = {
  primary: 'blue', success: 'green', warning: 'orange', danger: 'red', muted: 'gray',
};

function textoAcao(acao: string) {
  const texto = acao.replace(/_/g, ' ');
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function getAcaoConfig(acao: string) {
  const config = ACAO_CONFIG[acao] ?? { icon: 'activity', tone: 'muted' as const, label: textoAcao(acao) };
  return { ...config, tile: TONE_TILE[config.tone] };
}

const PAPEIS: { value: RoleFiltro; label: string }[] = [
  { value: 'todos', label: 'Todos' },
  { value: 'admin', label: 'Admins' },
  { value: 'agente', label: 'Agentes' },
  { value: 'supervisor', label: 'Superv.' },
];

const PERIODOS: { value: FiltroPeriodo; label: string }[] = [
  { value: 'todos', label: 'Tudo' },
  { value: 'hoje', label: 'Hoje' },
  { value: '7d', label: '7 dias' },
  { value: '30d', label: '30 dias' },
];

export default function MasterLogsScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [filtroRole, setFiltroRole] = useState<RoleFiltro>('todos');
  const [filtroPeriodo, setFiltroPeriodo] = useState<FiltroPeriodo>('todos');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const carregar = async (showRefresh = false) => {
    if (showRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const { data, error } = await supabase
        .from('audit_logs')
        .select('*')
        .order('criado_em', { ascending: false })
        .limit(500);
      if (error) throw error;
      setLogs((data as AuditLogRow[]) ?? []);
    } catch (e) {
      logger.error('system', 'Erro ao carregar audit_logs', { erro: String(e) });
      setLogs([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(useCallback(() => { carregar(); }, []));

  const filterByPeriodo = (log: AuditLogRow) => {
    if (filtroPeriodo === 'todos') return true;
    if (!log.criado_em) return false;
    const now = new Date();
    const logDate = new Date(log.criado_em);
    if (filtroPeriodo === 'hoje') return logDate.toDateString() === now.toDateString();
    const dias = filtroPeriodo === '7d' ? 7 : 30;
    return logDate >= new Date(now.getTime() - dias * 24 * 60 * 60 * 1000);
  };

  const filtrados = logs.filter(l => {
    if (!filterByPeriodo(l)) return false;
    if (filtroRole !== 'todos' && l.ator_role !== filtroRole) return false;
    return true;
  });

  const toggleExpand = (id: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedId(prev => prev === id ? null : id);
  };

  const countByRole = (role: string) => logs.filter(l => l.ator_role === role).length;

  const exportarCSV = async () => {
    if (filtrados.length === 0) {
      Alert.alert('Sem dados', 'Não há registros para exportar.');
      return;
    }
    try {
      const cabecalho = 'id,acao,ator_nome,ator_role,alvo_id,alvo_tipo,municipio,criado_em';
      const linhas = filtrados.map(l => [
        l.id ?? '',
        l.acao ?? '',
        (l.ator_nome || '').replace(/,/g, ';'),
        l.ator_role ?? '',
        l.alvo_id ?? '',
        (l.alvo_tipo || '').replace(/,/g, ';'),
        (l.detalhes?.municipio || '').replace(/,/g, ';'),
        l.criado_em ?? '',
      ].join(','));
      const csvContent = [cabecalho, ...linhas].join('\n');
      const fileName = `audit_logs_${new Date().toISOString().split('T')[0]}.csv`;
      const filePath = `${FileSystem.documentDirectory}${fileName}`;
      await FileSystem.writeAsStringAsync(filePath, csvContent, { encoding: FileSystem.EncodingType.UTF8 });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(filePath, { mimeType: 'text/csv', dialogTitle: 'Exportar Auditoria' });
      } else {
        Alert.alert('Exportado', `Arquivo salvo em:\n${filePath}`);
      }
    } catch {
      Alert.alert('Erro', 'Não foi possível exportar o CSV.');
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background, paddingTop: insets.top }]}>
        <LoadingState message="Carregando auditoria global..." />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={{ paddingTop: insets.top }}>
        <AppHeader
          title="Auditoria global"
          subtitle={`Todos os municípios · ${filtrados.length} registro${filtrados.length !== 1 ? 's' : ''}`}
          onBack={() => router.back()}
          actionIcon="download"
          actionLabel="Exportar CSV"
          onAction={exportarCSV}
        />
      </View>

      {/* Indicadores */}
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.kpiRow}>
          <MetricCard value={logs.length} label="Total" style={styles.kpiCard} />
          <MetricCard value={countByRole('admin')} label="Admins" style={styles.kpiCard} />
          <MetricCard value={countByRole('agente')} label="Agentes" style={styles.kpiCard} />
          <MetricCard value={countByRole('supervisor')} label="Supervisores" tone="success" style={styles.kpiCard} />
        </ScrollView>
      </View>

      {/* Filtros */}
      <View style={styles.filterSection}>
        <Segmented options={PAPEIS} value={filtroRole} onChange={setFiltroRole} accessibilityLabel="Papel de quem fez a ação" style={styles.segmented} />
        <Segmented options={PERIODOS} value={filtroPeriodo} onChange={setFiltroPeriodo} accessibilityLabel="Período" style={styles.segmented} />
      </View>

      {/* Lista */}
      <FlatList
        data={filtrados}
        keyExtractor={item => item.id}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => carregar(true)} tintColor={theme.primary} />}
        ListEmptyComponent={
          <EmptyState
            icon="shield"
            title="Sem registros"
            description="Nenhuma ação auditável encontrada para os filtros selecionados."
          />
        }
        renderItem={({ item: log }) => {
          const isExpanded = expandedId === log.id;
          const config = getAcaoConfig(log.acao);
          const meta = [log.ator_nome, log.detalhes?.municipio].filter(Boolean).join(' · ');

          return (
            <Pressable
              style={({ pressed }) => [styles.logCard, { backgroundColor: pressed ? theme.sunken : theme.surface }]}
              onPress={() => toggleExpand(log.id)}
              accessibilityRole="button"
              accessibilityLabel={[config.label, meta, tempoRelativo(log.criado_em)].filter(Boolean).join(', ')}
              accessibilityState={{ expanded: isExpanded }}
            >
              <View style={styles.logHeader}>
                <IconTile icon={config.icon as any} color={config.tile} />
                <View style={styles.logCopy}>
                  <View style={styles.logTitleRow}>
                    <Text style={[styles.logTitle, { color: theme.text }]} numberOfLines={1}>{config.label}</Text>
                    <Text style={[styles.logTime, TabularNums, { color: theme.textSecondary }]}>
                      {tempoRelativo(log.criado_em)}
                    </Text>
                  </View>
                  {meta ? (
                    <Text style={[styles.metaText, { color: theme.textSecondary }]} numberOfLines={2}>{meta}</Text>
                  ) : null}
                </View>
                <Feather
                  name={isExpanded ? 'chevron-up' : 'chevron-down'}
                  size={18} color={theme.textTertiary}
                />
              </View>

              {/* Expandido */}
              {isExpanded && (
                <View style={[styles.expandedSection, { borderTopColor: theme.divider }]}>
                  <Text style={[styles.expandedTitle, { color: theme.textSecondary }]}>Detalhes</Text>
                  <DetailRow icon="activity" label="Ação" value={textoAcao(log.acao)} theme={theme} />
                  {log.criado_em && (
                    <DetailRow icon="calendar" label="Data e hora" value={formatarDataHora(log.criado_em)} theme={theme} />
                  )}
                  {log.ator_role && (
                    <DetailRow icon="shield" label="Papel" value={log.ator_role} theme={theme} />
                  )}
                  {log.alvo_id && (
                    <DetailRow icon="hash" label="Alvo (id)" value={log.alvo_id} theme={theme} />
                  )}
                  {log.alvo_tipo && (
                    <DetailRow icon="tag" label="Alvo" value={log.alvo_tipo} theme={theme} />
                  )}
                  {log.detalhes && Object.keys(log.detalhes).length > 0 && (
                    <View style={[styles.jsonBlock, { backgroundColor: theme.sunken }]}>
                      <Text style={[styles.jsonLabel, { color: theme.textSecondary }]}>Dados</Text>
                      <Text style={[styles.jsonContent, { color: theme.text }]} selectable>
                        {JSON.stringify(log.detalhes, null, 2)}
                      </Text>
                    </View>
                  )}
                </View>
              )}
            </Pressable>
          );
        }}
      />
    </View>
  );
}

function DetailRow({ icon, label, value, theme }: { icon: string; label: string; value: string; theme: TCSTheme }) {
  return (
    <View style={styles.detailRow}>
      <Feather name={icon as any} size={13} color={theme.textSecondary} />
      <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>{label}:</Text>
      <Text style={[styles.detailValue, { color: theme.text }]} numberOfLines={2}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  kpiRow: { gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
  kpiCard: { width: 112 },
  filterSection: { gap: 10, paddingHorizontal: 16, paddingBottom: 8 },
  segmented: { minHeight: 44 },
  scrollContent: { padding: 16, paddingBottom: 60, gap: 10 },
  logCard: { borderRadius: SpacingAlias.radiusLg, padding: 16 },
  logHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logCopy: { flex: 1, minWidth: 0 },
  logTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logTitle: { ...TextStyles.headline, flex: 1 },
  logTime: { ...TextStyles.footnote },
  metaText: { ...TextStyles.subhead, marginTop: 1 },
  expandedSection: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: 12, paddingTop: 12 },
  expandedTitle: { ...TextStyles.footnote, textTransform: 'uppercase', marginBottom: 8 },
  detailRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginBottom: 6 },
  detailLabel: { ...TextStyles.footnote, fontWeight: FontWeight.semibold },
  detailValue: { ...TextStyles.footnote, flex: 1, flexWrap: 'wrap' },
  jsonBlock: { borderRadius: 10, padding: 12, marginTop: 8 },
  jsonLabel: { ...TextStyles.footnote, textTransform: 'uppercase', marginBottom: 6 },
  jsonContent: { ...TextStyles.caption, ...TextStyles.mono },
});
