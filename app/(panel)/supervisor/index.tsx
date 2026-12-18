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
import { AppUpdateBanner } from '../../../components/update/AppUpdateBanner';
import { useAuth } from '../../../context/AuthContext';
import { supabase } from '../../../utils/supabase';
import { logger } from '../../../utils/logger';
import { resolverApresentacaoRisco } from '../../../utils/riscoUtils';
import { tempoRelativo } from '../../../utils/htmlUtils';
import { VistoriaNormalizada } from '../../../types/vistoria';
import { useConnectivity } from '../../../context/ConnectivityContext';
import { useSubscription } from '../../../context/SubscriptionContext';
import { resolveMobileOrganizationAccess } from '../../../services/MobileAccessService';
import { buscarLayoutDashboard, DEFAULT_LAYOUTS, LayoutItem } from '../../../utils/dashboardLayout';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { IconTile, InsetGroup, InsetRow, LargeTitle, MetricCard, RISK_LABELS, RiskBadge, Segmented, StateBanner, type RiskCode } from '../../../components/ui';
import { TabularNums, TextStyles } from '../../../constants/Typography';
import { tcRisk, tcTile } from '../../../constants/tokens';

type Periodo = 'hoje' | 'semana' | 'mes';
const RISK_FILL: Record<RiskCode, string> = { R1: tcRisk.r1.fill, R2: tcRisk.r2.fill, R3: tcRisk.r3.fill, R4: tcRisk.r4.fill };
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

  const hora = (iso: string) => {
    const d = new Date(iso);
    return d.toDateString() === new Date().toDateString()
      ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
      : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  };
  const maisAntiga = fila && fila.length ? fila.reduce((a, b) => (a.criado_em < b.criado_em ? a : b)).criado_em : null;
  const totalPeriodo = distribuicao ? NIVEIS.reduce((soma, nivel) => soma + distribuicao[nivel], 0) : 0;
  const maiorNivel = distribuicao ? Math.max(1, ...NIVEIS.map(nivel => distribuicao[nivel])) : 1;
  const dataHoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <View style={[styles.container, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => carregar(true)} tintColor={theme.primary} />}
      >
        <LargeTitle
          style={styles.largeTitle}
          title="Início"
          subtitle={[dataHoje.charAt(0).toUpperCase() + dataHoje.slice(1), profile?.municipio].filter(Boolean).join(' · ')}
          trailing={(
            <Pressable style={styles.iconBtn} onPress={() => router.push('/(panel)/perfil')} accessibilityRole="button" accessibilityLabel="Abrir perfil">
              <View style={[styles.avatar, { backgroundColor: tcTile.green }]}>
                <Text style={styles.avatarText} maxFontSizeMultiplier={1.2}>{iniciais(profile?.name)}</Text>
              </View>
            </Pressable>
          )}
        />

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

        <AppUpdateBanner />

        {layout.filter(w => w.visivel).map(item => {
          switch (item.widget) {
            case 'kpis_gerais':
              return (
                <View key={item.widget} style={styles.stack}>
                  <View style={styles.metricGrid}>
                    {hoje ? (
                      <MetricCard icon="clipboard" label="Hoje" value={hoje.vistorias} unit={hoje.vistorias === 1 ? 'vistoria' : 'vistorias'} detail="No município" tone="primary" style={styles.metricHalf} />
                    ) : null}
                    {hoje ? (
                      <MetricCard
                        icon="users"
                        label="Em campo"
                        value={hoje.emCampo}
                        unit={agentesAtivos ? `de ${agentesAtivos}` : undefined}
                        detail="Agentes com vistoria hoje"
                        tone="success"
                        style={styles.metricHalf}
                      />
                    ) : null}
                    {fila ? (
                      <MetricCard
                        icon="check-square"
                        label="Fila do QE"
                        value={fila.length}
                        unit="para revisar"
                        detail={maisAntiga ? `Mais antiga: ${hora(maisAntiga)}` : 'Nada aguardando'}
                        tone="teal"
                        onPress={() => router.push('/(panel)/qe')}
                        style={styles.metricHalf}
                      />
                    ) : null}
                    {/* "R4 aberto" da prancha depende de definir "sem desfecho"; o app conta R3 e R4 do município. */}
                    <MetricCard
                      icon="alert-triangle"
                      label="R3 e R4"
                      value={altoRisco}
                      unit={altoRisco === 1 ? 'vistoria' : 'vistorias'}
                      detail="Total do município"
                      // Soma dois níveis: roxo, e não a cor do R4.
                      tone="purple"
                      onPress={() => router.push('/(panel)/mapas')}
                      style={styles.metricHalf}
                    />
                  </View>

                  <View>
                    <View style={styles.sectionBar}>
                      <Text accessibilityRole="header" style={[TextStyles.title3, { color: theme.text }]}>Risco</Text>
                      {distribuicao ? (
                        <Text style={[TextStyles.subhead, TabularNums, { color: theme.textSecondary }]}>{totalPeriodo} {totalPeriodo === 1 ? 'vistoria' : 'vistorias'}</Text>
                      ) : null}
                    </View>
                    <View style={[styles.card, { backgroundColor: theme.surface }]}>
                      <Segmented<Periodo>
                        options={[{ value: 'semana', label: 'Últimos 7 dias' }, { value: 'mes', label: 'Últimos 30 dias' }]}
                        value={periodo}
                        onChange={setPeriodo}
                        accessibilityLabel="Período da distribuição de risco"
                      />
                      {distribuicao ? NIVEIS.map(nivel => (
                        <View key={nivel} style={styles.riskRow} accessible accessibilityLabel={`${RISK_LABELS[nivel]}: ${distribuicao[nivel]}`}>
                          <RiskBadge code={nivel} size={24} />
                          <Text style={[TextStyles.body, styles.riskName, { color: theme.text }]} numberOfLines={1}>{RISK_LABELS[nivel]}</Text>
                          <View style={[styles.track, { backgroundColor: theme.sunken }]}>
                            <View style={[styles.fill, { width: `${(distribuicao[nivel] / maiorNivel) * 100}%`, backgroundColor: RISK_FILL[nivel] }]} />
                          </View>
                          <Text style={[TextStyles.body, TabularNums, styles.riskCount, { color: theme.text }]}>{distribuicao[nivel]}</Text>
                        </View>
                      )) : (
                        <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>Distribuição indisponível agora.</Text>
                      )}
                    </View>
                    <Text style={[styles.note, { color: theme.textSecondary }]}>Vistorias concluídas no período, pelo risco final.</Text>
                  </View>

                  {fila && fila.length ? (
                    <View>
                      <View style={styles.sectionBar}>
                        <Text accessibilityRole="header" style={[TextStyles.title3, { color: theme.text }]}>Para revisar</Text>
                        <Pressable accessibilityRole="button" accessibilityLabel={`Ver a fila inteira, ${fila.length}`} onPress={() => router.push('/(panel)/qe')} hitSlop={8} style={styles.sectionAction}>
                          <Text style={[TextStyles.body, { color: theme.primaryText }]}>Ver fila</Text>
                        </Pressable>
                      </View>
                      <InsetGroup separatorInset={64} style={styles.group}>
                        {fila.slice(0, 5).map(itemFila => {
                          const codigo = /^r[1-4]$/i.test(itemFila.nivel_risco || '') ? String(itemFila.nivel_risco).toUpperCase() as RiskCode : null;
                          return (
                            <InsetRow
                              key={itemFila.revisao_id}
                              title={itemFila.endereco || 'Endereço não informado'}
                              subtitle={itemFila.agente_nome || undefined}
                              value={hora(itemFila.criado_em)}
                              chevron={false}
                              leading={codigo ? <RiskBadge code={codigo} /> : <IconTile icon="check-square" color="teal" size={36} />}
                              onPress={() => router.push(`/(panel)/qe/${itemFila.revisao_id}` as any)}
                            />
                          );
                        })}
                      </InsetGroup>
                    </View>
                  ) : null}

                  {semAgente.length ? (
                    <InsetGroup separatorInset={58} style={styles.group} footer="Pedidos sincronizados neste aparelho.">
                      <InsetRow
                        title={`${semAgente.length} ${semAgente.length === 1 ? 'pedido sem agente' : 'pedidos sem agente'}`}
                        subtitle="Toque para atribuir"
                        leading={<IconTile icon="user-x" color="orange" />}
                        onPress={() => router.push(semAgente.length === 1 ? `/(panel)/agendamentos/${semAgente[0].id}` as any : '/(panel)/agendamentos')}
                      />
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

/** Duas iniciais do nome (prancha: "ML"). */
function iniciais(nome?: string | null): string {
  const partes = (nome ?? '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  return ((partes[0][0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
}

const styles = StyleSheet.create({
  avatar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  avatarText: { ...TextStyles.footnote, fontWeight: '700', color: '#FFFFFF' },
  sectionBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4, marginBottom: 8, minHeight: 32 },
  sectionAction: { minHeight: 44, justifyContent: 'center' },
  card: { borderRadius: 12, padding: 14, gap: 12 },
  riskRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 },
  riskName: { width: 104 },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  riskCount: { minWidth: 28, textAlign: 'right', fontWeight: '600' },
  note: { ...TextStyles.footnote, paddingHorizontal: 16, marginTop: 6 },
  container: { flex: 1 },
  iconBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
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
