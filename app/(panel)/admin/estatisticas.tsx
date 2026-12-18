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
  AppHeader, EmptyState, InsetGroup, InsetRow, LoadingState, MetricCard, RISK_LABELS, RiskBadge, Segmented,
} from '../../../components/ui';
import type { RiskCode } from '../../../components/ui';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import { tcTile, type TcTileColor } from '../../../constants/tokens';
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
  /** Data completa para leitores de tela. */
  dia: string;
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
  const [periodo, setPeriodo] = useState<Periodo>('7d');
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
  const contagemAgentes: Record<string, { uid: string; nome: string; count: number }> = {};
  vistorias.forEach(v => {
    const uid = v.agenteUid || 'desconhecido';
    const nome = v.agenteNome || 'Agente sem nome';
    if (!contagemAgentes[uid]) contagemAgentes[uid] = { uid, nome, count: 0 };
    contagemAgentes[uid].count++;
  });
  const agentes = Object.values(contagemAgentes).sort((a, b) => b.count - a.count);
  // Os totais da equipe contam todos; o ranking mostra só os 5 primeiros.
  const rankingAgentes = agentes.slice(0, 5);

  // Vistorias por dia: agrupa no período selecionado (máx 14 barras)
  const dias = getDias(periodo);
  const diasGrafico = Math.min(dias, 14);
  // Dia no fuso do aparelho (toISOString usaria UTC e jogaria a noite para o dia seguinte).
  const diaIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const porDia: Record<string, number> = {};
  vistorias.forEach(v => {
    const d = v.dataVistoria ? new Date(v.dataVistoria) : null;
    if (d && !Number.isNaN(d.getTime())) porDia[diaIso(d)] = (porDia[diaIso(d)] ?? 0) + 1;
  });
  const barData: BarData[] = Array.from({ length: diasGrafico }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (diasGrafico - 1 - i));
    // Só o dia; com 14 barras, um rótulo sim e outro não (o mais recente sempre aparece).
    const label = diasGrafico <= 7 || (diasGrafico - 1 - i) % 2 === 0 ? String(d.getDate()).padStart(2, '0') : '';
    const value = porDia[diaIso(d)] ?? 0;
    return { label, dia: d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' }), value, max: 0, color: theme.primary };
  });
  const maxBar = Math.max(...barData.map(b => b.value), 1);
  const mediaDia = total / dias;

  // Ritmo: acumulado dia a dia no período inteiro.
  const acumulado: number[] = [];
  let soma = 0;
  for (let i = dias - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    soma += porDia[diaIso(d)] ?? 0;
    acumulado.push(soma);
  }

  const inicio = new Date(Date.now() - (dias - 1) * 24 * 3600000);
  const fim = new Date();
  const mesCurto = (d: Date) => d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
  const intervalo = inicio.getMonth() === fim.getMonth() && inicio.getFullYear() === fim.getFullYear()
    ? `${String(inicio.getDate()).padStart(2, '0')} a ${String(fim.getDate()).padStart(2, '0')} ${mesCurto(fim)} ${fim.getFullYear()}`
    : `${String(inicio.getDate()).padStart(2, '0')} ${mesCurto(inicio)} a ${String(fim.getDate()).padStart(2, '0')} ${mesCurto(fim)} ${fim.getFullYear()}`;
  const fmt1 = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const pct = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);
  const niveis: { code: RiskCode; value: number; cor: string }[] = [
    { code: 'R4', value: r4, cor: theme.riscoR4 },
    { code: 'R3', value: r3, cor: theme.riscoR3 },
    { code: 'R2', value: medio, cor: theme.riscoR2 },
    { code: 'R1', value: baixo, cor: theme.riscoR1 },
  ];

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <LoadingState />
      </View>
    );
  }

  const titulo = (texto: string, detalhe?: React.ReactNode) => (
    <View style={styles.secaoTopo}>
      <Text accessibilityRole="header" style={[TextStyles.title3, { color: theme.text }]}>{texto}</Text>
      {detalhe}
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top, paddingBottom: bottomPad }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => carregar(true)} tintColor={theme.primary} />}
      >
        <AppHeader
          title="Indicadores"
          subtitle={municipio ? `${municipio.replace(/\s*\([A-Z]{2}\)$/, '')} · operação de campo` : 'Visão global · operação de campo'}
          large
          onBack={() => router.back()}
          backLabel="Início"
        />

        <View style={styles.padded}>
          <Segmented options={PERIODOS} value={periodo} onChange={setPeriodo} accessibilityLabel="Período" />
          <Text style={[TextStyles.footnote, styles.intervalo, { color: theme.textSecondary }]}>{intervalo}</Text>
        </View>

        <View style={[styles.padded, styles.kpiRow]}>
          <MetricCard value={total} label="Vistorias" detail="no período" icon="file-text" tone="primary" style={styles.kpiCard} />
          {/* Soma de dois níveis: tom roxo, nunca a cor de um nível só. */}
          <MetricCard value={r3 + r4} label="R3 e R4" detail="risco alto ou muito alto" icon="alert-triangle" tone="purple" style={styles.kpiCard} />
          <MetricCard value={baixo} label="R1" detail="risco baixo" icon="check-circle" tone="r1" style={styles.kpiCard} />
          <MetricCard value={medio} label="R2" detail="risco médio" icon="alert-circle" tone="r2" style={styles.kpiCard} />
        </View>

        {total === 0 ? (
          <EmptyState icon="bar-chart-2" title="Sem vistorias no período" description="Escolha outro intervalo ou puxe para atualizar." />
        ) : (
          <>
            <View style={styles.padded}>
              {titulo('Vistorias por dia')}
              <View style={[styles.cartao, { backgroundColor: theme.surface }]}>
                <View style={styles.cartaoTopo}>
                  <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>{`Últimos ${diasGrafico} dias`}</Text>
                  <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>
                    {'média '}<Text style={[TabularNums, { color: theme.text, fontWeight: '700' }]}>{fmt1(mediaDia)}</Text>{' por dia'}
                  </Text>
                </View>
                <View style={styles.barsContainer} accessible accessibilityLabel={barData.map(b => `${b.dia}: ${b.value}`).join(', ')}>
                  <View pointerEvents="none" style={[styles.linhaMedia, { bottom: 18 + (Math.min(mediaDia / maxBar, 1) * BARRA_ALTURA), borderColor: theme.textSecondary }]} />
                  {barData.map((b, i) => (
                    <View key={i} style={styles.barCol}>
                      <Text style={[styles.barCount, TabularNums, { color: theme.textSecondary }]}>{b.value || ''}</Text>
                      <View style={[styles.barFill, { height: Math.max((b.value / maxBar) * BARRA_ALTURA, b.value ? 4 : 0), backgroundColor: theme.primary }]} />
                      <Text style={[styles.barLabel, TabularNums, { color: theme.textSecondary }]}>{b.label}</Text>
                    </View>
                  ))}
                </View>
                <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>Linha tracejada: média diária do período.</Text>
              </View>
            </View>

            <View style={styles.padded}>
              {titulo('Distribuição por risco', <Text style={[TextStyles.subhead, TabularNums, { color: theme.textSecondary }]}>{`${total} ${total === 1 ? 'vistoria' : 'vistorias'}`}</Text>)}
              <View style={styles.faixa} accessible accessibilityLabel={niveis.map(n => `${RISK_LABELS[n.code]}: ${n.value}`).join(', ')}>
                {niveis.map(n => n.value > 0 ? <View key={n.code} style={{ flex: n.value, backgroundColor: n.cor }} /> : null)}
              </View>
              <InsetGroup separatorInset={60} style={styles.colado}>
                {niveis.map(n => (
                  <View key={n.code} style={styles.nivelLinha} accessible accessibilityLabel={`${RISK_LABELS[n.code]}: ${n.value}, ${pct(n.value)}%`}>
                    <RiskBadge code={n.code} />
                    <Text style={[TextStyles.body, styles.flex, { color: theme.text }]}>{RISK_LABELS[n.code]}</Text>
                    <Text style={[TextStyles.body, TabularNums, styles.nivelN, { color: theme.text }]}>{n.value}</Text>
                    <Text style={[TextStyles.body, TabularNums, styles.nivelPct, { color: theme.textSecondary }]}>{`${pct(n.value)}%`}</Text>
                  </View>
                ))}
              </InsetGroup>
            </View>

            <View style={styles.padded}>
              {titulo('Ritmo')}
              <View style={[styles.cartao, { backgroundColor: theme.surface }]}>
                <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>Acumulado no período</Text>
                <Text style={[TextStyles.title1, TabularNums, { color: theme.text }]}>
                  {total}<Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>{total === 1 ? ' vistoria' : ' vistorias'}</Text>
                </Text>
                <Ritmo pontos={acumulado} cor={theme.primary} guia={theme.textSecondary} grade={theme.divider} />
                <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>Cinza tracejado: ritmo constante até o mesmo total.</Text>
              </View>
            </View>
          </>
        )}

        {agentes.length > 0 ? (
          <InsetGroup header="Equipe">
            <InsetRow title="Agentes ativos" value={String(agentes.length)} chevron={false} />
            <InsetRow title="Média por agente" value={fmt1(total / agentes.length)} chevron={false} />
            <InsetRow title="Recorde do período" value={`${rankingAgentes[0].nome.split(' ')[0]} · ${rankingAgentes[0].count}`} chevron={false} />
          </InsetGroup>
        ) : null}

        {rankingAgentes.length === 0 ? (
          total === 0 ? null : <EmptyState icon="users" title="Sem agentes no período" description="O ranking aparece depois que houver vistorias enviadas." />
        ) : (
          <InsetGroup header="Mais vistorias" footer="Contagem de vistorias enviadas no período, sem rascunhos." separatorInset={92}>
            {rankingAgentes.map((a, i) => (
              <View key={a.uid} style={styles.rankLinha} accessible accessibilityLabel={`${i + 1}º, ${a.nome}: ${a.count} vistorias, ${pct(a.count)}%`}>
                <Text style={[TextStyles.footnote, TabularNums, styles.rankPos, { color: theme.textSecondary }]}>{i + 1}</Text>
                <View style={[styles.rankAvatar, { backgroundColor: tcTile[AVATAR_CORES[i % AVATAR_CORES.length]] }]}>
                  <Text style={styles.rankAvatarText}>{iniciais(a.nome)}</Text>
                </View>
                <View style={styles.flex}>
                  <Text style={[TextStyles.body, { color: theme.text }]} numberOfLines={1}>{a.nome}</Text>
                  <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>{`${pct(a.count)}% das vistorias`}</Text>
                </View>
                <Text style={[TextStyles.title3, TabularNums, { color: theme.text }]}>{a.count}</Text>
              </View>
            ))}
          </InsetGroup>
        )}
      </ScrollView>
    </View>
  );
}

const BARRA_ALTURA = 110;
const AVATAR_CORES: TcTileColor[] = ['indigo', 'teal', 'pink', 'orange', 'graphite'];

function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  return ((partes[0][0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toLocaleUpperCase('pt-BR');
}

/** Linha do acumulado e a guia de ritmo constante (reta do zero ao mesmo total). */
function Ritmo({ pontos, cor, guia, grade }: { pontos: number[]; cor: string; guia: string; grade: string }) {
  const [largura, setLargura] = useState(0);
  const altura = 96;
  const max = Math.max(pontos[pontos.length - 1] ?? 0, 1);
  const x = (i: number) => (pontos.length > 1 ? (i / (pontos.length - 1)) * (largura - 8) + 4 : 4);
  const y = (v: number) => altura - 6 - (v / max) * (altura - 14);
  const linha = pontos.map((v, i) => `${x(i)},${y(v)}`).join(' ');
  const ultimo = pontos.length - 1;
  return (
    <View style={{ height: altura, marginVertical: 8 }} onLayout={e => setLargura(e.nativeEvent.layout.width)} accessible={false} importantForAccessibility="no-hide-descendants">
      {largura > 0 ? (
        <Svg width={largura} height={altura}>
          <Line x1={0} y1={altura / 2} x2={largura} y2={altura / 2} stroke={grade} strokeWidth={1} />
          <Line x1={0} y1={altura - 1} x2={largura} y2={altura - 1} stroke={grade} strokeWidth={1} />
          <Line x1={x(0)} y1={y(0)} x2={x(ultimo)} y2={y(max)} stroke={guia} strokeWidth={1.5} strokeDasharray="4 4" />
          <Polyline points={linha} fill="none" stroke={cor} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
          <Circle cx={x(ultimo)} cy={y(pontos[ultimo] ?? 0)} r={4} fill={cor} />
        </Svg>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  scrollContent: { paddingBottom: 60, gap: 24 },
  padded: { paddingHorizontal: 16 },
  intervalo: { marginTop: 8, paddingHorizontal: 4 },
  secaoTopo: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, paddingHorizontal: 4, marginBottom: 8 },
  colado: { marginHorizontal: 0, marginTop: 8 },
  kpiRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  kpiCard: { width: '48%', flexGrow: 1 },
  cartao: { borderRadius: 12, padding: 16, gap: 4 },
  cartaoTopo: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  barsContainer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: BARRA_ALTURA + 40, marginBottom: 8 },
  linhaMedia: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1, borderStyle: 'dashed' },
  barCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' },
  barCount: { fontSize: 11, marginBottom: 4 },
  barFill: { width: '70%', borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  barLabel: { fontSize: 10, marginTop: 4, height: 14 },
  faixa: { height: 12, flexDirection: 'row', borderRadius: 6, overflow: 'hidden', gap: 2 },
  nivelLinha: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8, minHeight: 52 },
  nivelN: { minWidth: 36, textAlign: 'right', fontWeight: '600' },
  nivelPct: { minWidth: 52, textAlign: 'right' },
  rankLinha: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8, minHeight: 60 },
  rankPos: { width: 16 },
  rankAvatar: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center' },
  rankAvatarText: { ...TextStyles.subhead, fontWeight: '700', color: '#FFFFFF' },
});
