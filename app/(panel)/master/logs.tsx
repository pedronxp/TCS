import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, Pressable, FlatList,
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
import { AppHeader, Badge, EmptyState, LoadingState, Segmented } from '../../../components/ui';
import { SpacingAlias } from '../../../constants/Spacing';
import { TabularNums, TextStyles } from '../../../constants/Typography';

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

type ActionVariant = 'success' | 'info' | 'warning' | 'error' | 'neutral';
// Categoria (selo) e título de cada ação, como na prancha.
const ACAO_CONFIG: Record<string, { categoria: string; variant: ActionVariant; titulo: string }> = {
  usuario_aprovado:        { categoria: 'Aprovação', variant: 'success', titulo: 'Usuário aprovado' },
  usuario_bloqueado:       { categoria: 'Bloqueio', variant: 'error', titulo: 'Usuário bloqueado' },
  token_gerado:            { categoria: 'Token', variant: 'info', titulo: 'Token gerado' },
  token_revogado:          { categoria: 'Token', variant: 'warning', titulo: 'Token revogado' },
  formulario_publicado:    { categoria: 'Formulário', variant: 'neutral', titulo: 'Formulário publicado' },
  formulario_despublicado: { categoria: 'Formulário', variant: 'neutral', titulo: 'Formulário despublicado' },
  formulario_excluido:     { categoria: 'Formulário', variant: 'error', titulo: 'Formulário excluído' },
  formulario_criado:       { categoria: 'Formulário', variant: 'success', titulo: 'Formulário criado' },
  formulario_duplicado:    { categoria: 'Formulário', variant: 'neutral', titulo: 'Formulário duplicado' },
};

const PAPEL_LABEL: Record<string, string> = {
  admin: 'Admin', agente: 'Agente', agent: 'Agente', supervisor: 'Supervisor', master_admin: 'Master',
};

function textoAcao(acao: string) {
  const texto = acao.replace(/_/g, ' ');
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function getAcaoConfig(acao: string) {
  return ACAO_CONFIG[acao] ?? { categoria: 'Ação', variant: 'neutral' as const, titulo: textoAcao(acao) };
}

/** Tira identificadores técnicos (id, *_id, uid) dos dados mostrados: a tela mostra nomes, nunca ids. */
function semIds(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(semIds);
  if (valor && typeof valor === 'object') {
    return Object.fromEntries(
      Object.entries(valor as Record<string, unknown>)
        .filter(([k]) => !/(^id$|_id$|uid$|^uuid)/i.test(k))
        .map(([k, v]) => [k, semIds(v)]),
    );
  }
  return valor;
}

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

  const papeis: { value: RoleFiltro; label: string }[] = [
    { value: 'todos', label: `Todos ${logs.length}` },
    { value: 'admin', label: `Admin ${countByRole('admin')}` },
    { value: 'agente', label: `Agente ${countByRole('agente')}` },
    { value: 'supervisor', label: `Superv. ${countByRole('supervisor')}` },
  ];

  const cabecalho = (
    <View style={{ paddingTop: insets.top }}>
      <AppHeader
        title="Auditoria global"
        onBack={() => router.back()}
        backLabel="Início"
        actionIcon="share"
        actionLabel="Exportar CSV"
        onAction={exportarCSV}
      />
    </View>
  );

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        {cabecalho}
        <LoadingState message="Carregando auditoria global..." />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {cabecalho}

      <FlatList
        data={filtrados}
        keyExtractor={item => item.id}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => carregar(true)} tintColor={theme.primary} />}
        ListHeaderComponent={(
          <View style={styles.topo}>
            <Text style={[TextStyles.subhead, styles.resumo, { color: theme.textSecondary }]}>
              {`Todos os municípios · ${filtrados.length} ${filtrados.length === 1 ? 'registro' : 'registros'}`}
            </Text>
            <View style={styles.filtro}>
              <Text style={[TextStyles.footnote, styles.filtroRotulo, { color: theme.textSecondary }]}>PAPEL</Text>
              <Segmented options={papeis} value={filtroRole} onChange={setFiltroRole} accessibilityLabel="Papel de quem fez a ação" />
            </View>
            <View style={styles.filtro}>
              <Text style={[TextStyles.footnote, styles.filtroRotulo, { color: theme.textSecondary }]}>PERÍODO</Text>
              <Segmented options={PERIODOS} value={filtroPeriodo} onChange={setFiltroPeriodo} accessibilityLabel="Período" />
            </View>
          </View>
        )}
        ListEmptyComponent={
          <EmptyState
            icon="shield"
            title="Sem registros"
            description="Nenhuma ação auditável encontrada para os filtros selecionados."
            actionLabel={filtroRole !== 'todos' || filtroPeriodo !== 'todos' ? 'Mostrar tudo' : undefined}
            onAction={filtroRole !== 'todos' || filtroPeriodo !== 'todos' ? () => { setFiltroRole('todos'); setFiltroPeriodo('todos'); } : undefined}
          />
        }
        ListFooterComponent={filtrados.length ? (
          <Text style={[TextStyles.footnote, styles.rodape, { color: theme.textSecondary }]}>Toque num registro para ver os dados enviados.</Text>
        ) : undefined}
        renderItem={({ item: log, index }) => {
          const isExpanded = expandedId === log.id;
          const config = getAcaoConfig(log.acao);
          const papel = log.ator_role ? (PAPEL_LABEL[log.ator_role] ?? log.ator_role) : null;
          const meta = [log.ator_nome, papel, log.detalhes?.municipio].filter(Boolean).join(' · ');
          const dados = log.detalhes ? semIds(log.detalhes) as Record<string, unknown> : null;
          const primeiro = index === 0;
          const ultimo = index === filtrados.length - 1;

          return (
            <View
              style={[
                styles.celula,
                { backgroundColor: theme.surface },
                primeiro && styles.celulaTopo,
                ultimo && styles.celulaFim,
              ]}
            >
              {!primeiro ? <View style={[styles.separador, { backgroundColor: theme.divider }]} /> : null}
              <Pressable
                style={({ pressed }) => [styles.logLinha, pressed && { backgroundColor: theme.sunken }]}
                onPress={() => toggleExpand(log.id)}
                accessibilityRole="button"
                accessibilityLabel={[config.titulo, meta, tempoRelativo(log.criado_em)].filter(Boolean).join(', ')}
                accessibilityState={{ expanded: isExpanded }}
              >
                <View style={styles.logCopy}>
                  <View style={styles.logTitleRow}>
                    <Badge label={config.categoria} variant={config.variant} size="sm" />
                    <Text style={[TextStyles.subhead, TabularNums, { color: theme.textSecondary }]}>{tempoRelativo(log.criado_em)}</Text>
                  </View>
                  <Text style={[TextStyles.body, { color: theme.text }]} numberOfLines={1}>{config.titulo}</Text>
                  {meta ? <Text style={[TextStyles.subhead, { color: theme.textSecondary }]} numberOfLines={2}>{meta}</Text> : null}
                </View>
                <Feather name={isExpanded ? 'chevron-up' : 'chevron-down'} size={18} color={theme.textTertiary} />
              </Pressable>

              {isExpanded && (
                <View style={[styles.expandedSection, { borderTopColor: theme.divider }]}>
                  <DetailRow label="Ação" value={textoAcao(log.acao)} theme={theme} />
                  {log.criado_em ? <DetailRow label="Data e hora" value={formatarDataHora(log.criado_em)} theme={theme} /> : null}
                  {papel ? <DetailRow label="Papel" value={papel} theme={theme} /> : null}
                  {log.alvo_tipo ? <DetailRow label="Alvo" value={log.alvo_tipo} theme={theme} /> : null}
                  {dados && Object.keys(dados).length > 0 && (
                    <View style={[styles.jsonBlock, { backgroundColor: theme.sunken }]}>
                      <Text style={[styles.jsonContent, { color: theme.text }]} selectable>
                        {JSON.stringify(dados, null, 2)}
                      </Text>
                    </View>
                  )}
                </View>
              )}
            </View>
          );
        }}
      />
    </View>
  );
}

function DetailRow({ label, value, theme }: { label: string; value: string; theme: TCSTheme }) {
  return (
    <View style={styles.detailRow}>
      <Text style={[TextStyles.subhead, styles.detailLabel, { color: theme.textSecondary }]}>{label}</Text>
      <Text style={[TextStyles.subhead, styles.detailValue, { color: theme.text }]} numberOfLines={2}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topo: { gap: 14, paddingBottom: 16 },
  resumo: { marginHorizontal: 4 },
  filtro: { gap: 6 },
  filtroRotulo: { marginLeft: 16 },
  scrollContent: { paddingHorizontal: 16, paddingTop: 4 },
  celula: { overflow: 'hidden' },
  celulaTopo: { borderTopLeftRadius: SpacingAlias.radiusLg, borderTopRightRadius: SpacingAlias.radiusLg },
  celulaFim: { borderBottomLeftRadius: SpacingAlias.radiusLg, borderBottomRightRadius: SpacingAlias.radiusLg },
  separador: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
  logLinha: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  logCopy: { flex: 1, minWidth: 0, gap: 2 },
  logTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 },
  expandedSection: { borderTopWidth: StyleSheet.hairlineWidth, marginLeft: 16, paddingRight: 16, paddingVertical: 10, gap: 6 },
  detailRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  detailLabel: { width: 96 },
  detailValue: { flex: 1, flexWrap: 'wrap' },
  jsonBlock: { borderRadius: 10, padding: 12, marginTop: 4 },
  jsonContent: { ...TextStyles.caption, ...TextStyles.mono },
  rodape: { marginHorizontal: 16, marginTop: 8 },
});
