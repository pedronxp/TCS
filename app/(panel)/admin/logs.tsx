import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, FlatList,
  RefreshControl, LayoutAnimation, Platform, UIManager,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '../../../context/ThemeContext';
import { supabase } from '../../../utils/supabase';
import { useAuth } from '../../../context/AuthContext';
import { tempoRelativo, formatarDataHora } from '../../../utils/htmlUtils';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { normalizarNivelRisco, riscoLabel } from '../../../utils/riscoUtils';
import {
  AppHeader, EmptyState, IconTile, InsetGroup, InsetRow, LoadingState, MetricCard, OptionSheet, Segmented,
} from '../../../components/ui';
import type { TcTileColor } from '../../../constants/tokens';
import { TabularNums, TextStyles } from '../../../constants/Typography';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type AuditTone = 'primary' | 'success' | 'warning' | 'danger' | 'muted';
const AUDIT_ACTION_LABELS: Record<string, { label: string; tone: AuditTone; icon: string; desc: string }> = {
  usuario_aprovado:        { label: 'Aprovação',  tone: 'success', icon: 'user-check',    desc: 'Usuário aprovado no sistema' },
  usuario_bloqueado:       { label: 'Bloqueio',   tone: 'danger', icon: 'user-x',        desc: 'Usuário bloqueado' },
  token_gerado:            { label: 'Token',      tone: 'primary', icon: 'key',           desc: 'Token de convite gerado' },
  token_revogado:          { label: 'Revogação',  tone: 'warning', icon: 'x-circle',      desc: 'Token revogado' },
  formulario_publicado:    { label: 'Publicação', tone: 'primary', icon: 'upload',        desc: 'Formulário publicado' },
  formulario_despublicado: { label: 'Rascunho',   tone: 'muted', icon: 'download',      desc: 'Formulário despublicado' },
  formulario_excluido:     { label: 'Exclusão',   tone: 'danger', icon: 'trash-2',       desc: 'Formulário excluído' },
  formulario_criado:       { label: 'Criação',    tone: 'success', icon: 'plus-circle',   desc: 'Formulário criado' },
  formulario_duplicado:    { label: 'Duplicação', tone: 'primary', icon: 'copy',          desc: 'Formulário duplicado' },
  sync_sucesso:            { label: 'Sync OK',    tone: 'success', icon: 'upload-cloud',  desc: 'Dados sincronizados' },
  sync_falha:              { label: 'Sync Falha', tone: 'danger', icon: 'cloud-off',     desc: 'Falha na sincronização' },
  vistoria_criada:         { label: 'Vistoria',   tone: 'primary', icon: 'clipboard',     desc: 'Vistoria registrada' },
  role_alterado:           { label: 'Cargo',      tone: 'primary', icon: 'shield',        desc: 'Cargo/permissão alterado' },
  login:                   { label: 'Login',      tone: 'primary', icon: 'log-in',        desc: 'Login realizado' },
};

const TONE_TILE: Record<AuditTone, TcTileColor> = {
  primary: 'blue', success: 'green', warning: 'orange', danger: 'red', muted: 'gray',
};

/** Nível gravado no evento: mostra o rótulo oficial; valores de outra metodologia ficam como estão. */
function textoNivelRisco(valor: unknown): string {
  const bruto = String(valor);
  const nivel = normalizarNivelRisco(bruto, 'r1');
  const conhecido = nivel === normalizarNivelRisco(bruto, 'r4');
  return conhecido && !/iminente/i.test(bruto) ? `${nivel.toUpperCase()} · ${riscoLabel(nivel)}` : bruto.toUpperCase();
}

type FiltroAcao = 'todas' | string;
type FiltroPeriodo = 'todos' | 'hoje' | '7d' | '30d';

const PERIODOS: { value: FiltroPeriodo; label: string }[] = [
  { value: 'todos', label: 'Tudo' },
  { value: 'hoje', label: 'Hoje' },
  { value: '7d', label: '7 dias' },
  { value: '30d', label: '30 dias' },
];

export default function AdminLogsScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const { profile } = useAuth();

  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filtroAcao, setFiltroAcao] = useState<FiltroAcao>('todas');
  const [filtroPeriodo, setFiltroPeriodo] = useState<FiltroPeriodo>('todos');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [escolhendoAcao, setEscolhendoAcao] = useState(false);

  const loadAuditLogs = useCallback(async (showRefresh = false) => {
    if (showRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      let query = supabase
        .from('audit_logs')
        .select('*')
        .order('criado_em', { ascending: false })
        .limit(300);

      if (profile?.municipio) {
        query = query.eq('detalhes->>municipio', profile.municipio);
      }

      const { data } = await query;
      setAuditLogs(data || []);
    } catch { /* silencioso */ } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [profile]);

  useFocusEffect(useCallback(() => { loadAuditLogs(); }, [loadAuditLogs]));

  const toggleExpand = (id: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedId(prev => prev === id ? null : id);
  };

  // Filtro por período
  const filterByPeriodo = (log: any) => {
    if (filtroPeriodo === 'todos') return true;
    if (!log.criado_em) return false;
    const now = new Date();
    const logDate = new Date(log.criado_em);
    if (filtroPeriodo === 'hoje') {
      return logDate.toDateString() === now.toDateString();
    }
    const dias = filtroPeriodo === '7d' ? 7 : 30;
    const cutoff = new Date(now.getTime() - dias * 24 * 60 * 60 * 1000);
    return logDate >= cutoff;
  };

  const filtrados = auditLogs.filter(l => {
    if (!filterByPeriodo(l)) return false;
    if (filtroAcao === 'todas') return true;
    return String(l.acao).toLowerCase() === filtroAcao.toLowerCase();
  });

  // KPIs dinâmicos
  const kpis = [
    { label: 'Total', value: filtrados.length, tone: 'primary' as const, detail: 'registros filtrados' },
    { label: 'Hoje', value: auditLogs.filter(l => new Date(l.criado_em).toDateString() === new Date().toDateString()).length, tone: 'primary' as const, detail: 'eventos recentes' },
    { label: 'Alertas', value: auditLogs.filter(l => ['usuario_bloqueado', 'sync_falha', 'formulario_excluido', 'token_revogado'].includes(l.acao)).length, tone: 'danger' as const, detail: 'pedem atenção' },
    { label: 'Agentes', value: new Set(auditLogs.map(l => l.ator_uid).filter(Boolean)).size, tone: 'success' as const, detail: 'atores identificados' },
  ];

  // Ações únicas para filtro
  const acoesUnicas = ['todas', ...new Set(auditLogs.map(l => l.acao).filter(Boolean))];

  const rotuloAcao = (acao: string) => acao === 'todas' ? 'Todas' : AUDIT_ACTION_LABELS[acao]?.label ?? acao;

  const renderAudit = ({ item }: { item: any }) => {
    const cfg = AUDIT_ACTION_LABELS[item.acao] ?? { label: item.acao, tone: 'primary' as const, icon: 'activity', desc: '' };
    const isExpanded = expandedId === String(item.id);

    const detalhes: { icon: React.ComponentProps<typeof Feather>['name']; rotulo: string; valor: string }[] = [];
    if (item.ator_uid) detalhes.push({ icon: 'hash', rotulo: 'UID do Ator:', valor: item.ator_uid });
    if (item.detalhes?.municipio) detalhes.push({ icon: 'map-pin', rotulo: 'Município:', valor: item.detalhes.municipio });
    if (item.detalhes?.protocolo) detalhes.push({ icon: 'file-text', rotulo: 'Protocolo:', valor: item.detalhes.protocolo });
    if (item.detalhes?.nivel_risco) detalhes.push({ icon: 'alert-triangle', rotulo: 'Nível de Risco:', valor: textoNivelRisco(item.detalhes.nivel_risco) });
    if (item.detalhes?.ip) detalhes.push({ icon: 'wifi', rotulo: 'IP:', valor: item.detalhes.ip });

    return (
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={() => toggleExpand(String(item.id))}
        accessibilityRole="button"
        accessibilityState={{ expanded: isExpanded }}
        style={[styles.auditCard, { backgroundColor: theme.surface }]}
      >
        {/* Header */}
        <View style={styles.auditHeader}>
          <IconTile icon={cfg.icon as any} color={TONE_TILE[cfg.tone]} />
          <View style={{ flex: 1 }}>
            <View style={styles.auditTitleRow}>
              <Text style={[styles.auditTitle, { color: theme.text }]}>{cfg.label}</Text>
              <Text style={[styles.dateText, { color: theme.textSecondary }]}>
                {tempoRelativo(item.criado_em)}
              </Text>
            </View>
            {cfg.desc ? (
              <Text style={[styles.auditDesc, { color: theme.textSecondary }]}>{cfg.desc}</Text>
            ) : null}
          </View>
          <Feather
            name={isExpanded ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={theme.textTertiary}
          />
        </View>

        {/* Actor Row */}
        <View style={[styles.actorRow, { borderTopColor: theme.divider }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.actorName, { color: theme.text }]}>{item.ator_nome || '—'}</Text>
            {item.alvo_tipo && (
              <Text style={[styles.actorTarget, { color: theme.textSecondary }]} numberOfLines={1}>
                → {item.alvo_tipo}
              </Text>
            )}
          </View>
          <Text style={[styles.dateDetail, TabularNums, { color: theme.textSecondary }]}>
            {formatarDataHora(item.criado_em)}
          </Text>
        </View>

        {/* Expanded Details */}
        {isExpanded && (
          <View style={[styles.expandedSection, { borderTopColor: theme.divider }]}>
            <Text style={[styles.expandedTitle, { color: theme.textSecondary }]}>DETALHES DO EVENTO</Text>
            {detalhes.map(d => (
              <View key={d.rotulo} style={styles.detailRow}>
                <Feather name={d.icon} size={13} color={theme.textSecondary} />
                <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>{d.rotulo}</Text>
                <Text style={[styles.detailValue, { color: theme.text }]} numberOfLines={d.icon === 'hash' ? 1 : undefined}>{d.valor}</Text>
              </View>
            ))}
          </View>
        )}
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={{ paddingTop: insets.top }}>
        <AppHeader
          title="Auditoria municipal"
          subtitle={`${profile?.municipio || 'Geral'} · ${filtrados.length} registro${filtrados.length !== 1 ? 's' : ''}`}
          onBack={() => router.back()}
          actionIcon="refresh-cw"
          actionLabel="Atualizar auditoria"
          onAction={() => loadAuditLogs(true)}
        />
      </View>

      {/* KPIs */}
      <View style={styles.kpiGrid}>
        {kpis.map(kpi => (
          <MetricCard key={kpi.label} {...kpi} style={styles.kpiCard} />
        ))}
      </View>

      {/* Filtros: Período + Ação */}
      <View style={styles.filterSection}>
        <View style={styles.padded}>
          <Segmented options={PERIODOS} value={filtroPeriodo} onChange={setFiltroPeriodo} accessibilityLabel="Período" style={styles.segmented} />
        </View>
        <InsetGroup>
          <InsetRow title="Ação" value={rotuloAcao(filtroAcao)} onPress={() => setEscolhendoAcao(true)} />
        </InsetGroup>
      </View>

      {loading ? (
        <LoadingState message="Carregando auditoria..." />
      ) : (
        <FlatList
          data={filtrados}
          keyExtractor={item => String(item.id)}
          renderItem={renderAudit}
          contentContainerStyle={[styles.listContent, { paddingBottom: bottomPad }]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadAuditLogs(true)}
              tintColor={theme.primary}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon="shield"
              title="Sem registros"
              description="Ações administrativas da sua cidade aparecerão aqui automaticamente."
            />
          }
        />
      )}

      <OptionSheet
        visible={escolhendoAcao}
        title="Tipo de ação"
        options={acoesUnicas.map(acao => ({
          key: acao,
          title: rotuloAcao(acao),
          icon: AUDIT_ACTION_LABELS[acao]?.icon as any,
          selected: filtroAcao === acao,
        }))}
        onSelect={key => { setFiltroAcao(key); setEscolhendoAcao(false); }}
        onDismiss={() => setEscolhendoAcao(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  // KPIs
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, padding: 16 },
  kpiCard: { flexGrow: 1, flexBasis: '46%' },

  // Filtros
  filterSection: { gap: 10, paddingBottom: 4 },
  padded: { paddingHorizontal: 16 },
  segmented: { minHeight: 48 },

  listContent: { padding: 16, paddingBottom: 100, gap: 10 },

  // Cards
  auditCard: { borderRadius: 12, padding: 16 },
  auditHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 },
  auditTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  auditTitle: { ...TextStyles.headline, flex: 1 },
  auditDesc: { ...TextStyles.subhead, marginTop: 1 },
  dateText: { ...TextStyles.footnote },

  // Actor
  actorRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10,
  },
  actorName: { ...TextStyles.subhead, fontWeight: '600' },
  actorTarget: { ...TextStyles.footnote, marginTop: 1 },
  dateDetail: { ...TextStyles.footnote },

  // Expanded
  expandedSection: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: 10, paddingTop: 10 },
  expandedTitle: { ...TextStyles.footnote, marginBottom: 8 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  detailLabel: { ...TextStyles.footnote },
  detailValue: { ...TextStyles.footnote, flex: 1 },
});
