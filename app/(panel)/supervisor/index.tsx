import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, Pressable, ScrollView,
  ActivityIndicator, RefreshControl
} from 'react-native';
import { countAgendamentosPendentes, getAgendamentosByMunicipio } from '../../../utils/database';
import type { AgendamentoLocal } from '../../../types/agendamento';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { supabase } from '../../../utils/supabase';
import { logger } from '../../../utils/logger';
import { resolverApresentacaoRisco } from '../../../utils/riscoUtils';
import { tempoRelativo } from '../../../utils/htmlUtils';
import { VistoriaNormalizada } from '../../../types/vistoria';
import { useConnectivity } from '../../../context/ConnectivityContext';
import { useSubscription } from '../../../context/SubscriptionContext';
import { resolveMobileOrganizationAccess } from '../../../services/MobileAccessService';
import { DashboardGuide } from '../../../components/DashboardGuide';
import { buscarLayoutDashboard, DEFAULT_LAYOUTS, LayoutItem } from '../../../utils/dashboardLayout';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { IconTile, InsetGroup, InsetRow, LargeTitle, MetricCard, RISK_LABELS, RiskBadge, SectionHeader, Segmented, StateBanner, badgeText, type RiskCode } from '../../../components/ui';
import { TextStyles } from '../../../constants/Typography';

type Periodo = 'hoje' | 'semana' | 'mes';
const NIVEIS: RiskCode[] = ['R1', 'R2', 'R3', 'R4'];
interface FilaQe { revisao_id: string; vistoria_id: string; agente_nome: string | null; endereco: string | null; nivel_risco: string | null; criado_em: string }

function inicioPeriodo(periodo: Periodo): string {
  const d = new Date();
  if (periodo === 'hoje') d.setHours(0, 0, 0, 0);
  else if (periodo === 'semana') d.setTime(d.getTime() - 7 * 86400000);
  else d.setTime(d.getTime() - 30 * 86400000);
  return d.toISOString();
}

export default function SupervisorDashboardScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const { profile } = useAuth();
  const { isConnected } = useConnectivity();
  const { context: subscriptionContext } = useSubscription();
  const access = resolveMobileOrganizationAccess(profile, subscriptionContext);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [vistorias, setVistorias] = useState<VistoriaNormalizada[]>([]);
  const [agentesAtivos, setAgentesAtivos] = useState(0);
  const [totais, setTotais] = useState({ vistorias: 0, altoRisco: 0 });
  const [pendingAgendamentos, setPendingAgendamentos] = useState(0);
  const [layout, setLayout] = useState<LayoutItem[]>(DEFAULT_LAYOUTS.supervisor);
  const [hoje, setHoje] = useState<{ vistorias: number; emCampo: number } | null>(null);
  const [fila, setFila] = useState<FilaQe[] | null>(null);
  const [periodo, setPeriodo] = useState<Periodo>('semana');
  const [distribuicao, setDistribuicao] = useState<Record<RiskCode, number> | null>(null);
  const [semAgente, setSemAgente] = useState<AgendamentoLocal[]>([]);

  // Distribuição de risco: uma contagem exata por nível no período escolhido.
  useEffect(() => {
    if (!profile?.municipio) return;
    let ativo = true;
    const desde = inicioPeriodo(periodo);
    Promise.all(NIVEIS.map(nivel => supabase.from('vistorias')
      .select('id', { count: 'exact', head: true })
      .eq('municipio', profile.municipio)
      .eq('nivelRisco', nivel.toLowerCase())
      .gte('dataVistoria', desde)))
      .then(res => {
        if (!ativo) return;
        if (res.some(r => r.error || r.count === null)) { setDistribuicao(null); return; }
        setDistribuicao(Object.fromEntries(NIVEIS.map((nivel, i) => [nivel, res[i].count ?? 0])) as Record<RiskCode, number>);
      })
      .catch(() => { if (ativo) setDistribuicao(null); });
    return () => { ativo = false; };
  }, [periodo, profile?.municipio]);

  const carregar = async (showRefresh = false) => {
    if (!profile) return;
    if (showRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const [vistoriasRes, agentesRes, totalRes, riscoRes] = await Promise.all([
        supabase
          .from('vistorias')
          .select('id, nivelRisco, pontuacaoTotal, calculoRisco, endereco, municipio, dataVistoria, agenteNome, agenteUid, respostasJson, formularioId, status')
          .eq('municipio', profile.municipio)
          .order('dataVistoria', { ascending: false })
          .limit(20),
        supabase.rpc('list_operational_users', {
          p_role: 'agent', p_municipio: profile.municipio, p_include_unapproved: false, p_offset: 0, p_limit: 500,
        }),
        supabase.from('vistorias')
          .select('id', { count: 'exact', head: true })
          .eq('municipio', profile.municipio),
        supabase.from('vistorias')
          .select('id', { count: 'exact', head: true })
          .eq('municipio', profile.municipio)
          .in('nivelRisco', ['r3', 'r4']),
      ]);

      // Hoje e em campo: vistorias do município desde 0 h e agentes distintos que as registraram.
      const inicioHoje = inicioPeriodo('hoje');
      const [hojeRes, filaRes] = await Promise.all([
        supabase.from('vistorias').select('"agenteUid"').eq('municipio', profile.municipio).gte('dataVistoria', inicioHoje).limit(1000),
        supabase.rpc('qe_fila'),
      ]);
      if (!hojeRes.error && Array.isArray(hojeRes.data) && hojeRes.data.length < 1000) {
        const linhas = hojeRes.data as { agenteUid: string | null }[];
        setHoje({ vistorias: linhas.length, emCampo: new Set(linhas.map(l => l.agenteUid).filter(Boolean)).size });
      } else setHoje(null);
      setFila(!filaRes.error && Array.isArray(filaRes.data) ? filaRes.data as FilaQe[] : null);

      setVistorias(vistoriasRes.data || []);
      setAgentesAtivos((agentesRes.data || []).length);
      setTotais({
        vistorias: totalRes.count ?? (vistoriasRes.data || []).length,
        altoRisco: riscoRes.count ?? (vistoriasRes.data || []).filter((item) => (
          item.nivelRisco === 'r3' || item.nivelRisco === 'r4'
        )).length,
      });
    } catch (e) {
      logger.error('system', 'Erro supervisor dashboard', { erro: String(e) });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
    buscarLayoutDashboard('supervisor').then(setLayout).catch(() => null);
  };

  useFocusEffect(useCallback(() => {
    carregar();
    if (profile?.municipio) {
      setPendingAgendamentos(countAgendamentosPendentes(profile.municipio));
      try {
        setSemAgente(getAgendamentosByMunicipio(profile.municipio).filter(a => a.status === 'pendente' && !a.agente_uid).slice(0, 5));
      } catch { setSemAgente([]); }
    }
  }, [profile?.municipio]));

  const totalVistorias = totais.vistorias;
  const altoRisco = totais.altoRisco;

  // Ranking de agentes (mês atual)
  const agora = new Date();
  const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1).toISOString();
  const vistoriasMes = vistorias.filter(v => (v.dataVistoria ?? '') >= inicioMes);
  const contagem: Record<string, number> = {};
  vistoriasMes.forEach(v => {
    const nome = v.agenteNome || '?';
    contagem[nome] = (contagem[nome] || 0) + 1;
  });
  vistorias.forEach(v => {
    const nome = v.agenteNome || '?';
    if (!(nome in contagem)) contagem[nome] = 0;
  });
  const ranking = Object.entries(contagem).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const META_MENSAL = 10;

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background, justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => carregar(true)} tintColor={theme.primary} />}
      >
        <LargeTitle
          style={styles.largeTitle}
          title="Início"
          subtitle={`${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })} · ${profile?.municipio ?? '—'} · Supervisor · ${isConnected ? 'Conectado' : 'Offline'}`}
          trailing={(
            <View style={styles.headerActions}>
              <Pressable style={styles.iconBtn} onPress={() => router.push('/(panel)/agendamentos')} accessibilityRole="button" accessibilityLabel="Abrir agenda">
                <Feather name="calendar" size={22} color={theme.primary} />
                {pendingAgendamentos > 0 && (
                  <View style={[styles.badge, { backgroundColor: theme.error }]}>
                    <Text style={[styles.badgeText, { color: theme.onError }]} maxFontSizeMultiplier={1}>{badgeText(pendingAgendamentos)}</Text>
                  </View>
                )}
              </Pressable>
              <Pressable style={styles.iconBtn} onPress={() => router.push('/(panel)/perfil')} accessibilityRole="button" accessibilityLabel="Abrir perfil">
                <Feather name="user" size={22} color={theme.primary} />
              </Pressable>
            </View>
          )}
        />

        <DashboardGuide role="supervisor" inline />

        {access.requiresOrganizationLink ? (
          <StateBanner
            variant="warning"
            title="Vínculo municipal pendente"
            description="Sua conta precisa ser vinculada à organização pelo painel web para receber avisos e compartilhar dados da equipe."
          />
        ) : null}

        {!isConnected ? (
          <StateBanner
            title="Modo offline ativo"
            description="Dados da equipe estão temporariamente indisponíveis. As vistorias locais continuam acessíveis."
            variant="warning"
          />
        ) : null}

        {/* Alerta alto risco */}
        {altoRisco > 0 ? (
          <StateBanner
            title={`${altoRisco} ${altoRisco > 1 ? 'vistorias R3 ou R4' : 'vistoria R3 ou R4'}`}
            description="Vistorias R3 e R4 requerem atenção imediata."
            variant="danger"
            actionLabel="Ver mapa"
            onAction={() => router.push('/(panel)/mapas')}
          />
        ) : null}

        {layout.filter(w => w.visivel).map(item => {
          switch (item.widget) {
            case 'kpis_gerais':
              return (
                <View key={item.widget} style={styles.stack}>
                  <View>
                    <SectionHeader title="Hoje" subtitle={profile?.municipio ?? undefined} />
                    <View style={styles.metricGrid}>
                      {hoje ? <MetricCard value={hoje.vistorias} label="Vistorias hoje" tone="primary" style={styles.metricHalf} /> : null}
                      {hoje ? <MetricCard value={hoje.emCampo} label="Em campo" detail="Agentes com vistoria hoje" tone="success" style={styles.metricHalf} /> : null}
                      {fila ? <MetricCard value={fila.length} label="Fila do QE" detail="Aguardando revisão" tone={fila.length > 0 ? 'warning' : 'success'} style={styles.metricHalf} /> : null}
                      <MetricCard value={altoRisco} label="R3 e R4" detail="Total do município" tone="danger" style={styles.metricHalf} />
                      <MetricCard value={totalVistorias} label="Vistorias" detail="Total do município" tone="primary" style={styles.metricHalf} />
                      <MetricCard value={agentesAtivos} label="Agentes ativos" tone="success" style={styles.metricHalf} />
                    </View>
                  </View>

                  <View style={styles.stackSm}>
                    <SectionHeader title="Distribuição de risco" />
                    <Segmented<Periodo>
                      options={[{ value: 'hoje', label: 'Hoje' }, { value: 'semana', label: '7 dias' }, { value: 'mes', label: '30 dias' }]}
                      value={periodo}
                      onChange={setPeriodo}
                      accessibilityLabel="Período da distribuição de risco"
                    />
                    {distribuicao ? (
                      <InsetGroup separatorInset={64} style={styles.group}>
                        {NIVEIS.map(nivel => (
                          <InsetRow key={nivel} title={RISK_LABELS[nivel]} value={String(distribuicao[nivel])} leading={<RiskBadge code={nivel} />} />
                        ))}
                      </InsetGroup>
                    ) : (
                      <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>Distribuição indisponível agora.</Text>
                    )}
                  </View>

                  {fila && fila.length ? (
                    <InsetGroup header="Para revisar" separatorInset={64} style={styles.group}>
                      {[
                        ...fila.slice(0, 5).map(itemFila => {
                          const codigo = /^r[1-4]$/i.test(itemFila.nivel_risco || '') ? String(itemFila.nivel_risco).toUpperCase() as RiskCode : null;
                          return (
                            <InsetRow
                              key={itemFila.revisao_id}
                              title={itemFila.endereco || 'Endereço não informado'}
                              subtitle={[itemFila.agente_nome, tempoRelativo(itemFila.criado_em)].filter(Boolean).join(' · ')}
                              leading={codigo ? <RiskBadge code={codigo} /> : <IconTile icon="check-square" color="teal" size={36} />}
                              onPress={() => router.push(`/(panel)/qe/${itemFila.revisao_id}` as any)}
                            />
                          );
                        }),
                        <InsetRow key="fila" title={`Abrir fila${fila.length > 5 ? ` (${fila.length})` : ''}`} tone="action" onPress={() => router.push('/(panel)/qe')} />,
                      ]}
                    </InsetGroup>
                  ) : null}

                  {semAgente.length ? (
                    <InsetGroup header="Pedidos sem agente" footer="Agendamentos pendentes sincronizados neste aparelho." separatorInset={58} style={styles.group}>
                      {semAgente.map(ag => (
                        <InsetRow
                          key={ag.id}
                          title={ag.titulo}
                          subtitle={[new Date(ag.data_agendada).toLocaleDateString('pt-BR'), ag.endereco].filter(Boolean).join(' · ')}
                          leading={<IconTile icon="user-x" color="orange" />}
                          onPress={() => router.push(`/(panel)/agendamentos/${ag.id}` as any)}
                        />
                      ))}
                    </InsetGroup>
                  ) : null}
                </View>
              );

            case 'ranking_equipe':
              return ranking.length > 0 ? (
                <InsetGroup key={item.widget} header="Desempenho da equipe" footer={`Meta mensal: ${META_MENSAL} vistorias`} separatorInset={58} style={styles.group}>
                  {[
                    ...ranking.map(([nome, count]) => (
                      <InsetRow
                        key={nome}
                        title={nome}
                        value={`${count}/${META_MENSAL}`}
                        leading={(
                          <View style={[styles.rankAvatar, { backgroundColor: theme.primaryLight }]}>
                            <Text style={[styles.rankAvatarText, { color: theme.primaryText }]}>{nome[0]?.toUpperCase() || '?'}</Text>
                          </View>
                        )}
                      />
                    )),
                    <InsetRow key="ver-equipe" title="Ver equipe" tone="action" onPress={() => router.push('/(panel)/equipe')} />,
                  ]}
                </InsetGroup>
              ) : null;

            case 'atividade_recente':
              return (
                <InsetGroup key={item.widget} header="Registro de operações" separatorInset={64} style={styles.group}>
                  {vistorias.slice(0, 5).map(v => {
                    const apresentacao = resolverApresentacaoRisco({ formularioId: v.formularioId, pontuacao: v.pontuacaoTotal, nivelRisco: v.nivelRisco, calculoRisco: v.calculoRisco });
                    const arvore = v.formularioId === 'avaliacao_arvore_cbmmg_v1';
                    const codigo = !arvore && /^r[1-4]$/i.test(v.nivelRisco || '') ? String(v.nivelRisco).toUpperCase() as RiskCode : null;
                    const risco = arvore ? apresentacao.label : codigo ? RISK_LABELS[codigo] : (v.nivelRisco?.toUpperCase() || 'Risco não informado');
                    return (
                      <InsetRow
                        key={v.id}
                        title={v.endereco || 'Endereço não informado'}
                        subtitle={`${v.agenteNome || '?'} · ${tempoRelativo(v.dataVistoria)} · ${risco}`}
                        leading={codigo ? <RiskBadge code={codigo} /> : <IconTile icon="alert-circle" color="gray" size={36} />}
                        onPress={() => router.push(`/(panel)/inspecoes/${v.id}`)}
                      />
                    );
                  })}
                </InsetGroup>
              );

            default:
              return null;
          }
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerActions: { flexDirection: 'row' },
  iconBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  badge: { position: 'absolute', top: 2, right: 0, minWidth: 18, height: 18, borderRadius: 9, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 4 },
  badgeText: { ...TextStyles.caption2, fontWeight: '600' },
  scrollContent: { paddingHorizontal: 16, paddingTop: 8, gap: 20 },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  stack: { gap: 20 },
  largeTitle: { paddingHorizontal: 4 },
  stackSm: { gap: 10 },
  metricHalf: { width: '48%', flexGrow: 1, minHeight: 96 },
  group: { marginHorizontal: 0 },
  rankAvatar: { width: 30, height: 30, borderRadius: 15, justifyContent: 'center', alignItems: 'center' },
  rankAvatarText: { ...TextStyles.subhead, fontWeight: '600' },
});
