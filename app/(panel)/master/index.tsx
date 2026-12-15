import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, Pressable, ScrollView,
  RefreshControl, Modal, FlatList,
} from 'react-native';
import { countAgendamentosPendentes } from '../../../utils/database';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { useConnectivity } from '../../../context/ConnectivityContext';
import { useSubscription } from '../../../context/SubscriptionContext';
import { resolveMobileOrganizationAccess } from '../../../services/MobileAccessService';
import { DashboardGuide } from '../../../components/DashboardGuide';
import { supabase } from '../../../utils/supabase';
import { logger } from '../../../utils/logger';
import { ErrorState } from '../../../components/ui/ErrorState';
import { LoadingState } from '../../../components/ui/LoadingState';
import { tempoRelativo } from '../../../utils/htmlUtils';
import { resolverApresentacaoRisco } from '../../../utils/riscoUtils';
import { VistoriaNormalizada } from '../../../types/vistoria';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { isTrainingClassEnded, listTrainingClasses } from '../../../services/TrainingService';
import {
  EmptyState, IconTile, InsetGroup, InsetRow, LargeTitle, MetricCard, RiskBadge, RISK_LABELS, StateBanner, badgeText,
} from '../../../components/ui';
import type { RiskCode } from '../../../components/ui';
import { HitSlop, SpacingAlias } from '../../../constants/Spacing';
import { FontWeight, TabularNums, TextStyles } from '../../../constants/Typography';
import { useReducedMotion } from '../../../components/ui/useReducedMotion';

export default function MasterDashboardScreen() {
  const { theme } = useTheme();
  const reduzirMovimento = useReducedMotion();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const { profile } = useAuth();
  const { isConnected } = useConnectivity();
  const { context: subscriptionContext } = useSubscription();
  const access = resolveMobileOrganizationAccess(profile, subscriptionContext);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [erro, setErro] = useState(false);
  const [stats, setStats] = useState({
    totalVistorias: 0, altoRisco: 0,
    totalUsuarios: 0, totalMunicipios: 0,
  });
  const [municipios, setMunicipios] = useState<{ nome: string; count: number }[]>([]);
  const [recentLogs, setRecentLogs] = useState<VistoriaNormalizada[]>([]);
  const [rankingGlobal, setRankingGlobal] = useState<{ nome: string; municipio: string; count: number }[]>([]);
  const [pendingAgendamentos, setPendingAgendamentos] = useState(0);
  const [riskModalVisible, setRiskModalVisible] = useState(false);
  const [riskByCidade, setRiskByCidade] = useState<{ municipio: string; alto: number; baixo: number }[]>([]);
  const [riskLoading, setRiskLoading] = useState(false);
  const [trainingSummary, setTrainingSummary] = useState({
    classes: 0,
    participants: 0,
    limit: 0,
    nextEnd: null as string | null,
  });

  const carregar = async (showRefresh = false) => {
    setErro(false);
    if (showRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const [kpisRes, municipiosRes, logsRes] = await Promise.all([
        supabase.rpc('get_dashboard_kpis_master'),
        supabase.rpc('get_top_municipios', { p_limit: 10 }),
        supabase.from('vistorias')
          .select('id, nivelRisco, pontuacaoTotal, calculoRisco, endereco, municipio, dataVistoria, agenteNome, agenteUid, respostasJson, formularioId, status')
          .order('dataVistoria', { ascending: false })
          .limit(6),
      ]);

      if (kpisRes.data) {
        const k = kpisRes.data as any;
        setStats({
          totalVistorias: k.totalVistorias || 0,
          altoRisco: k.altoRisco || 0,
          totalUsuarios: k.totalUsuarios || 0,
          totalMunicipios: k.totalMunicipios || 0,
        });
      }
      if (municipiosRes.data) {
        setMunicipios((municipiosRes.data as any[]) || []);
      }
      if (logsRes.data) {
        setRecentLogs(logsRes.data || []);
      }

      // Top agentes globais do mês
      const inicioMes = new Date();
      inicioMes.setDate(1); inicioMes.setHours(0, 0, 0, 0);
      const { data: rankData } = await supabase
        .from('vistorias')
        .select('agenteNome, municipio')
        .gte('dataVistoria', inicioMes.toISOString())
        .limit(500);
      if (rankData) {
        const contagem: Record<string, { count: number; municipio: string }> = {};
        rankData.forEach((v: any) => {
          const n = v.agenteNome || '?';
          if (!contagem[n]) contagem[n] = { count: 0, municipio: v.municipio || '' };
          contagem[n].count++;
        });
        setRankingGlobal(
          Object.entries(contagem)
            .sort((a, b) => b[1].count - a[1].count)
            .slice(0, 5)
            .map(([nome, d]) => ({ nome, municipio: d.municipio, count: d.count }))
        );
      }

      const trainings = await listTrainingClasses().catch((e) => {
        logger.warn('system', 'Resumo de treinamentos indisponível', { erro: String(e) });
        return [];
      });
      const abertas = trainings.filter(t => !isTrainingClassEnded(t));
      const proxima = [...abertas].sort((a, b) => new Date(a.fim_em).getTime() - new Date(b.fim_em).getTime())[0];
      setTrainingSummary({
        classes: abertas.length,
        participants: abertas.reduce((sum, t) => sum + (t.participant_count || 0), 0),
        limit: abertas.reduce((sum, t) => sum + t.limite_participantes, 0),
        nextEnd: proxima?.fim_em || null,
      });
    } catch (e) {
      logger.error('system', 'Erro master dashboard', { erro: String(e) });
      setErro(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const abrirRiskModal = async () => {
    setRiskModalVisible(true);
    if (riskByCidade.length > 0) return; // já carregado
    setRiskLoading(true);
    try {
      const { data } = await supabase.rpc('get_risk_by_municipio');
      if (data) {
        setRiskByCidade(data as { municipio: string; alto: number; baixo: number }[]);
      }
    } catch {
      // fallback: usar dados dos top municípios já carregados
    } finally {
      setRiskLoading(false);
    }
  };

  useFocusEffect(useCallback(() => {
    carregar();
    if (profile?.municipio) {
      setPendingAgendamentos(countAgendamentosPendentes(profile.municipio));
    }
  }, [profile?.municipio]));

  if (loading) {
    return <LoadingState message="Carregando painel principal..." />;
  }

  const perfilTexto = access.hasOrganization ? 'Master municipal' : 'Master operacional';
  const dataHoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const controladas = stats.totalVistorias - stats.altoRisco;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top, paddingBottom: bottomPad }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => carregar(true)} tintColor={theme.primary} />}
      >
        <LargeTitle
          title="Início"
          subtitle={`${dataHoje} · ${perfilTexto}`}
          trailing={(
            <View style={styles.headerActions}>
              <Pressable
                onPress={() => router.push('/(panel)/agendamentos')}
                hitSlop={HitSlop}
                accessibilityRole="button"
                accessibilityLabel={pendingAgendamentos > 0 ? `Agenda, ${badgeText(pendingAgendamentos)} pendentes` : 'Agenda'}
                style={({ pressed }) => [styles.iconBtn, pressed && { backgroundColor: theme.sunken }]}
              >
                <Feather name="calendar" size={22} color={theme.primaryText} />
                {pendingAgendamentos > 0 && (
                  <View style={[styles.badge, { backgroundColor: theme.error }]}>
                    <Text style={[styles.badgeText, TabularNums, { color: theme.onError }]} maxFontSizeMultiplier={1}>
                      {badgeText(pendingAgendamentos)}
                    </Text>
                  </View>
                )}
              </Pressable>
              <Pressable
                onPress={() => router.push('/(panel)/perfil')}
                hitSlop={HitSlop}
                accessibilityRole="button"
                accessibilityLabel="Abrir perfil"
                style={({ pressed }) => [styles.iconBtn, pressed && { backgroundColor: theme.sunken }]}
              >
                <Feather name="user" size={22} color={theme.primaryText} />
              </Pressable>
            </View>
          )}
        />

        {(access.requiresOrganizationLink || !isConnected || stats.altoRisco > 0) ? (
          <View style={styles.padded}>
            {access.requiresOrganizationLink ? (
              <StateBanner
                variant="info"
                title="Avisos dependem de uma organização"
                description="O acompanhamento global continua disponível. Para consultar comunicados municipais, vincule esta conta à organização pelo painel web."
              />
            ) : null}
            {!isConnected && (
              <StateBanner
                variant="warning"
                title="Sem conexão"
                description="O painel global está indisponível, mas os dados locais continuam acessíveis."
              />
            )}
            {/* Alerta global R3 e R4 */}
            {stats.altoRisco > 0 && (
              <StateBanner
                variant="danger"
                title={`${stats.altoRisco} ${stats.altoRisco > 1 ? 'vistorias em R3 e R4' : 'vistoria em R3 e R4'}`}
                description="Há vistorias de risco médio ou alto que exigem acompanhamento."
                actionLabel="Ver"
                onAction={() => router.push('/(panel)/inspecoes')}
              />
            )}
          </View>
        ) : null}

        {erro && !loading && stats.totalVistorias === 0 && (
          <ErrorState
            title="Erro ao carregar dados"
            message="Não foi possível buscar as estatísticas globais. Puxe para atualizar."
            onRetry={() => carregar()}
          />
        )}

        <View style={styles.padded}>
          <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.text }]}>Visão global</Text>
          <View style={styles.metricGrid}>
            <MetricCard
              value={stats.totalVistorias}
              label="Vistorias da rede"
              detail="Base consolidada"
              tone="primary"
              style={styles.metricWide}
            />
            <MetricCard value={stats.altoRisco} label="R3 e R4" tone="danger" style={styles.metricHalf} />
            <MetricCard value={stats.totalUsuarios} label="Usuários ativos" tone="success" style={styles.metricHalf} />
            <MetricCard value={stats.totalMunicipios} label="Municípios" tone="primary" style={styles.metricHalf} />
            {trainingSummary.classes > 0 ? (
              <MetricCard value={trainingSummary.classes} label="Turmas abertas" tone="warning" style={styles.metricHalf} />
            ) : null}
          </View>
        </View>

        <InsetGroup separatorInset={58}>
          {trainingSummary.classes > 0 ? (
            <InsetRow
              leading={<IconTile icon="book-open" color="green" />}
              title="Treinamentos"
              subtitle={[
                `${trainingSummary.participants} de ${trainingSummary.limit} alunos conectados`,
                trainingSummary.nextEnd
                  ? `expira em ${new Date(trainingSummary.nextEnd).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`
                  : null,
              ].filter(Boolean).join(' · ')}
              onPress={() => router.push('/(panel)/master/treinamentos')}
            />
          ) : null}
          <InsetRow
            leading={<IconTile icon="users" color="indigo" />}
            title="Equipe"
            subtitle="Desempenho geral dos agentes"
            onPress={() => router.push('/(panel)/equipe')}
          />
        </InsetGroup>

        {/* Atividade recente */}
        <InsetGroup header="Registro de operações" separatorInset={recentLogs.length ? 64 : 16}>
          {recentLogs.length === 0 ? (
            <InsetRow title="Sem registros recentes." />
          ) : (
            recentLogs.slice(0, 5).map(v => {
              const apresentacao = resolverApresentacaoRisco({ formularioId: v.formularioId, pontuacao: v.pontuacaoTotal, nivelRisco: v.nivelRisco, calculoRisco: v.calculoRisco });
              const arvore = v.formularioId === 'avaliacao_arvore_cbmmg_v1';
              const codigo = !arvore && /^r[1-4]$/i.test(v.nivelRisco || '') ? String(v.nivelRisco).toUpperCase() as RiskCode : null;
              const risco = arvore ? apresentacao.label : codigo ? RISK_LABELS[codigo] : (v.nivelRisco?.toUpperCase() || 'Risco não informado');
              return (
                <InsetRow
                  key={v.id}
                  leading={codigo ? <RiskBadge code={codigo} /> : <IconTile icon="alert-circle" color="gray" size={36} />}
                  title={v.endereco || 'Endereço não informado'}
                  subtitle={`${v.agenteNome || '?'} · ${v.municipio} · ${tempoRelativo(v.dataVistoria)} · ${risco}`}
                  onPress={() => router.push(`/(panel)/inspecoes/${v.id}` as any)}
                />
              );
            })
          )}
        </InsetGroup>

        {/* Distribuição de risco global */}
        {(stats.totalVistorias > 0) && (
          <InsetGroup header="Distribuição de risco" footer={`${stats.totalVistorias} laudos na rede`}>
            <View
              style={styles.riskBlock}
              accessible
              accessibilityLabel={`${stats.altoRisco} em R3 e R4, ${controladas} em R1 e R2`}
            >
              <View style={[styles.riskBarContainer, { backgroundColor: theme.sunken }]}>
                {stats.altoRisco > 0 && (
                  <View style={[styles.riskSegment, { width: `${(stats.altoRisco / stats.totalVistorias) * 100}%`, backgroundColor: theme.error }]} />
                )}
              </View>
              <View style={styles.riskLegend}>
                <View style={styles.riskLegendItem}>
                  <View style={[styles.riskDot, { backgroundColor: theme.error }]} />
                  <Text style={[styles.riskLegendText, TabularNums, { color: theme.textSecondary }]}>R3 e R4 ({stats.altoRisco})</Text>
                </View>
                <View style={styles.riskLegendItem}>
                  <View style={[styles.riskDot, { backgroundColor: theme.borderStrong }]} />
                  <Text style={[styles.riskLegendText, TabularNums, { color: theme.textSecondary }]}>R1 e R2 ({controladas})</Text>
                </View>
              </View>
            </View>
            <InsetRow title="Ver por município" tone="action" onPress={abrirRiskModal} />
          </InsetGroup>
        )}

        {/* Sheet de distribuição por município */}
        <Modal
          visible={riskModalVisible}
          animationType={reduzirMovimento ? 'fade' : 'slide'}
          transparent
          onRequestClose={() => setRiskModalVisible(false)}
        >
          <View style={[styles.riskModalOverlay, { backgroundColor: theme.overlay }]}>
            <View style={[styles.riskModalContainer, { backgroundColor: theme.background, paddingBottom: Math.max(insets.bottom, 16) }]}>
              <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
              <View style={styles.riskModalHeader}>
                <Text accessibilityRole="header" style={[styles.riskModalTitle, { color: theme.text }]}>Risco por município</Text>
                <Pressable
                  onPress={() => setRiskModalVisible(false)}
                  hitSlop={HitSlop}
                  accessibilityRole="button"
                  accessibilityLabel="Fechar"
                  style={({ pressed }) => [styles.iconBtn, pressed && { backgroundColor: theme.sunken }]}
                >
                  <Feather name="x" size={22} color={theme.textSecondary} />
                </Pressable>
              </View>
              {riskLoading ? (
                <LoadingState mode="inline" message="Carregando distribuição..." />
              ) : riskByCidade.length === 0 ? (
                <EmptyState icon="bar-chart-2" title="Sem dados de risco" description="Nenhuma distribuição por município disponível." />
              ) : (
                <FlatList
                  data={riskByCidade}
                  keyExtractor={(item) => item.municipio}
                  contentContainerStyle={styles.riskList}
                  ListHeaderComponent={(
                    <View style={styles.riskModalLegend}>
                      <View style={styles.riskLegendItem}>
                        <View style={[styles.riskDot, { backgroundColor: theme.error }]} />
                        <Text style={[styles.riskLegendText, { color: theme.textSecondary }]}>R3 e R4</Text>
                      </View>
                      <View style={styles.riskLegendItem}>
                        <View style={[styles.riskDot, { backgroundColor: theme.borderStrong }]} />
                        <Text style={[styles.riskLegendText, { color: theme.textSecondary }]}>R1 e R2</Text>
                      </View>
                    </View>
                  )}
                  renderItem={({ item, index }) => {
                    const total = item.alto + item.baixo;
                    const altoPercent = total > 0 ? (item.alto / total) * 100 : 0;
                    return (
                      <View
                        style={[styles.riskCidadeRow, { backgroundColor: theme.surface }]}
                        accessible
                        accessibilityLabel={`${index + 1}º, ${item.municipio || 'Não informado'}: ${item.baixo} em R1 e R2, ${item.alto} em R3 e R4, ${total} no total`}
                      >
                        <Text style={[styles.riskCidadeNome, { color: theme.text }]} numberOfLines={1}>
                          {index + 1}. {item.municipio || 'Não informado'}
                        </Text>
                        <View style={[styles.riskBarContainer, { backgroundColor: theme.sunken }]}>
                          {item.alto > 0 && (
                            <View style={[styles.riskSegment, { width: `${altoPercent}%`, backgroundColor: theme.error }]} />
                          )}
                        </View>
                        <Text style={[styles.riskCidadeInfo, TabularNums, { color: theme.textSecondary }]}>
                          {item.baixo} R1 e R2 · {item.alto} R3 e R4 · {total} no total
                        </Text>
                      </View>
                    );
                  }}
                />
              )}
            </View>
          </View>
        </Modal>

        {/* Municípios com mais vistorias */}
        {municipios.length > 0 ? (
          <InsetGroup header="Municípios com mais vistorias" separatorInset={58}>
            {municipios.slice(0, 4).map((m, i) => (
              <InsetRow
                key={m.nome}
                leading={<IconTile icon="map-pin" color={i < 3 ? 'blue' : 'gray'} />}
                title={m.nome}
                subtitle={`${i + 1}º lugar`}
                value={String(m.count)}
              />
            ))}
          </InsetGroup>
        ) : null}

        {/* Ranking global de agentes */}
        {rankingGlobal.length > 0 && (
          <InsetGroup header="Agentes do mês" separatorInset={58}>
            {rankingGlobal.slice(0, 4).map(({ nome, municipio, count }, i) => (
              <InsetRow
                key={nome}
                leading={<IconTile icon="user" color={i < 3 ? 'indigo' : 'gray'} />}
                title={nome}
                subtitle={municipio ? `${i + 1}º · ${municipio}` : `${i + 1}º`}
                value={String(count)}
              />
            ))}
          </InsetGroup>
        )}

        <View style={styles.padded}>
          <DashboardGuide role="master_admin" inline />
        </View>

        {/* Link para guia de protocolo */}
        <InsetGroup separatorInset={58}>
          <InsetRow
            leading={<IconTile icon="hash" color="gray" />}
            title="Guia de protocolo"
            subtitle="Entenda os números dos laudos e vistorias"
            onPress={() => router.push('/(panel)/admin/protocolo-doc')}
          />
        </InsetGroup>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { gap: 24 },
  padded: { paddingHorizontal: 16, gap: 12 },
  headerActions: { flexDirection: 'row', gap: 4, marginRight: 12 },
  iconBtn: {
    width: 44, height: 44, borderRadius: 22,
    justifyContent: 'center', alignItems: 'center',
  },
  badge: {
    position: 'absolute', top: 2, right: 0,
    minWidth: 18, height: 18, borderRadius: 9,
    justifyContent: 'center', alignItems: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { ...TextStyles.caption2, fontWeight: FontWeight.semibold },
  sectionTitle: { ...TextStyles.title3 },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  metricWide: { width: '100%', minHeight: 102 },
  metricHalf: { width: '48%', flexGrow: 1, minHeight: 96 },
  riskBlock: { paddingHorizontal: 16, paddingVertical: 14, gap: 10 },
  riskBarContainer: {
    height: 8, flexDirection: 'row', borderRadius: 4, overflow: 'hidden',
  },
  riskSegment: { height: '100%' },
  riskLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  riskLegendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  riskDot: { width: 8, height: 8, borderRadius: 4 },
  riskLegendText: { ...TextStyles.footnote },
  riskModalOverlay: { flex: 1, justifyContent: 'flex-end' },
  riskModalContainer: {
    borderTopLeftRadius: SpacingAlias.radiusLg, borderTopRightRadius: SpacingAlias.radiusLg,
    maxHeight: '80%',
  },
  sheetHandle: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginTop: 8 },
  riskModalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingLeft: 20, paddingRight: 8, paddingVertical: 4,
  },
  riskModalTitle: { ...TextStyles.title3 },
  riskModalLegend: { flexDirection: 'row', gap: 16, paddingBottom: 4 },
  riskList: { paddingHorizontal: 16, paddingBottom: 16, gap: 8 },
  riskCidadeRow: { borderRadius: SpacingAlias.radiusLg, padding: 14, gap: 8 },
  riskCidadeNome: { ...TextStyles.headline },
  riskCidadeInfo: { ...TextStyles.footnote },
});
