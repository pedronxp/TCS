import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  RefreshControl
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
import { buscarLayoutDashboard, DEFAULT_LAYOUTS, LayoutItem } from '../../../utils/dashboardLayout';
import { supabase } from '../../../utils/supabase';
import { logger } from '../../../utils/logger';
import { ErrorState } from '../../../components/ui/ErrorState';
import { normalizarNivelRisco, resolverApresentacaoRisco } from '../../../utils/riscoUtils';
import { tempoRelativo } from '../../../utils/htmlUtils';
import { AtividadeItem } from '../../../types/vistoria';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { TabularNums, TextStyles } from '../../../constants/Typography';
import { CustomerOnboardingChecklist } from '../../../components/CustomerOnboardingChecklist';
import {
  EmptyState, IconTile, InsetGroup, InsetRow, LargeTitle, LoadingState, MetricCard,
  RISK_LABELS, RiskBadge, RiskCode, SectionHeader, StateBanner,
} from '../../../components/ui';

const NIVEIS: RiskCode[] = ['R4', 'R3', 'R2', 'R1'];

interface KPI {
  label: string;
  value: number;
  icon: string;
  color: string;
}


export default function AdminDashboardScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const { profile } = useAuth();
  const { isConnected } = useConnectivity();
  const { context: subscriptionContext } = useSubscription();
  const access = resolveMobileOrganizationAccess(profile, subscriptionContext);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [erro, setErro] = useState(false);
  const [kpis, setKpis] = useState<KPI[]>([]);
  const [atividade, setAtividade] = useState<AtividadeItem[]>([]);
  const [pendingAgendamentos, setPendingAgendamentos] = useState(0);
  const [ranking, setRanking] = useState<{ nome: string; count: number }[]>([]);
  // Severidade por nível oficial: uma contagem exata por nível (mesma consulta de leitura do painel do supervisor).
  const [distribuicao, setDistribuicao] = useState<Record<RiskCode, number> | null>(null);
  useEffect(() => {
    if (!profile?.municipio) return;
    let ativo = true;
    Promise.all(NIVEIS.map(nivel => supabase.from('vistorias')
      .select('id', { count: 'exact', head: true })
      .eq('municipio', profile.municipio)
      .eq('nivelRisco', nivel.toLowerCase())))
      .then(res => {
        if (!ativo) return;
        if (res.some(r => r.error || r.count === null)) { setDistribuicao(null); return; }
        setDistribuicao(Object.fromEntries(NIVEIS.map((nivel, i) => [nivel, res[i].count ?? 0])) as Record<RiskCode, number>);
      })
      .catch(() => { if (ativo) setDistribuicao(null); });
    return () => { ativo = false; };
  }, [profile?.municipio]);
  const [layout, setLayout] = useState<LayoutItem[]>(DEFAULT_LAYOUTS.admin);

  const carregar = async (showRefresh = false) => {
    if (!profile) return;
    setErro(false);
    if (showRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const [kpisRes, vistoriasRes] = await Promise.all([
        supabase.rpc('get_dashboard_kpis_admin', { p_municipio: profile.municipio }),
        supabase.from('vistorias')
          .select('id, nivelRisco, pontuacaoTotal, calculoRisco, formularioId, endereco, dataVistoria, agenteNome')
          .eq('municipio', profile.municipio)
          .order('dataVistoria', { ascending: false })
          .limit(10),
      ]);

      if (kpisRes.data) {
        const k = kpisRes.data as any;
        setKpis([
          { label: 'Total', value: k.total || 0, icon: 'clipboard', color: theme.primary },
          { label: 'Hoje', value: k.hoje || 0, icon: 'calendar', color: theme.success },
          { label: 'R3 e R4', value: k.altoRisco || 0, icon: 'alert-triangle', color: theme.error },
          { label: 'Risco baixo', value: k.medio || 0, icon: 'alert-circle', color: theme.warning },
          { label: 'Agentes', value: k.agentes || 0, icon: 'users', color: theme.primary },
        ]);
      }
      if (vistoriasRes.error) {
        logger.error('system', 'Erro ao carregar atividades recentes', { erro: vistoriasRes.error.message });
        setErro(true);
      } else {
        setAtividade(vistoriasRes.data || []);
      }

      // Ranking de agentes do mês
      const inicioMes = new Date();
      inicioMes.setDate(1); inicioMes.setHours(0, 0, 0, 0);
      const { data: rankData } = await supabase
        .from('vistorias')
        .select('agenteNome')
        .eq('municipio', profile.municipio)
        .gte('dataVistoria', inicioMes.toISOString());
      if (rankData) {
        const contagem: Record<string, number> = {};
        rankData.forEach((v: any) => { const n = v.agenteNome || '?'; contagem[n] = (contagem[n] || 0) + 1; });
        setRanking(Object.entries(contagem).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([nome, count]) => ({ nome, count })));
      }
    } catch (e) {
      logger.error('system', 'Erro admin dashboard', { erro: String(e) });
      setErro(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
    buscarLayoutDashboard('admin').then(setLayout).catch(() => null);
  };

  useFocusEffect(useCallback(() => {
    carregar();
    if (profile?.municipio) {
      setPendingAgendamentos(countAgendamentosPendentes(profile.municipio));
    }
  }, [profile]));

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <LoadingState />
      </View>
    );
  }


  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {/* Header */}
      <LargeTitle
        title="Início"
        subtitle={`${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })} · ${profile?.municipio ?? '—'} · Admin · ${isConnected ? 'Conectado' : 'Offline'}`}
        style={{ paddingTop: insets.top }}
        trailing={(
          <>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => router.push('/(panel)/agendamentos')}
              accessibilityRole="button"
              accessibilityLabel={pendingAgendamentos > 0 ? `Agendamentos, ${pendingAgendamentos} pendentes` : 'Agendamentos'}
            >
              <Feather name="calendar" size={22} color={theme.primary} />
              {pendingAgendamentos > 0 && (
                <View style={[styles.badge, { backgroundColor: theme.error }]}>
                  <Text style={[styles.badgeText, { color: theme.onError }]}>{pendingAgendamentos > 9 ? '9+' : pendingAgendamentos}</Text>
                </View>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => router.push('/(panel)/perfil')}
              accessibilityRole="button"
              accessibilityLabel="Perfil"
            >
              <Feather name="user" size={22} color={theme.primary} />
            </TouchableOpacity>
          </>
        )}
      />

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => carregar(true)} tintColor={theme.primary} />}
      >
        <DashboardGuide role="admin" inline />
        <CustomerOnboardingChecklist />
        {access.requiresOrganizationLink ? (
          <StateBanner
            variant="warning"
            title="Organização ainda não vinculada"
            description="Confirme a vinculação da sua conta pelo painel web para liberar avisos e recursos compartilhados."
          />
        ) : null}
        {!isConnected ? (
          <StateBanner
            title="Modo offline ativo"
            description="Os indicadores municipais serão atualizados quando a conexão retornar."
            variant="warning"
          />
        ) : null}

        {/* Alerta R3 e R4 */}
        {(kpis[2]?.value || 0) > 0 ? (
          <StateBanner
            title={`${kpis[2].value} ${kpis[2].value > 1 ? 'vistorias' : 'vistoria'} R3 e R4`}
            description="Vistorias R3 e R4 requerem atenção imediata."
            variant="danger"
            actionLabel="Ver vistorias"
            onAction={() => router.push('/(panel)/inspecoes')}
          />
        ) : null}

        {layout.filter(w => w.visivel).map(item => {
          switch (item.widget) {
            case 'kpis_gerais':
              return (
                <View key={item.widget} style={styles.section}>
                  <SectionHeader title="Métricas do município" subtitle="Visão consolidada da operação local" />
                  {erro && kpis.length === 0 ? (
                    <ErrorState
                      title="Erro ao carregar métricas"
                      message="Não foi possível buscar os dados do município. Puxe para atualizar."
                      onRetry={() => carregar()}
                    />
                  ) : (
                    <View style={styles.metricGrid}>
                      <MetricCard value={kpis[1]?.value || 0} label="Hoje" unit="vistorias" icon="file-text" tone="primary" style={styles.metricHalf} onPress={() => router.push('/(panel)/inspecoes')} />
                      {/* Soma R3 + R4: tom roxo, nunca a cor de um nível só. */}
                      <MetricCard value={kpis[2]?.value || 0} label="R3 e R4" unit="vistorias" icon="alert-triangle" tone="indigo" style={styles.metricHalf} onPress={() => router.push('/(panel)/inspecoes')} />
                      <MetricCard value={kpis[0]?.value || 0} label="Total" unit="laudos" detail="Base municipal" icon="file-text" tone="teal" style={styles.metricHalf} onPress={() => router.push('/(panel)/admin/relatorios')} />
                      <MetricCard value={kpis[4]?.value || 0} label="Agentes" unit="ativos" detail="Em campo este mês" icon="users" tone="success" style={styles.metricHalf} />
                    </View>
                  )}

                  {distribuicao && NIVEIS.some(n => distribuicao[n] > 0) && (
                    <InsetGroup header="Severidade municipal" footer="Contagem por nível oficial de risco" separatorInset={64} style={styles.group}>
                      {NIVEIS.map(nivel => {
                        const total = NIVEIS.reduce((soma, n) => soma + distribuicao[n], 0);
                        const pct = total > 0 ? Math.round((distribuicao[nivel] / total) * 100) : 0;
                        return (
                          <InsetRow
                            key={nivel}
                            leading={<RiskBadge code={nivel} />}
                            title={RISK_LABELS[nivel]}
                            value={`${distribuicao[nivel]} · ${pct}%`}
                          />
                        );
                      })}
                    </InsetGroup>
                  )}

                  {!distribuicao && kpis.length > 0 && kpis[0].value > 0 && (
                    <InsetGroup header="Severidade municipal" style={styles.group}>
                      <View style={styles.riskCard}>
                        <Text style={[styles.riskCardSubtitle, { color: theme.textSecondary }]}>{kpis[0].value} laudos</Text>
                        <View style={[styles.riskBarContainer, { backgroundColor: theme.sunken }]}>
                          {kpis[2].value > 0 && (
                            <View style={[styles.riskSegment, { width: `${(kpis[2].value / kpis[0].value) * 100}%`, backgroundColor: theme.riscoR4 }]} />
                          )}
                          {kpis[3].value > 0 && (
                            <View style={[styles.riskSegment, { width: `${(kpis[3].value / kpis[0].value) * 100}%`, backgroundColor: theme.riscoR2 }, !theme.isDark && { borderWidth: 1, borderColor: theme.riscoR2Outline }]} />
                          )}
                          {kpis[0].value - kpis[2].value - kpis[3].value > 0 && (
                            <View style={[styles.riskSegment, { width: `${((kpis[0].value - kpis[2].value - kpis[3].value) / kpis[0].value) * 100}%`, backgroundColor: theme.border }]} />
                          )}
                        </View>
                        <View style={styles.riskLegend}>
                          <View style={styles.riskLegendItem}>
                            <View style={[styles.riskDot, { backgroundColor: theme.riscoR4 }]} />
                            <Text style={[styles.riskLegendText, { color: theme.textSecondary }]}>R3 e R4 ({kpis[2].value})</Text>
                          </View>
                          <View style={styles.riskLegendItem}>
                            <View style={[styles.riskDot, { backgroundColor: theme.riscoR2 }, !theme.isDark && { borderWidth: 1, borderColor: theme.riscoR2Outline }]} />
                            <Text style={[styles.riskLegendText, { color: theme.textSecondary }]}>Risco baixo ({kpis[3].value})</Text>
                          </View>
                          <View style={styles.riskLegendItem}>
                            <View style={[styles.riskDot, { backgroundColor: theme.border }]} />
                            <Text style={[styles.riskLegendText, { color: theme.textSecondary }]}>Sem risco e outros</Text>
                          </View>
                        </View>
                      </View>
                    </InsetGroup>
                  )}
                </View>
              );

            case 'ranking_equipe':
              return ranking.length > 0 ? (
                <InsetGroup key={item.widget} header="Desempenho da equipe" style={styles.group}>
                  {ranking.map(({ nome, count }) => {
                    const META = 10;
                    const progresso = Math.min(count / META, 1);
                    const cor = count >= META ? theme.success : count >= META / 2 ? theme.primary : theme.warning;
                    const corTexto = count >= META ? theme.successText : count >= META / 2 ? theme.primaryText : theme.warningText;
                    return (
                      <View key={nome} style={styles.rankCard}>
                        <View style={[styles.rankAvatar, { backgroundColor: theme.sunken }]}>
                          <Text style={[styles.rankAvatarText, { color: theme.primaryText }]}>{nome[0]?.toUpperCase() || '?'}</Text>
                        </View>
                        <View style={{ flex: 1, marginLeft: 12 }}>
                          <View style={styles.rankRow}>
                            <Text style={[styles.rankName, { color: theme.text }]} numberOfLines={1}>{nome}</Text>
                            <Text style={[styles.rankCount, TabularNums, { color: corTexto }]}>{count}/{META}</Text>
                          </View>
                          <View style={[styles.progressBg, { backgroundColor: theme.sunken }]}>
                            <View style={[styles.progressFill, { width: `${progresso * 100}%`, backgroundColor: cor }]} />
                          </View>
                        </View>
                      </View>
                    );
                  })}
                  <InsetRow title="Ver equipe completa" tone="action" onPress={() => router.push('/(panel)/equipe')} />
                </InsetGroup>
              ) : null;

            case 'atividade_recente':
              return (
                <View key={item.widget}>
                  {atividade.length === 0 ? <SectionHeader title="Atividade recente" /> : null}
                  {erro && atividade.length === 0 ? (
                    <ErrorState
                      title="Erro ao carregar atividades"
                      message="Não foi possível listar as atividades recentes. Puxe para atualizar."
                      onRetry={() => carregar()}
                    />
                  ) : atividade.length === 0 ? (
                    <EmptyState icon="clipboard" title="Nenhuma atividade registrada." />
                  ) : (
                    <InsetGroup header="Atividade recente" separatorInset={64} style={styles.group}>
                      {atividade.map(v => {
                        const apresentacao = resolverApresentacaoRisco({ formularioId: v.formularioId, pontuacao: v.pontuacaoTotal, nivelRisco: v.nivelRisco, calculoRisco: v.calculoRisco });
                        const semNivel = !v.nivelRisco && v.formularioId !== 'avaliacao_arvore_cbmmg_v1';
                        const code = normalizarNivelRisco(v.nivelRisco || apresentacao.nivelCompatibilidade).toUpperCase() as RiskCode;
                        return (
                          <InsetRow
                            key={v.id}
                            leading={semNivel ? <IconTile icon="clipboard" color="gray" size={36} /> : <RiskBadge code={code} />}
                            title={v.endereco || 'Sem endereço'}
                            subtitle={`${semNivel ? '—' : apresentacao.label} · ${v.agenteNome || '—'} · ${tempoRelativo(v.dataVistoria)}`}
                            onPress={() => router.push(`/(panel)/inspecoes/${v.id}`)}
                          />
                        );
                      })}
                    </InsetGroup>
                  )}
                </View>
              );

            default:
              return null;
          }
        })}

        {/* Link para guia de protocolo */}
        <InsetGroup separatorInset={58} style={styles.group}>
          <InsetRow
            leading={<IconTile icon="hash" />}
            title="Guia de Protocolo"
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
  iconBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  badge: {
    position: 'absolute', top: 2, right: 2,
    minWidth: 18, height: 18, borderRadius: 9,
    justifyContent: 'center', alignItems: 'center',
    paddingHorizontal: 3,
  },
  badgeText: { fontSize: 10, fontWeight: '800' },
  scrollContent: { padding: 16, paddingBottom: 100, gap: 16 },
  section: { gap: 4 },
  group: { marginHorizontal: 0 },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 12 },
  metricWide: { width: '100%', minHeight: 102 },
  metricHalf: { width: '48%', flexGrow: 1, minHeight: 96 },
  riskCard: { padding: 16 },
  riskCardSubtitle: { ...TextStyles.footnote, marginBottom: 10 },
  riskBarContainer: { height: 10, flexDirection: 'row', borderRadius: 5, overflow: 'hidden', marginBottom: 12, gap: 2 },
  riskSegment: { height: '100%' },
  riskLegend: { flexDirection: 'row', gap: 12, flexWrap: 'wrap' },
  riskLegendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  riskDot: { width: 10, height: 10, borderRadius: 5 },
  riskLegendText: { ...TextStyles.footnote },
  rankCard: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10 },
  rankAvatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  rankAvatarText: { ...TextStyles.headline },
  rankRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, marginBottom: 6 },
  rankName: { ...TextStyles.body, flex: 1 },
  rankCount: { ...TextStyles.subhead, fontWeight: '600' },
  progressBg: { height: 4, borderRadius: 2, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 2 },
});
