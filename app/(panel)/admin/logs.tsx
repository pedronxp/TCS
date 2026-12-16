import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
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
  AppHeader, Badge, EmptyState, InsetGroup, InsetRow, LoadingState, MetricCard, OptionSheet, Segmented,
} from '../../../components/ui';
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

const TONE_BADGE: Record<AuditTone, 'info' | 'success' | 'warning' | 'error' | 'neutral'> = {
  primary: 'info', success: 'success', warning: 'warning', danger: 'error', muted: 'neutral',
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
    { label: 'Filtrados', value: filtrados.length, tone: 'primary' as const, detail: 'registros no filtro' },
    { label: 'Hoje', value: auditLogs.filter(l => new Date(l.criado_em).toDateString() === new Date().toDateString()).length, tone: 'primary' as const, detail: 'eventos recentes' },
    { label: 'Alertas', value: auditLogs.filter(l => ['usuario_bloqueado', 'sync_falha', 'formulario_excluido', 'token_revogado'].includes(l.acao)).length, tone: 'danger' as const, detail: 'pedem atenção' },
    { label: 'Atores', value: new Set(auditLogs.map(l => l.ator_uid).filter(Boolean)).size, tone: 'success' as const, detail: 'atores identificados' },
  ];

  // Ações únicas para filtro
  const acoesUnicas = ['todas', ...new Set(auditLogs.map(l => l.acao).filter(Boolean))];

  const rotuloAcao = (acao: string) => acao === 'todas' ? 'Todas' : AUDIT_ACTION_LABELS[acao]?.label ?? acao;

  const rotuloDia = (iso: string) => {
    const d = new Date(iso);
    const hoje = new Date();
    const ontem = new Date(hoje.getTime() - 86400000);
    const dm = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    if (d.toDateString() === hoje.toDateString()) return `Hoje · ${dm}`;
    if (d.toDateString() === ontem.toDateString()) return `Ontem · ${dm}`;
    return `${d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')} · ${dm}`;
  };

  const dias: { chave: string; rotulo: string; itens: any[] }[] = [];
  for (const log of filtrados) {
    if (!log.criado_em) continue;
    const chave = new Date(log.criado_em).toDateString();
    let dia = dias.find(d => d.chave === chave);
    if (!dia) { dia = { chave, rotulo: rotuloDia(log.criado_em), itens: [] }; dias.push(dia); }
    dia.itens.push(log);
  }

  const renderAudit = (item: any) => {
    const cfg = AUDIT_ACTION_LABELS[item.acao] ?? { label: item.acao, tone: 'primary' as const, icon: 'activity', desc: '' };
    const isExpanded = expandedId === String(item.id);

    const detalhes: { rotulo: string; valor: string }[] = [];
    if (item.detalhes?.municipio) detalhes.push({ rotulo: 'Município', valor: item.detalhes.municipio });
    if (item.detalhes?.protocolo) detalhes.push({ rotulo: 'Protocolo', valor: item.detalhes.protocolo });
    if (item.detalhes?.nivel_risco) detalhes.push({ rotulo: 'Nível de risco', valor: textoNivelRisco(item.detalhes.nivel_risco) });
    if (item.detalhes?.ip) detalhes.push({ rotulo: 'IP', valor: item.detalhes.ip });
    const hora = new Date(item.criado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

    return (
      <View key={String(item.id)}>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => toggleExpand(String(item.id))}
          accessibilityRole="button"
          accessibilityState={{ expanded: isExpanded }}
          style={styles.auditRow}
        >
          <Text style={[styles.hora, TabularNums, { color: theme.textSecondary }]}>{hora}</Text>
          <View style={{ flex: 1, gap: 3 }}>
            <View style={styles.auditTitleRow}>
              <Badge label={cfg.label} variant={TONE_BADGE[cfg.tone]} size="sm" showDot />
              <Text style={[styles.dateText, { color: theme.textSecondary }]}>{tempoRelativo(item.criado_em)}</Text>
            </View>
            {cfg.desc ? <Text style={[styles.auditDesc, { color: theme.text }]}>{cfg.desc}</Text> : null}
            {item.ator_nome ? (
              <Text style={[styles.actorTarget, { color: theme.textSecondary }]} numberOfLines={1}>
                {item.ator_nome}{item.alvo_tipo ? ` → ${item.alvo_tipo}` : ''}
              </Text>
            ) : null}
          </View>
          <Feather name={isExpanded ? 'chevron-up' : 'chevron-right'} size={18} color={theme.textTertiary} />
        </TouchableOpacity>
        {isExpanded && detalhes.length > 0 ? (
          <View style={styles.expandedSection}>
            {detalhes.map(d => (
              <View key={d.rotulo} style={styles.detailRow}>
                <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>{d.rotulo}</Text>
                <Text style={[styles.detailValue, { color: theme.text }]}>{d.valor}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader
        title="Auditoria"
        subtitle={`${profile?.municipio || 'Geral'} · ${filtrados.length} registro${filtrados.length !== 1 ? 's' : ''}`}
        large
        backLabel="Início"
        onBack={() => router.back()}
        actionIcon="refresh-cw"
        actionLabel="Atualizar auditoria"
        onAction={() => loadAuditLogs(true)}
        secondaryIcon="filter"
        secondaryLabel="Filtrar por ação"
        onSecondary={() => setEscolhendoAcao(true)}
        style={{ paddingTop: insets.top + 8 }}
      />

      <View style={styles.filterSection}>
        <View style={styles.padded}>
          <Segmented options={PERIODOS} value={filtroPeriodo} onChange={setFiltroPeriodo} accessibilityLabel="Período" style={styles.segmented} />
        </View>
        {filtroAcao !== 'todas' ? (
          <InsetGroup>
            <InsetRow title={`Ação: ${rotuloAcao(filtroAcao)}`} value="Limpar" onPress={() => setFiltroAcao('todas')} chevron={false} />
          </InsetGroup>
        ) : null}
      </View>

      <View style={styles.kpiGrid}>
        {kpis.map(kpi => (
          <MetricCard key={kpi.label} {...kpi} style={styles.kpiCard} />
        ))}
      </View>

      {loading ? (
        <LoadingState message="Carregando auditoria..." />
      ) : (
        <ScrollView
          contentContainerStyle={[styles.listContent, { paddingBottom: bottomPad }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadAuditLogs(true)} tintColor={theme.primary} />}
        >
          {dias.length === 0 ? (
            <EmptyState
              icon="shield"
              title="Sem registros"
              description="Ações administrativas da sua cidade aparecerão aqui automaticamente."
              actionLabel={filtroAcao !== 'todas' || filtroPeriodo !== 'todos' ? 'Mostrar tudo' : undefined}
              onAction={() => { setFiltroAcao('todas'); setFiltroPeriodo('todos'); }}
            />
          ) : dias.map(dia => (
            <InsetGroup key={dia.chave} header={`${dia.rotulo} · ${dia.itens.length}`} style={styles.diaGrupo}>
              {dia.itens.map(renderAudit)}
            </InsetGroup>
          ))}
        </ScrollView>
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

  listContent: { paddingVertical: 8, gap: 12 },
  diaGrupo: {},
  auditRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  hora: { ...TextStyles.footnote, width: 40, marginTop: 3, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) },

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
  expandedSection: { paddingHorizontal: 68, paddingBottom: 12, gap: 6 },
  expandedTitle: { ...TextStyles.footnote, marginBottom: 8 },
  detailRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  detailLabel: { ...TextStyles.footnote, width: 90 },
  detailValue: { ...TextStyles.footnote, flex: 1 },
});
