import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, View, Text, StyleSheet, Pressable, ScrollView,
  RefreshControl
} from 'react-native';
import { countAgendamentosPendentes } from '../../../utils/database';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '../../../context/ThemeContext';
import { AppUpdateBanner } from '../../../components/update/AppUpdateBanner';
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
  Badge, EmptyState, IconTile, InsetGroup, InsetRow, LargeTitle, LoadingState, MetricCard,
  RISK_LABELS, RiskBadge, RiskCode, StateBanner,
} from '../../../components/ui';
import { HitSlop } from '../../../constants/Spacing';
import { tcTile, type TcTileColor } from '../../../constants/tokens';
import type { TCSTheme } from '../../../constants/Colors';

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
  const [pedidosPendentes, setPedidosPendentes] = useState(0);
  // Página de 100 cheia: pode haver mais pedidos além dos lidos.
  const [pedidosMais, setPedidosMais] = useState(false);
  const [atualizadoEm, setAtualizadoEm] = useState<string | null>(null);

  const carregar = async (showRefresh = false) => {
    if (!profile) return;
    setErro(false);
    if (showRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const [kpisRes, vistoriasRes] = await Promise.all([
        supabase.rpc('get_dashboard_kpis_admin', { p_municipio: profile.municipio }),
        supabase.from('vistorias')
          .select('id, nivelRisco, pontuacaoTotal, calculoRisco, formularioId, endereco, enderecoBairro, dataVistoria, agenteNome')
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
          { label: 'Risco médio', value: k.medio || 0, icon: 'alert-circle', color: theme.warning },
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
      // Pedidos de acesso: mesma leitura da tela Acessos da equipe. Falha só esconde a linha.
      const { data: pessoas, error: pessoasErro } = await supabase.rpc('list_operational_users', {
        p_role: null, p_municipio: null, p_include_unapproved: true, p_offset: 0, p_limit: LIMITE_PESSOAS,
      });
      setPedidosPendentes(!pessoasErro && Array.isArray(pessoas) ? pessoas.filter((u: any) => !u.isApproved).length : 0);
      setPedidosMais(!pessoasErro && Array.isArray(pessoas) && pessoas.length === LIMITE_PESSOAS);
      setAtualizadoEm(new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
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

  const totalNiveis = distribuicao ? NIVEIS.reduce((soma, n) => soma + distribuicao[n], 0) : 0;
  const r4 = distribuicao?.R4 ?? null;
  const mes = new Date().toLocaleDateString('pt-BR', { month: 'long' });
  const dataHoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const subtitulo = [dataHoje.charAt(0).toUpperCase() + dataHoje.slice(1), profile?.municipio].filter(Boolean).join(' · ');
  const quando = (iso?: string | null) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    const ontem = new Date(hoje.getTime() - 86400000);
    if (d >= hoje) return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    if (d >= ontem) return 'ontem';
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  };
  const abrirMenu = () => {
    Alert.alert('Início', undefined, [
      { text: pendingAgendamentos > 0 ? `Agenda · ${pendingAgendamentos} ${pendingAgendamentos === 1 ? 'pendente' : 'pendentes'}` : 'Agenda', onPress: () => router.push('/(panel)/agendamentos') },
      { text: 'Meu perfil', onPress: () => router.push('/(panel)/perfil') },
      { text: 'Cancelar', style: 'cancel' },
    ]);
  };
  // Itens só do painel web para o admin (o app redireciona quem não é proprietário).
  const abrirWeb = (rota: string) => {
    if (profile?.role === 'owner') router.push(rota as never);
    else Alert.alert('Disponível no painel web', 'No celular, este recurso abre só para o proprietário da conta. Use o painel web.');
  };
  const webBadge = <Badge label="Web" variant="neutral" size="sm" />;
  const atencao = [
    r4 && r4 > 0 ? (
      <InsetRow
        key="r4"
        leading={<RiskBadge code="R4" />}
        title={`${r4} ${r4 === 1 ? 'vistoria' : 'vistorias'} de risco muito alto`}
        subtitle="R4 · Risco muito alto · requerem atenção imediata"
        onPress={() => router.push('/(panel)/inspecoes')}
      />
    ) : null,
    pedidosPendentes > 0 ? (
      <InsetRow
        key="pedidos"
        leading={<IconTile icon="user-plus" color="orange" />}
        title={`${pedidosPendentes}${pedidosMais ? '+' : ''} ${pedidosPendentes === 1 && !pedidosMais ? 'pedido de acesso' : 'pedidos de acesso'}`}
        subtitle="Aguardando sua aprovação"
        onPress={() => router.push('/(panel)/admin/usuarios')}
      />
    ) : null,
  ].filter(Boolean);

  const tituloSecao = (titulo: string, detalhe?: React.ReactNode) => (
    <View style={styles.secaoTopo}>
      <Text accessibilityRole="header" style={[TextStyles.title3, { color: theme.text }]}>{titulo}</Text>
      {detalhe}
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top, paddingBottom: bottomPad }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => carregar(true)} tintColor={theme.primary} />}
      >
        <LargeTitle
          title="Início"
          subtitle={subtitulo}
          trailing={(
            <Pressable
              style={styles.iconBtn}
              onPress={abrirMenu}
              hitSlop={HitSlop}
              accessibilityRole="button"
              accessibilityLabel={pendingAgendamentos > 0 ? `Mais opções. Agenda com ${pendingAgendamentos} pendentes` : 'Mais opções'}
            >
              <View style={[styles.circulo, { borderColor: theme.primaryText }]}><Feather name="more-horizontal" size={16} color={theme.primaryText} /></View>
              {pendingAgendamentos > 0 ? <View style={[styles.ponto, { backgroundColor: theme.error }]} /> : null}
            </Pressable>
          )}
        />

        <View style={styles.corpo}>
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

          <AppUpdateBanner />

          {layout.filter(w => w.visivel).map(item => {
            switch (item.widget) {
              case 'kpis_gerais':
                return (
                  <React.Fragment key={item.widget}>
                    {erro && kpis.length === 0 ? (
                      <ErrorState
                        title="Erro ao carregar métricas"
                        message="Não foi possível buscar os dados do município. Puxe para atualizar."
                        onRetry={() => carregar()}
                      />
                    ) : (
                      <View style={styles.metricGrid}>
                        <MetricCard value={kpis[1]?.value || 0} label="Hoje" unit="vistorias" icon="file-text" tone="primary" style={styles.metricHalf} onPress={() => router.push('/(panel)/inspecoes')} />
                        {r4 !== null ? (
                          <MetricCard value={r4} label="Risco muito alto" unit="R4" icon="alert-triangle" tone="r4" style={styles.metricHalf} onPress={() => router.push('/(panel)/inspecoes')} />
                        ) : (
                          // Sem a contagem por nível, só existe a soma R3 + R4: tom roxo, nunca a cor de um nível só.
                          <MetricCard value={kpis[2]?.value || 0} label="R3 e R4" unit="vistorias" icon="alert-triangle" tone="purple" style={styles.metricHalf} onPress={() => router.push('/(panel)/inspecoes')} />
                        )}
                        <MetricCard value={kpis[0]?.value || 0} label="Total" unit="laudos" detail="Base municipal" icon="file-text" tone="primary" style={styles.metricHalf} onPress={() => router.push('/(panel)/admin/relatorios')} />
                        <MetricCard value={kpis[4]?.value || 0} label="Agentes" unit="ativos" detail="Em campo este mês" icon="users" tone="teal" style={styles.metricHalf} />
                      </View>
                    )}

                    {atencao.length > 0 ? (
                      <View>
                        {tituloSecao('Precisa de atenção')}
                        <InsetGroup separatorInset={60} style={styles.colado}>{atencao}</InsetGroup>
                      </View>
                    ) : null}

                    {distribuicao && totalNiveis > 0 ? (
                      <View>
                        {tituloSecao('Severidade', <Text style={[TextStyles.subhead, TabularNums, { color: theme.textSecondary }]}>{`${totalNiveis.toLocaleString('pt-BR')} laudos`}</Text>)}
                        <InsetGroup separatorInset={60} style={styles.colado}>
                          <View style={styles.severidade} accessible accessibilityLabel={NIVEIS.map(n => `${RISK_LABELS[n]}: ${distribuicao[n]}`).join(', ')}>
                            <View style={styles.faixa}>
                              {NIVEIS.map(nivel => distribuicao[nivel] > 0 ? (
                                <View key={nivel} style={[styles.faixaParte, { flex: distribuicao[nivel], backgroundColor: COR_NIVEL(theme)[nivel] }]} />
                              ) : null)}
                            </View>
                            <View style={styles.faixaLegenda}>
                              <Text style={[TextStyles.caption, { color: theme.textSecondary }]}>Mais grave</Text>
                              <Text style={[TextStyles.caption, { color: theme.textSecondary }]}>Menos grave</Text>
                            </View>
                          </View>
                          {NIVEIS.map(nivel => {
                            const pct = Math.round((distribuicao[nivel] / totalNiveis) * 100);
                            return (
                              <InsetRow
                                key={nivel}
                                leading={<RiskBadge code={nivel} />}
                                title={RISK_LABELS[nivel]}
                                value={`${distribuicao[nivel].toLocaleString('pt-BR')} · ${pct}%`}
                                chevron={false}
                              />
                            );
                          })}
                        </InsetGroup>
                      </View>
                    ) : null}
                  </React.Fragment>
                );

              case 'ranking_equipe':
                return ranking.length > 0 ? (
                  <View key={item.widget}>
                    {tituloSecao(`Equipe em ${mes}`, <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>{`meta ${META_MENSAL}`}</Text>)}
                    <InsetGroup separatorInset={68} style={styles.colado}>
                      {ranking.map(({ nome, count }, index) => {
                        const progresso = Math.min(count / META_MENSAL, 1);
                        const cor = count >= META_MENSAL ? theme.success : count >= META_MENSAL / 2 ? theme.primary : tcTile.orange;
                        return (
                          <View key={nome} style={styles.rankCard} accessible accessibilityLabel={`${nome}: ${count} de ${META_MENSAL} vistorias no mês`}>
                            <View style={[styles.avatar, { backgroundColor: tcTile[AVATAR_CORES[index % AVATAR_CORES.length]] }]}>
                              <Text style={styles.avatarTexto}>{iniciais(nome)}</Text>
                            </View>
                            <View style={styles.flex}>
                              <View style={styles.rankRow}>
                                <Text style={[TextStyles.body, styles.flex, { color: theme.text }]} numberOfLines={1}>{nome}</Text>
                                <Text style={[TextStyles.subhead, TabularNums, { color: theme.textSecondary }]}>{`${count} de ${META_MENSAL}`}</Text>
                              </View>
                              <View style={[styles.progressBg, { backgroundColor: theme.sunken }]}>
                                <View style={[styles.progressFill, { width: `${progresso * 100}%`, backgroundColor: cor }]} />
                              </View>
                            </View>
                          </View>
                        );
                      })}
                    </InsetGroup>
                  </View>
                ) : null;

              case 'atividade_recente':
                return (
                  <View key={item.widget}>
                    {tituloSecao('Atividade recente', atividade.length > 0 ? (
                      <Pressable onPress={() => router.push('/(panel)/inspecoes')} hitSlop={HitSlop} accessibilityRole="link">
                        <Text style={[TextStyles.body, { color: theme.primaryText }]}>Ver tudo</Text>
                      </Pressable>
                    ) : undefined)}
                    {erro && atividade.length === 0 ? (
                      <ErrorState
                        title="Erro ao carregar atividades"
                        message="Não foi possível listar as atividades recentes. Puxe para atualizar."
                        onRetry={() => carregar()}
                      />
                    ) : atividade.length === 0 ? (
                      <EmptyState icon="clipboard" title="Nenhuma atividade registrada." />
                    ) : (
                      <InsetGroup separatorInset={64} style={styles.colado}>
                        {atividade.slice(0, 4).map(v => {
                          const apresentacao = resolverApresentacaoRisco({ formularioId: v.formularioId, pontuacao: v.pontuacaoTotal, nivelRisco: v.nivelRisco, calculoRisco: v.calculoRisco });
                          const semNivel = !v.nivelRisco && v.formularioId !== 'avaliacao_arvore_cbmmg_v1';
                          const code = normalizarNivelRisco(v.nivelRisco || apresentacao.nivelCompatibilidade).toUpperCase() as RiskCode;
                          return (
                            <InsetRow
                              key={v.id}
                              leading={semNivel ? <IconTile icon="clipboard" color="gray" size={36} /> : <RiskBadge code={code} />}
                              title={v.endereco || 'Sem endereço'}
                              subtitle={[semNivel ? null : apresentacao.label, v.enderecoBairro, v.agenteNome].filter(Boolean).join(' · ') || undefined}
                              value={quando(v.dataVistoria)}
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

          <View>
            <Text accessibilityRole="header" style={[TextStyles.title3, styles.adminTitulo, { color: theme.text }]}>Administração</Text>
            <InsetGroup header="Equipe" separatorInset={58} style={styles.colado}>
              <InsetRow leading={<IconTile icon="users" color="indigo" />} title="Acessos da equipe" onPress={() => router.push('/(panel)/admin/usuarios')} />
              <InsetRow leading={<IconTile icon="grid" color="blue" />} title="Convites de acesso" trailing={webBadge} onPress={() => abrirWeb('/(panel)/admin/tokens')} />
            </InsetGroup>
            <InsetGroup header="Vistorias" separatorInset={58} style={styles.grupo}>
              <InsetRow leading={<IconTile icon="list" color="orange" />} title="Modelos de vistoria" trailing={webBadge} onPress={() => abrirWeb('/(panel)/admin/form-editor')} />
              <InsetRow leading={<IconTile icon="alert-triangle" color="red" />} title="Regras de risco" trailing={webBadge} onPress={() => abrirWeb('/(panel)/admin/risco-config')} />
              <InsetRow leading={<IconTile icon="sliders" color="purple" />} title="Personalizar painel" onPress={() => router.push('/(panel)/admin/personalizar-dashboard')} />
              <InsetRow leading={<IconTile icon="book-open" color="brown" />} title="Guia de protocolo" onPress={() => router.push('/(panel)/admin/protocolo-doc')} />
            </InsetGroup>
            <InsetGroup
              header="Acompanhamento"
              footer="Itens marcados com Web abrem no celular só para o proprietário da conta."
              separatorInset={58}
              style={styles.grupo}
            >
              <InsetRow leading={<IconTile icon="bar-chart-2" color="teal" />} title="Indicadores" onPress={() => router.push('/(panel)/admin/estatisticas')} />
              <InsetRow leading={<IconTile icon="file-text" color="gray" />} title="Relatórios técnicos" onPress={() => router.push('/(panel)/admin/relatorios')} />
              <InsetRow leading={<IconTile icon="shield" color="graphite" />} title="Auditoria" onPress={() => router.push('/(panel)/admin/logs')} />
            </InsetGroup>
            {atualizadoEm ? (
              <Text style={[TextStyles.footnote, styles.atualizado, { color: theme.textSecondary }]}>{`Atualizado às ${atualizadoEm}.`}</Text>
            ) : null}
          </View>

          <DashboardGuide role="admin" inline />
        </View>
      </ScrollView>
    </View>
  );
}

const META_MENSAL = 10;
const LIMITE_PESSOAS = 100;
const AVATAR_CORES: TcTileColor[] = ['indigo', 'teal', 'pink', 'brown', 'graphite', 'blue', 'green', 'orange'];
const COR_NIVEL = (theme: TCSTheme): Record<RiskCode, string> => ({ R4: theme.riscoR4, R3: theme.riscoR3, R2: theme.riscoR2, R1: theme.riscoR1 });

function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  return ((partes[0][0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toLocaleUpperCase('pt-BR');
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  iconBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  circulo: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.75, alignItems: 'center', justifyContent: 'center' },
  ponto: { position: 'absolute', top: 8, right: 8, width: 8, height: 8, borderRadius: 4 },
  scrollContent: { paddingBottom: 100 },
  corpo: { paddingHorizontal: 16, paddingTop: 8, gap: 24 },
  secaoTopo: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, paddingHorizontal: 4 },
  colado: { marginHorizontal: 0, marginTop: 8 },
  grupo: { marginHorizontal: 0, marginTop: 20 },
  adminTitulo: { paddingHorizontal: 4 },
  atualizado: { marginTop: 16, paddingHorizontal: 20 },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  metricHalf: { width: '48%', flexGrow: 1, minHeight: 96 },
  severidade: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10, gap: 6 },
  faixa: { height: 10, flexDirection: 'row', borderRadius: 5, overflow: 'hidden', gap: 2 },
  faixaParte: { height: '100%' },
  faixaLegenda: { flexDirection: 'row', justifyContent: 'space-between' },
  rankCard: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avatarTexto: { ...TextStyles.subhead, fontWeight: '700', color: '#FFFFFF' },
  rankRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, marginBottom: 6 },
  progressBg: { height: 6, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3 },
});
