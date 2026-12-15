import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, RefreshControl
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '../../../context/ThemeContext';
import { supabase } from '../../../utils/supabase';
import { logger } from '../../../utils/logger';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import {
  AppHeader, EmptyState, InsetGroup, InsetRow, LoadingState, MetricCard, RISK_LABELS, Segmented, StateBanner,
} from '../../../components/ui';
import { TabularNums, TextStyles } from '../../../constants/Typography';

type Periodo = '7d' | '30d' | '90d';

const PERIODOS: { value: Periodo; label: string }[] = [
  { value: '7d', label: '7 dias' },
  { value: '30d', label: '30 dias' },
  { value: '90d', label: '90 dias' },
];

function getDias(periodo: Periodo): number {
  return periodo === '7d' ? 7 : periodo === '30d' ? 30 : 90;
}


interface BarData {
  label: string;
  value: number;
  max: number;
  color: string;
}

export default function EstatisticasScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [periodo, setPeriodo] = useState<Periodo>('30d');
  const [municipio, setMunicipio] = useState('');
  const [vistorias, setVistorias] = useState<any[]>([]);

  const carregar = async (showRefresh = false) => {
    if (showRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const { data: user } = await supabase.rpc('get_my_user_profile');
      if (!user) return;
      setMunicipio(user.municipio || '');

      const dias = getDias(periodo);
      const desde = new Date(Date.now() - dias * 24 * 3600000).toISOString();

      let query = supabase
        .from('vistorias')
        .select('id, nivelRisco, dataVistoria, agenteUid, agenteNome, municipio')
        .gte('dataVistoria', desde);

      if (!['master_admin', 'owner'].includes(user.role)) {
        query = query.eq('municipio', user.municipio);
      }

      const { data } = await query;
      setVistorias(data || []);
    } catch (e) {
      logger.error('system', 'Erro estatísticas', { erro: String(e) });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(useCallback(() => { carregar(); }, [periodo]));

  // Cálculos
  const total = vistorias.length;
  const r4 = vistorias.filter(v => v.nivelRisco === 'r4').length;
  // 'alto' é o valor legado do R3.
  const r3 = vistorias.filter(v => v.nivelRisco === 'r3' || v.nivelRisco === 'alto').length;
  const medio = vistorias.filter(v => v.nivelRisco === 'r2' || v.nivelRisco === 'medio').length;
  const baixo = vistorias.filter(v => v.nivelRisco === 'r1' || v.nivelRisco === 'baixo').length;

  // Ranking de agentes
  const contagemAgentes: Record<string, { uid: string; nome: string; count: number; municipio: string }> = {};
  vistorias.forEach(v => {
    const uid = v.agenteUid || 'desconhecido';
    const nome = v.agenteNome || 'Desconhecido';
    const muni = v.municipio || '—';
    if (!contagemAgentes[uid]) contagemAgentes[uid] = { uid, nome, count: 0, municipio: muni };
    contagemAgentes[uid].count++;
  });
  const agentes = Object.values(contagemAgentes).sort((a, b) => b.count - a.count);
  // Os totais da equipe contam todos; o ranking mostra só os 5 primeiros.
  const rankingAgentes = agentes.slice(0, 5);

  // Vistorias por dia — agrupa no período selecionado (máx 14 barras)
  const diasGrafico = Math.min(getDias(periodo), 14);
  const barData: BarData[] = Array.from({ length: diasGrafico }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (diasGrafico - 1 - i));
    const dateStr = d.toISOString().split('T')[0];
    // Formato: dd/mm para 30d+, só o dia para 7d
    const label = diasGrafico <= 7
      ? d.getDate().toString()
      : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
    const value = vistorias.filter(v => v.dataVistoria?.startsWith(dateStr)).length;
    return { label, value, max: 0, color: theme.primary };
  });
  const maxBar = Math.max(...barData.map(b => b.value), 1);

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <LoadingState />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={{ paddingTop: insets.top }}>
        <AppHeader title="Indicadores operacionais" subtitle={municipio || 'Visão global'} onBack={() => router.back()} />
      </View>

      {/* Filtro de período */}
      <View style={styles.filterBar}>
        <Segmented options={PERIODOS} value={periodo} onChange={setPeriodo} accessibilityLabel="Período" style={styles.segmented} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => carregar(true)} tintColor={theme.primary} />}
      >
        {total === 0 ? (
          <View style={styles.padded}>
            <StateBanner title="Sem dados no período" description="Selecione outro intervalo ou atualize a consulta." variant="info" />
          </View>
        ) : null}

        <View style={styles.padded}>
          <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.textSecondary }]}>Resumo do Período</Text>
          <View style={styles.kpiRow}>
            {[
              { label: 'Total', value: total, tone: 'primary' as const },
              { label: RISK_LABELS.R4, value: r4, tone: 'r4' as const },
              { label: RISK_LABELS.R3, value: r3, tone: 'r3' as const },
              { label: RISK_LABELS.R2, value: medio, tone: 'r2' as const },
              { label: RISK_LABELS.R1, value: baixo, tone: 'r1' as const },
            ].map(k => (
              <MetricCard key={k.label} value={k.value} label={k.label} tone={k.tone} style={styles.kpiCard} />
            ))}
          </View>
        </View>

        {/* Distribuição de risco */}
        <InsetGroup header="Distribuição por Risco">
          {[
            { label: RISK_LABELS.R4, value: r4, color: theme.riscoR4, outline: false },
            { label: RISK_LABELS.R3, value: r3, color: theme.riscoR3, outline: false },
            { label: RISK_LABELS.R2, value: medio, color: theme.riscoR2, outline: !theme.isDark },
            { label: RISK_LABELS.R1, value: baixo, color: theme.riscoR1, outline: false },
          ].map(item => {
            const pct = total > 0 ? (item.value / total) * 100 : 0;
            return (
              <View key={item.label} style={styles.riskRow} accessible accessibilityLabel={`${item.label}: ${item.value}, ${pct.toFixed(0)}%`}>
                <Text style={[styles.riskLabel, { color: theme.text }]}>{item.label}</Text>
                <View style={[styles.riskBarBg, { backgroundColor: theme.sunken }]}>
                  <View style={[styles.riskBarFill, { width: `${pct}%`, backgroundColor: item.color }, item.outline && pct > 0 && { borderWidth: 1, borderColor: theme.riscoR2Outline }]} />
                </View>
                <Text style={[styles.riskCount, TabularNums, { color: theme.text }]}>
                  {item.value}
                  <Text style={[styles.riskPct, { color: theme.textSecondary }]}> ({pct.toFixed(0)}%)</Text>
                </Text>
              </View>
            );
          })}
        </InsetGroup>

        {/* Gráfico de barras: período selecionado */}
        <InsetGroup header={`Vistorias — ${diasGrafico === 7 ? 'Últimos 7 Dias' : diasGrafico === 14 ? 'Últimas 2 Semanas' : `Últimos ${diasGrafico} Dias`}`}>
          <View style={styles.chartCard}>
            <View style={styles.barsContainer}>
              {barData.map((b, i) => (
                <View key={i} style={styles.barCol}>
                  <Text style={[styles.barCount, TabularNums, { color: theme.primaryText }]}>{b.value || ''}</Text>
                  <View style={[styles.barBg, { backgroundColor: theme.sunken }]}>
                    <View
                      style={[
                        styles.barFill,
                        {
                          height: `${(b.value / maxBar) * 100}%`,
                          backgroundColor: theme.primary,
                        }
                      ]}
                    />
                  </View>
                  <Text style={[styles.barLabel, { color: theme.textSecondary }]}>{b.label}</Text>
                </View>
              ))}
            </View>
          </View>
        </InsetGroup>

        {/* Resumo de agentes */}
        {rankingAgentes.length > 0 && (
          <InsetGroup>
            <InsetRow title="Agentes ativos" value={String(agentes.length)} />
            <InsetRow title="Média por agente" value={agentes.length > 0 ? (total / agentes.length).toFixed(1) : '0'} />
            <InsetRow title="Recorde do período" value={String(rankingAgentes[0]?.count ?? 0)} />
          </InsetGroup>
        )}

        {/* Ranking agentes */}
        {rankingAgentes.length === 0 ? (
          <View style={styles.padded}>
            <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.textSecondary }]}>Top Agentes</Text>
            <EmptyState icon="users" title="Sem agentes no período" description="O ranking aparecerá depois que houver vistorias concluídas." />
          </View>
        ) : (
          <InsetGroup header="Top Agentes" separatorInset={80}>
            {rankingAgentes.map((a, i) => (
              <InsetRow
                key={a.uid}
                leading={(
                  <View style={styles.rankLeading}>
                    <Text style={[styles.rankPos, TabularNums, { color: i < 3 ? theme.primaryText : theme.textSecondary }]}>#{i + 1}</Text>
                    <View style={[styles.rankAvatar, { backgroundColor: theme.sunken }]}>
                      <Text style={[styles.rankAvatarText, { color: theme.primaryText }]}>{a.nome[0]?.toUpperCase()}</Text>
                    </View>
                  </View>
                )}
                title={a.nome}
                subtitle={a.municipio}
                value={`${a.count} vistoria${a.count !== 1 ? 's' : ''}`}
              />
            ))}
          </InsetGroup>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  filterBar: { paddingHorizontal: 16, paddingVertical: 12 },
  segmented: { minHeight: 48 },
  scrollContent: { paddingTop: 4, paddingBottom: 60, gap: 20 },
  padded: { paddingHorizontal: 16 },
  sectionTitle: { ...TextStyles.footnote, textTransform: 'uppercase', marginLeft: 16, marginBottom: 6 },
  kpiRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpiCard: {
    width: '48%', flexGrow: 1,
  },
  riskRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10, minHeight: 44 },
  riskLabel: { ...TextStyles.subhead, width: 92 },
  riskBarBg: { flex: 1, height: 10, borderRadius: 5, overflow: 'hidden' },
  riskBarFill: { height: '100%', borderRadius: 5 },
  riskCount: { ...TextStyles.subhead, fontWeight: '600', minWidth: 68, textAlign: 'right' },
  riskPct: { ...TextStyles.footnote },
  chartCard: { padding: 16 },
  barsContainer: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 130 },
  barCol: { flex: 1, alignItems: 'center', height: '100%', justifyContent: 'flex-end' },
  barCount: { fontSize: 11, fontWeight: '600', marginBottom: 4 },
  barBg: { width: '100%', flex: 1, borderRadius: 6, overflow: 'hidden', justifyContent: 'flex-end' },
  barFill: { width: '100%', borderRadius: 6, minHeight: 4 },
  barLabel: { fontSize: 10, marginTop: 4 },
  rankLeading: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rankPos: { ...TextStyles.footnote, fontWeight: '600', width: 24 },
  rankAvatar: { width: 36, height: 36, borderRadius: 18, justifyContent: 'center', alignItems: 'center' },
  rankAvatarText: { ...TextStyles.headline },
});
