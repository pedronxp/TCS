import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, Pressable, ScrollView,
  RefreshControl, Modal, FlatList,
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
import { tcTile } from '../../../constants/tokens';
import { CapeloTile } from '../../../components/auth/CapeloTile';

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
  const [atualizadoEm, setAtualizadoEm] = useState('');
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
      setAtualizadoEm(new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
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
  const dataTitulo = dataHoje.charAt(0).toUpperCase() + dataHoje.slice(1);
  const mesRef = new Date().toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('.', '').replace(' de ', ' ');
  const mesNome = new Date().toLocaleDateString('pt-BR', { month: 'long' });
  const controladas = Math.max(0, stats.totalVistorias - stats.altoRisco);
  const num = (n: number) => n.toLocaleString('pt-BR');
  const maiorMunicipio = Math.max(1, ...municipios.map(m => m.count));
  const distribuicao = [
    // O servidor entrega R3 e R4 somados, e R1 e R2 somados: a tela mostra as duas faixas, sem a cor de um nível só.
    { chave: 'alto', titulo: 'R3–R4 · Risco alto e muito alto', valor: stats.altoRisco, cor: tcTile.purple, icone: 'alert-triangle' as const, tile: 'purple' as const },
    { chave: 'baixo', titulo: 'R1–R2 · Risco baixo e médio', valor: controladas, cor: theme.borderStrong, icone: 'check-circle' as const, tile: 'gray' as const },
  ];

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top, paddingBottom: bottomPad }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => carregar(true)} tintColor={theme.primary} />}
      >
        <View>
          <LargeTitle
            title="Início"
            subtitle={`${dataTitulo} · Rede TCS`}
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
                  style={styles.iconBtn}
                >
                  <View style={[styles.avatar, { backgroundColor: tcTile.indigo }]}>
                    <Text style={styles.avatarText} maxFontSizeMultiplier={1.2}>{iniciais(profile?.name)}</Text>
                  </View>
                </Pressable>
              </View>
            )}
          />
          <View style={styles.statusLinha}>
            <View style={[styles.statusPonto, { backgroundColor: isConnected ? theme.success : theme.warning }]} />
            <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>
              {[isConnected ? 'Conectado' : 'Sem conexão', perfilTexto, atualizadoEm].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </View>

        <AppUpdateBanner style={styles.padded} />

        {access.requiresOrganizationLink || !isConnected ? (
          <View style={styles.padded}>
            {access.requiresOrganizationLink ? (
              <StateBanner
                variant="info"
                title="Avisos dependem de uma organização"
                description="O acompanhamento global continua disponível. Para consultar comunicados municipais, vincule esta conta à organização pelo painel web."
              />
            ) : null}
            {!isConnected ? (
              <StateBanner
                variant="warning"
                title="Sem conexão"
                description="O painel global está indisponível, mas os dados locais continuam acessíveis."
              />
            ) : null}
          </View>
        ) : null}

        {stats.altoRisco > 0 ? (
          <InsetGroup>
            <InsetRow
              leading={<IconTile icon="alert-triangle" color="red" />}
              title={`${num(stats.altoRisco)} ${stats.altoRisco === 1 ? 'alerta crítico' : 'alertas críticos'}`}
              subtitle="Vistorias R3 e R4 que exigem acompanhamento."
              onPress={() => router.push('/(panel)/inspecoes')}
            />
          </InsetGroup>
        ) : null}

        {erro && stats.totalVistorias === 0 ? (
          <ErrorState
            title="Erro ao carregar dados"
            message="Não foi possível buscar as estatísticas globais. Puxe para atualizar."
            onRetry={() => carregar()}
          />
        ) : null}

        <View style={styles.padded}>
          <View style={styles.secaoTopo}>
            <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.text }]}>Visão global</Text>
            <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>{`Rede TCS · ${mesRef}`}</Text>
          </View>
          <View style={styles.metricGrid}>
            <MetricCard icon="clipboard" label="Vistorias" value={num(stats.totalVistorias)} detail="Base consolidada" tone="primary" style={styles.metricHalf} />
            <MetricCard icon="alert-triangle" label="Alto risco" value={num(stats.altoRisco)} unit="R3 + R4" detail="Exigem acompanhamento" tone="purple" style={styles.metricHalf} />
            <MetricCard icon="users" label="Usuários" value={num(stats.totalUsuarios)} unit="ativos" detail={stats.totalMunicipios ? `Em ${stats.totalMunicipios} ${stats.totalMunicipios === 1 ? 'município' : 'municípios'}` : undefined} tone="primary" style={styles.metricHalf} />
            <MetricCard icon="map-pin" label="Municípios" value={num(stats.totalMunicipios)} detail="Rede municipal" tone="teal" onPress={() => router.push('/(panel)/master/municipios')} style={styles.metricHalf} />
            {trainingSummary.classes > 0 ? (
              <MetricCard icon="book-open" label="Treinamentos" value={trainingSummary.classes} unit={trainingSummary.classes === 1 ? 'turma' : 'turmas'} detail="Abertas agora" tone="warning" onPress={() => router.push('/(panel)/master/treinamentos')} style={styles.metricHalf} />
            ) : null}
          </View>
        </View>

        {stats.totalVistorias > 0 ? (
          <View>
            <View style={[styles.secaoTopo, styles.padded]}>
              <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.text }]}>Distribuição de risco</Text>
              <Text style={[TextStyles.subhead, TabularNums, { color: theme.textSecondary }]}>{`n = ${num(stats.totalVistorias)}`}</Text>
            </View>
            <InsetGroup separatorInset={58} style={styles.grupoColado}>
              {distribuicao.map(d => (
                <View
                  key={d.chave}
                  style={styles.faixa}
                  accessible
                  accessibilityLabel={`${d.titulo}: ${num(d.valor)} de ${num(stats.totalVistorias)}`}
                >
                  <IconTile icon={d.icone} color={d.tile} size={30} />
                  <View style={styles.faixaCorpo}>
                    <View style={styles.faixaTopo}>
                      <Text style={[TextStyles.body, styles.flex, { color: theme.text }]} numberOfLines={1}>{d.titulo}</Text>
                      <Text style={[TextStyles.body, TabularNums, { color: theme.text }]}>{num(d.valor)}</Text>
                    </View>
                    <View style={[styles.trilho, { backgroundColor: theme.sunken }]}>
                      <View style={[styles.trilhoValor, { width: `${(d.valor / stats.totalVistorias) * 100}%`, backgroundColor: d.cor }]} />
                    </View>
                  </View>
                </View>
              ))}
              <InsetRow title="Ver por município" tone="action" chevron onPress={abrirRiskModal} />
            </InsetGroup>
          </View>
        ) : null}

        <InsetGroup header="Ferramentas master" separatorInset={58}>
          <InsetRow
            leading={<IconTile icon="map-pin" color="teal" />}
            title="Municípios"
            subtitle="Rede municipal e domínios de e-mail"
            onPress={() => router.push('/(panel)/master/municipios')}
          />
          {trainingSummary.classes > 0 ? (
            <InsetRow
              leading={<CapeloTile size={30} />}
              title="Treinamentos"
              subtitle={[
                `${trainingSummary.participants}/${trainingSummary.limit} alunos`,
                trainingSummary.nextEnd
                  ? `expira ${new Date(trainingSummary.nextEnd).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '')}`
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
          <InsetRow
            leading={<IconTile icon="hash" color="gray" />}
            title="Guia de protocolo"
            subtitle="Entenda os números dos laudos e vistorias"
            onPress={() => router.push('/(panel)/admin/protocolo-doc')}
          />
        </InsetGroup>

        <View>
          <View style={[styles.secaoTopo, styles.padded]}>
            <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.text }]}>Registro de operações</Text>
            {recentLogs.length ? <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>{`${Math.min(5, recentLogs.length)} mais recentes`}</Text> : null}
          </View>
          <InsetGroup separatorInset={recentLogs.length ? 64 : 16} style={styles.grupoColado}>
            {recentLogs.length === 0 ? (
              <InsetRow title="Sem registros recentes." />
            ) : (
              recentLogs.slice(0, 5).map(v => {
                const apresentacao = resolverApresentacaoRisco({ formularioId: v.formularioId, pontuacao: v.pontuacaoTotal, nivelRisco: v.nivelRisco, calculoRisco: v.calculoRisco });
                const arvore = v.formularioId === 'avaliacao_arvore_cbmmg_v1';
                const codigo = !arvore && /^r[1-4]$/i.test(v.nivelRisco || '') ? String(v.nivelRisco).toUpperCase() as RiskCode : null;
                const risco = arvore ? apresentacao.label : codigo ? RISK_LABELS[codigo] : 'Risco não informado';
                return (
                  <InsetRow
                    key={v.id}
                    leading={codigo ? <RiskBadge code={codigo} /> : <IconTile icon="alert-circle" color="gray" size={36} />}
                    title={v.endereco || 'Endereço não informado'}
                    subtitle={[v.agenteNome, v.municipio].filter(Boolean).join(' · ')}
                    value={tempoRelativo(v.dataVistoria)}
                    accessibilityHint={risco}
                    onPress={() => router.push(`/(panel)/inspecoes/${v.id}` as any)}
                  />
                );
              })
            )}
          </InsetGroup>
        </View>

        {municipios.length > 0 ? (
          <View>
            <View style={[styles.secaoTopo, styles.padded]}>
              <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.text }]}>Top municípios</Text>
              <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>Vistorias</Text>
            </View>
            <InsetGroup separatorInset={52} style={styles.grupoColado}>
              {municipios.slice(0, 5).map((m, i) => (
                <View key={m.nome} style={styles.rankLinha} accessible accessibilityLabel={`${i + 1}º, ${m.nome}: ${num(m.count)} vistorias`}>
                  <Text style={[TextStyles.headline, TabularNums, styles.rankPos, { color: theme.textSecondary }]}>{i + 1}</Text>
                  <View style={styles.faixaCorpo}>
                    <Text style={[TextStyles.body, { color: theme.text }]} numberOfLines={1}>{m.nome}</Text>
                    <View style={[styles.trilho, styles.trilhoFino, { backgroundColor: theme.sunken }]}>
                      <View style={[styles.trilhoValor, { width: `${(m.count / maiorMunicipio) * 100}%`, backgroundColor: theme.textSecondary }]} />
                    </View>
                  </View>
                  <Text style={[TextStyles.headline, TabularNums, { color: theme.text }]}>{num(m.count)}</Text>
                </View>
              ))}
            </InsetGroup>
          </View>
        ) : null}

        {rankingGlobal.length > 0 ? (
          <View>
            <View style={[styles.secaoTopo, styles.padded]}>
              <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.text }]}>Top agentes do mês</Text>
              <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>{mesNome.charAt(0).toUpperCase() + mesNome.slice(1)}</Text>
            </View>
            <InsetGroup separatorInset={52} style={styles.grupoColado}>
              {rankingGlobal.slice(0, 5).map(({ nome, municipio, count }, i) => (
                <View key={nome} style={styles.rankLinha} accessible accessibilityLabel={`${i + 1}º, ${nome}${municipio ? `, ${municipio}` : ''}: ${count} vistorias`}>
                  <Text style={[TextStyles.headline, TabularNums, styles.rankPos, { color: theme.textSecondary }]}>{i + 1}</Text>
                  <View style={styles.faixaCorpo}>
                    <Text style={[TextStyles.body, { color: theme.text }]} numberOfLines={1}>{nome}</Text>
                    {municipio ? <Text style={[TextStyles.subhead, { color: theme.textSecondary }]} numberOfLines={1}>{municipio}</Text> : null}
                  </View>
                  <Text style={[TextStyles.headline, TabularNums, { color: theme.text }]}>{count}</Text>
                </View>
              ))}
            </InsetGroup>
          </View>
        ) : null}

        <View style={styles.padded}>
          <DashboardGuide role="master_admin" inline />
        </View>

        {/* Folha "Risco por município" (R3–R4 e R1–R2 somados, como o servidor entrega). */}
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
                <Text accessibilityRole="header" style={[TextStyles.headline, { color: theme.text }]}>Risco por município</Text>
                <Pressable
                  onPress={() => setRiskModalVisible(false)}
                  hitSlop={HitSlop}
                  accessibilityRole="button"
                  style={styles.okBtn}
                >
                  <Text style={[TextStyles.headline, { color: theme.primaryText }]}>OK</Text>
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
                        <View style={[styles.riskDot, { backgroundColor: tcTile.purple }]} />
                        <Text style={[styles.riskLegendText, { color: theme.textSecondary }]}>R3–R4 · médio e alto</Text>
                      </View>
                      <View style={styles.riskLegendItem}>
                        <View style={[styles.riskDot, { backgroundColor: theme.borderStrong }]} />
                        <Text style={[styles.riskLegendText, { color: theme.textSecondary }]}>R1–R2 · risco baixo e médio</Text>
                      </View>
                    </View>
                  )}
                  renderItem={({ item }) => {
                    const total = item.alto + item.baixo;
                    const altoPercent = total > 0 ? (item.alto / total) * 100 : 0;
                    return (
                      <View
                        style={[styles.riskCidadeRow, { backgroundColor: theme.surface }]}
                        accessible
                        accessibilityLabel={`${item.municipio || 'Não informado'}: ${item.alto} em R3 e R4, ${item.baixo} em R1 e R2`}
                      >
                        <View style={styles.faixaTopo}>
                          <Text style={[TextStyles.body, styles.flex, { color: theme.text }]} numberOfLines={1}>{item.municipio || 'Não informado'}</Text>
                          <Text style={[TextStyles.subhead, TabularNums, { color: theme.textSecondary }]}>{`${item.alto} alto`}</Text>
                        </View>
                        <View style={[styles.trilho, { backgroundColor: theme.borderStrong }]}>
                          {item.alto > 0 ? <View style={[styles.trilhoValor, { width: `${altoPercent}%`, backgroundColor: tcTile.purple }]} /> : null}
                        </View>
                        <Text style={[styles.riskLegendText, TabularNums, { color: theme.textSecondary }]}>
                          {`${item.alto} R3–R4 · ${item.baixo} R1–R2`}
                        </Text>
                      </View>
                    );
                  }}
                />
              )}
            </View>
          </View>
        </Modal>
      </ScrollView>
    </View>
  );
}

/** Duas iniciais do nome, como no Início do agente. */
function iniciais(nome?: string | null): string {
  const partes = (nome ?? '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  return ((partes[0][0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { gap: 28 },
  padded: { paddingHorizontal: 16, gap: 10 },
  flex: { flex: 1 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 4, marginRight: 12 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  avatar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  avatarText: { ...TextStyles.footnote, fontWeight: FontWeight.bold, color: '#FFFFFF' },
  badge: {
    position: 'absolute', top: 2, right: 0,
    minWidth: 18, height: 18, borderRadius: 9,
    justifyContent: 'center', alignItems: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { ...TextStyles.caption2, fontWeight: FontWeight.semibold },
  statusLinha: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 20, marginTop: 2 },
  statusPonto: { width: 7, height: 7, borderRadius: 4 },
  sectionTitle: { ...TextStyles.title3 },
  secaoTopo: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, paddingHorizontal: 4, marginBottom: 2 },
  grupoColado: { marginTop: 8 },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  metricHalf: { width: '47%', flexGrow: 1 },
  faixa: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11 },
  faixaCorpo: { flex: 1, gap: 6 },
  faixaTopo: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  trilho: { height: 6, borderRadius: 3, overflow: 'hidden', flexDirection: 'row' },
  trilhoFino: { height: 4, borderRadius: 2 },
  trilhoValor: { height: '100%', borderRadius: 3 },
  rankLinha: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11, minHeight: 52 },
  rankPos: { width: 24, textAlign: 'center' },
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
  okBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  riskModalLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, paddingBottom: 4 },
  riskList: { paddingHorizontal: 16, paddingBottom: 16, gap: 8 },
  riskCidadeRow: { borderRadius: SpacingAlias.radiusLg, padding: 14, gap: 8 },
});
