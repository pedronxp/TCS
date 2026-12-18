import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { countAgendamentosPendentesAgente, getAgendamentosByAgente, getVistoriasNaoSincronizadas, type VistoriaLocal } from '../../utils/database';
import type { AgendamentoLocal } from '../../types/agendamento';
import { tempoRelativo } from '../../utils/htmlUtils';
import { verificarLaudosExpirando } from '../../utils/laudoExpiracaoNotif';
import { supabase } from '../../utils/supabase';
import { logger } from '../../utils/logger';
import { isInternalMobileRole } from '../../services/AppProfileService';
import { resolveMobileOrganizationAccess } from '../../services/MobileAccessService';
import { syncPendentes } from '../../services/SyncService';
import { useTheme } from '../../context/ThemeContext';
import { AppUpdateBanner } from '../../components/update/AppUpdateBanner';
import { useAuth } from '../../context/AuthContext';
import { useConnectivity } from '../../context/ConnectivityContext';
import { useTraining } from '../../context/TrainingContext';
import { useSubscription } from '../../context/SubscriptionContext';
import BillingBanner from '../../components/billing/BillingBanner';
import { AlertasRiscoWidget, QePendenciasWidget } from '../../components/dashboard/widgets';
import { buscarLayoutDashboard, DEFAULT_LAYOUTS, LayoutItem } from '../../utils/dashboardLayout';
import { Badge, ErrorState, IconTile, InsetGroup, InsetRow, LargeTitle, MetricCard, RISK_LABELS, RiskBadge, StateBanner, type RiskCode } from '../../components/ui';
import { tcTile } from '../../constants/tokens';
import { useBottomTabPadding } from '../../utils/useBottomTabPadding';
import { FontWeight, TabularNums, TextStyles } from '../../constants/Typography';
import { Spacing } from '../../constants/Spacing';
import { descreverEndereco, referenciaDoLocal } from '../../utils/localVistoria';

const WEEKDAYS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function contarFotos(vistoria: VistoriaLocal): number {
  try {
    const lista = vistoria.fotos_urls ? JSON.parse(vistoria.fotos_urls) as unknown : null;
    if (Array.isArray(lista)) return lista.length;
  } catch { /* JSON antigo: conta a foto principal */ }
  return vistoria.foto_url ? 1 : 0;
}

function horaCurta(iso: string): string | null {
  const data = new Date(iso);
  return Number.isNaN(data.getTime()) ? null : data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export default function DashboardScreen() {
  const { theme } = useTheme();
  const bottomPadding = useBottomTabPadding();
  const { profile, loading: authLoading } = useAuth();
  const { isTrainingActive } = useTraining();
  const { isConnected, isOnlineReal } = useConnectivity();
  const { context: subscriptionContext } = useSubscription();
  const [metrics, setMetrics] = useState<{ today: number; weekHighRisk: number; returned: number | null; returnedSample: { id: string; endereco: string | null } | null }>({ today: 0, weekHighRisk: 0, returned: null, returnedSample: null });
  const [recentes, setRecentes] = useState<{ id: string; endereco: string | null; nivelRisco: string | null; dataVistoria: string; formularioId: string | null }[]>([]);
  const [agendaHoje, setAgendaHoje] = useState<AgendamentoLocal[]>([]);
  const [metricsLoading, setMetricsLoading] = useState(true);
  const [metricsError, setMetricsError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [pendingAppointments, setPendingAppointments] = useState(0);
  const [pendingSync, setPendingSync] = useState(0);
  const [filaLocal, setFilaLocal] = useState<VistoriaLocal[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [layout, setLayout] = useState<LayoutItem[]>(DEFAULT_LAYOUTS.agent);
  const cacheTimestamp = useRef(0);

  const dateLabel = useMemo(() => {
    const today = new Date();
    return `${WEEKDAYS[today.getDay()]}, ${today.getDate()} de ${MONTHS[today.getMonth()]}`;
  }, []);

  const fetchMetrics = useCallback(async (uid: string) => {
    setMetricsLoading(true);
    setMetricsError(null);
    try {
      const today = new Date().toISOString().split('T')[0];
      const semana = new Date(Date.now() - 7 * 86400000).toISOString();
      const [{ count: countToday }, { count: countWeek }, recentRes, qeRes] = await Promise.all([
        supabase.from('vistorias').select('*', { count: 'exact', head: true }).eq('agenteUid', uid).gte('dataVistoria', `${today}T00:00:00.000Z`),
        supabase.from('vistorias').select('*', { count: 'exact', head: true }).eq('agenteUid', uid).in('nivelRisco', ['r3', 'r4']).gte('dataVistoria', semana),
        supabase.from('vistorias').select('id, endereco, "nivelRisco", "dataVistoria", "formularioId"').eq('agenteUid', uid).order('dataVistoria', { ascending: false }).limit(5),
        // Devolvidas = vistorias do agente cuja revisão de qualidade mais recente foi devolvida.
        supabase.from('revisoes_qe').select('vistoria_id, ciclo, status, vistorias!inner("agenteUid", endereco)').eq('vistorias.agenteUid', uid),
      ]);
      let returned: number | null = null;
      let returnedSample: { id: string; endereco: string | null } | null = null;
      if (!qeRes.error && Array.isArray(qeRes.data)) {
        const ultima = new Map<string, { ciclo: number; status: string; endereco: string | null }>();
        for (const row of qeRes.data as { vistoria_id: string; ciclo: number; status: string; vistorias?: { endereco?: string | null } | null }[]) {
          const atual = ultima.get(row.vistoria_id);
          if (!atual || row.ciclo > atual.ciclo) ultima.set(row.vistoria_id, { ciclo: row.ciclo, status: row.status, endereco: row.vistorias?.endereco ?? null });
        }
        const devolvidas = [...ultima.entries()].filter(([, item]) => item.status === 'devolvida');
        returned = devolvidas.length;
        returnedSample = devolvidas.length === 1 ? { id: devolvidas[0][0], endereco: devolvidas[0][1].endereco } : null;
      }
      setMetrics({ today: countToday || 0, weekHighRisk: countWeek || 0, returned, returnedSample });
      setRecentes(recentRes.error ? [] : (recentRes.data ?? []) as typeof recentes);
      cacheTimestamp.current = Date.now();
    } catch (error) {
      logger.error('system', 'Erro ao carregar métricas', { erro: String(error) });
      setMetricsError('Não foi possível carregar os indicadores.');
    } finally {
      setMetricsLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (isTrainingActive) {
      router.replace('/(panel)/treinamento');
      return;
    }
    if (!profile) return;
    if (profile.role === 'master_admin') { router.replace('/(panel)/master'); return; }
    if (isInternalMobileRole(profile.role)) { router.replace('/(panel)/internal'); return; }
    if (profile.role === 'admin') { router.replace('/(panel)/admin'); return; }
    if (profile.role === 'supervisor') { router.replace('/(panel)/supervisor'); return; }
    setPendingAppointments(countAgendamentosPendentesAgente(profile.uid));
    try {
      const hoje = new Date().toDateString();
      setAgendaHoje(getAgendamentosByAgente(profile.uid, profile.municipio)
        .filter(item => item.status === 'pendente' && new Date(item.data_agendada).toDateString() === hoje)
        .slice(0, 5));
    } catch { setAgendaHoje([]); }
    verificarLaudosExpirando().catch(() => null);
    if (Date.now() - cacheTimestamp.current >= 60_000 && isOnlineReal) fetchMetrics(profile.uid);
    buscarLayoutDashboard('agent').then(setLayout).catch(() => null);
  }, [fetchMetrics, isOnlineReal, isTrainingActive, profile]);

  const onRefresh = useCallback(() => {
    if (!profile) return;
    setRefreshing(true);
    cacheTimestamp.current = 0;
    fetchMetrics(profile.uid);
  }, [fetchMetrics, profile]);

  const updatePendingSync = useCallback(() => {
    if (!profile?.uid) return;
    try {
      const minhas = getVistoriasNaoSincronizadas().filter((vistoria) => vistoria.agente_uid === profile.uid);
      setPendingSync(minhas.length);
      setFilaLocal(minhas);
    } catch (error) {
      logger.warn('sync', 'Não foi possível verificar a fila local', { erro: String(error) });
    }
  }, [profile?.uid]);

  useFocusEffect(useCallback(() => {
    updatePendingSync();
  }, [updatePendingSync]));

  const syncNow = useCallback(async () => {
    if (!isOnlineReal || syncing) return;
    setSyncing(true);
    try {
      await syncPendentes();
      updatePendingSync();
      if (profile?.uid) await fetchMetrics(profile.uid);
    } finally {
      setSyncing(false);
    }
  }, [fetchMetrics, isOnlineReal, profile?.uid, syncing, updatePendingSync]);

  const tentarEnviar = async () => {
    if (!isOnlineReal) {
      Alert.alert('Sem conexão', 'As vistorias continuam guardadas no aparelho e são enviadas sozinhas quando o sinal voltar.');
      return;
    }
    await syncNow();
  };

  if (authLoading || isTrainingActive) {
    return (
      <View style={[styles.loading, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  const access = resolveMobileOrganizationAccess(profile, subscriptionContext);
  const individualAccount = access.kind === 'individual';
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
  const metricsVisible = layout.some(w => w.visivel && w.widget === 'metricas_turno');

  const syncCard = (
    <InsetGroup key="sync" style={styles.group}>
      <View style={styles.syncRow}>
        <IconTile icon={pendingSync > 0 ? 'upload-cloud' : 'refresh-cw'} color={pendingSync > 0 ? 'orange' : 'green'} />
        <View style={styles.syncCopy}>
          <Text style={[TextStyles.body, { color: theme.text }]}>{pendingSync > 0 ? 'Para sincronizar' : 'Sincronizado'}</Text>
          <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>
            {pendingSync > 0
              ? `${pendingSync} ${plural(pendingSync, 'vistoria na fila', 'vistorias na fila')}${isOnlineReal ? '' : ' · envia ao conectar'}`
              : 'Nenhuma vistoria na fila'}
          </Text>
        </View>
        {syncing ? (
          <ActivityIndicator size="small" color={theme.primary} accessibilityLabel="Enviando" />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sincronizar"
            accessibilityHint={isOnlineReal ? 'Envia as vistorias pendentes' : 'Disponível quando a conexão voltar'}
            accessibilityState={{ disabled: !isOnlineReal }}
            disabled={!isOnlineReal}
            onPress={() => void syncNow()}
            hitSlop={8}
            style={styles.syncAction}
          >
            <Text style={[TextStyles.body, { color: isOnlineReal ? theme.primaryText : theme.textTertiary }]}>Sincronizar</Text>
          </Pressable>
        )}
      </View>
    </InsetGroup>
  );

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottomPadding + Spacing[4] }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.primary} />}
        showsVerticalScrollIndicator={false}
      >
        <LargeTitle
          style={styles.largeTitle}
          title="Início"
          subtitle={dateLabel}
          trailing={(
            <View style={styles.headerActions}>
              <Pressable
                onPress={() => router.push('/(panel)/inspecoes/dados-iniciais')}
                style={styles.headerButton}
                accessibilityRole="button"
                accessibilityLabel="Nova vistoria"
              >
                <Feather name="plus" size={26} color={theme.primary} />
              </Pressable>
              <Pressable
                onPress={() => router.push('/(panel)/perfil')}
                style={styles.headerButton}
                accessibilityRole="button"
                accessibilityLabel={individualAccount ? 'Abrir perfil da conta profissional' : 'Abrir perfil'}
              >
                <View style={[styles.avatar, { backgroundColor: tcTile.indigo }]}>
                  <Text style={styles.avatarText} maxFontSizeMultiplier={1.2}>{iniciais(profile?.name)}</Text>
                </View>
              </Pressable>
            </View>
          )}
        />

        {!isConnected ? (
          <StateBanner
            title="Sem conexão"
            description={pendingSync > 0
              ? `${pendingSync} ${plural(pendingSync, 'vistoria guardada', 'vistorias guardadas')} neste aparelho`
              : 'Pode continuar trabalhando. As vistorias ficam guardadas neste aparelho.'}
            variant="warning"
          />
        ) : null}

        <AppUpdateBanner />

        {/* Sem sinal e com vistorias guardadas: a fila do aparelho, como na prancha Offline. */}
        {/* Sem sinal com fila: "Nova vistoria" vem antes da fila, como na prancha Offline. */}
        {!isConnected && filaLocal.length > 0 ? (
          <InsetGroup style={styles.group}>
            <InsetRow
              title="Nova vistoria"
              subtitle="Funciona sem sinal"
              leading={<IconTile icon="plus" color="blue" />}
              onPress={() => router.push('/(panel)/inspecoes/dados-iniciais')}
            />
          </InsetGroup>
        ) : null}

        {!isConnected && filaLocal.length > 0 ? (
          <View>
            <View style={styles.filaTopo}>
              <Text accessibilityRole="header" style={[TextStyles.title3, styles.sectionTitle, { color: theme.text }]}>Fila de envio</Text>
              <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>
                {`${filaLocal.length} ${plural(filaLocal.length, 'guardada', 'guardadas')}`}
              </Text>
            </View>
            <InsetGroup
              separatorInset={64}
              style={styles.group}
              footer="Pode continuar trabalhando. Vistorias e fotos ficam guardadas no aparelho e são enviadas sozinhas quando o sinal voltar."
            >
              {filaLocal.map((vistoria) => {
                const codigo = /^r[1-4]$/i.test(vistoria.nivel_risco || '') ? vistoria.nivel_risco.toUpperCase() as RiskCode : null;
                const fotos = contarFotos(vistoria);
                const endereco = descreverEndereco(vistoria.endereco_rua, vistoria.endereco_numero, null, referenciaDoLocal(vistoria.respostas_json)) || 'Endereço não informado';
                return (
                  <InsetRow
                    key={vistoria.id}
                    title={endereco}
                    subtitle={[horaCurta(vistoria.criado_em || vistoria.data_vistoria), fotos ? `${fotos} ${plural(fotos, 'foto', 'fotos')}` : null].filter(Boolean).join(' · ')}
                    leading={codigo ? <RiskBadge code={codigo} /> : <IconTile icon="clipboard" color="gray" size={36} />}
                    trailing={<Badge label="Guardada" variant="warning" size="sm" />}
                    chevron={false}
                  />
                );
              })}
              <InsetRow
                title={syncing ? 'Enviando…' : 'Tentar enviar agora'}
                tone="action"
                chevron={false}
                disabled={syncing}
                onPress={() => void tentarEnviar()}
                accessibilityHint="Tenta enviar as vistorias guardadas"
              />
            </InsetGroup>
          </View>
        ) : null}

        <BillingBanner />

        {access.requiresOrganizationLink ? (
          <StateBanner
            variant="warning"
            title="Vínculo municipal pendente"
            description="Seu acesso precisa ser vinculado a uma organização pelo painel web para receber avisos e compartilhar informações municipais."
          />
        ) : null}

        {!metricsVisible ? syncCard : null}

        {layout.filter(w => w.visivel).map(item => {
          switch (item.widget) {
            case 'metricas_turno':
              return (
                <View key={item.widget} style={styles.stack}>
                  {metricsError ? <ErrorState message={metricsError} onRetry={onRefresh} /> : (
                    <View style={styles.metricGrid} accessibilityLabel={individualAccount ? 'Sua atividade' : 'Seu turno'}>
                      <MetricCard
                        icon="clipboard"
                        label="Hoje"
                        value={metricsLoading ? '—' : metrics.today}
                        unit={metricsLoading ? undefined : plural(metrics.today, 'vistoria', 'vistorias')}
                        detail={agendaHoje.length ? `${agendaHoje.length} na agenda` : 'Nada na agenda'}
                        tone="primary"
                        style={styles.metricHalf}
                      />
                      <MetricCard
                        icon="upload-cloud"
                        label="Para enviar"
                        value={pendingSync}
                        unit="na fila"
                        detail={pendingSync > 0 ? 'Envia ao conectar' : 'Tudo enviado'}
                        tone={pendingSync > 0 ? 'warning' : 'success'}
                        style={styles.metricHalf}
                      />
                      {metrics.returned !== null ? (
                        <MetricCard
                          icon="corner-up-left"
                          label="Devolvidas"
                          value={metricsLoading ? '—' : metrics.returned}
                          unit="pelo QE"
                          detail={metrics.returnedSample?.endereco || (metrics.returned > 0 ? 'Para corrigir' : 'Nenhuma para corrigir')}
                          tone={metrics.returned > 0 ? 'danger' : 'success'}
                          onPress={metrics.returnedSample ? () => router.push(`/(panel)/inspecoes/${metrics.returnedSample!.id}`) : undefined}
                          style={styles.metricHalf}
                        />
                      ) : null}
                      <MetricCard
                        icon="alert-triangle"
                        label="Semana"
                        value={metricsLoading ? '—' : metrics.weekHighRisk}
                        unit="R3–R4"
                        detail="Risco alto ou muito alto"
                        // Soma R3 e R4: roxo, como na prancha, e não a cor de um nível só.
                        tone="purple"
                        style={styles.metricHalf}
                      />
                    </View>
                  )}
                  {syncCard}
                </View>
              );

            case 'alertas_risco':
              return <AlertasRiscoWidget key={item.widget} agenteUid={profile?.uid} />;

            case 'qe_pendencias':
              return <QePendenciasWidget key={item.widget} />;

            case 'acao_principal':
              if (!isConnected && filaLocal.length > 0) return null; // já está acima da fila
              return (
                <InsetGroup key={item.widget} header="Coleta" separatorInset={58} style={styles.group}>
                  <InsetRow
                    title="Nova vistoria"
                    subtitle="Funciona sem sinal"
                    leading={<IconTile icon="plus" color="blue" />}
                    onPress={() => router.push('/(panel)/inspecoes/dados-iniciais')}
                  />
                </InsetGroup>
              );

            // "Acesso rápido" repetia a barra de abas; o bloco agora mostra a agenda de hoje e as vistorias recentes.
            case 'acesso_rapido':
              return (
                <View key={item.widget} style={styles.stack}>
                  <View>
                    <View style={styles.sectionBar}>
                      <Text accessibilityRole="header" style={[TextStyles.title3, { color: theme.text }]}>Agenda de hoje</Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={pendingAppointments > 0 ? `Ver toda a agenda, ${pendingAppointments} pendentes` : 'Ver toda a agenda'}
                        onPress={() => router.push('/(panel)/agendamentos')}
                        hitSlop={8}
                        style={styles.sectionAction}
                      >
                        <Text style={[TextStyles.body, { color: theme.primaryText }]}>Ver tudo</Text>
                      </Pressable>
                    </View>
                    <InsetGroup separatorInset={78} style={styles.group}>
                      {agendaHoje.length ? agendaHoje.map(ag => (
                        <InsetRow
                          key={ag.id}
                          title={ag.titulo}
                          subtitle={ag.endereco || undefined}
                          leading={(
                            <Text style={[styles.hour, TabularNums, { color: theme.text }]} maxFontSizeMultiplier={1.3}>
                              {new Date(ag.data_agendada).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                            </Text>
                          )}
                          onPress={() => router.push(`/(panel)/agendamentos/${ag.id}` as any)}
                        />
                      )) : (
                        <InsetRow title="Nada agendado para hoje" leading={<IconTile icon="calendar" color="gray" />} />
                      )}
                    </InsetGroup>
                  </View>
                  {recentes.length ? (
                    <View>
                      <Text accessibilityRole="header" style={[TextStyles.title3, styles.sectionTitle, { color: theme.text }]}>Recentes</Text>
                      <InsetGroup separatorInset={64} style={styles.group} footer="Toque numa vistoria para ver os detalhes.">
                        {recentes.map(v => {
                          const arvore = v.formularioId === 'avaliacao_arvore_cbmmg_v1';
                          const codigo = !arvore && /^r[1-4]$/i.test(v.nivelRisco || '') ? String(v.nivelRisco).toUpperCase() as RiskCode : null;
                          return (
                            <InsetRow
                              key={v.id}
                              title={v.endereco || 'Endereço não informado'}
                              subtitle={[codigo ? RISK_LABELS[codigo] : null, tempoRelativo(v.dataVistoria)].filter(Boolean).join(' · ')}
                              leading={codigo ? <RiskBadge code={codigo} /> : <IconTile icon={arvore ? 'feather' : 'clipboard'} color={arvore ? 'green' : 'gray'} size={36} />}
                              onPress={() => router.push(`/(panel)/inspecoes/${v.id}`)}
                            />
                          );
                        })}
                      </InsetGroup>
                    </View>
                  ) : null}
                </View>
              );

            default:
              return null;
          }
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

/** Duas iniciais do nome (prancha: "AS"), como no Mais e no Perfil. */
function iniciais(nome?: string | null): string {
  const partes = (nome ?? '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  return ((partes[0][0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
}

const styles = StyleSheet.create({
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  avatarText: { ...TextStyles.footnote, fontWeight: FontWeight.bold, color: '#FFFFFF' },
  largeTitle: { paddingHorizontal: 0 },
  stack: { gap: Spacing[5] },
  group: { marginHorizontal: 0 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  safeArea: { flex: 1 },
  content: { paddingHorizontal: Spacing[4], gap: Spacing[6] },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing[3] },
  metricHalf: { width: '48%', flexGrow: 1, minHeight: 96 },
  syncRow: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16, paddingRight: 12, paddingVertical: 10 },
  syncCopy: { flex: 1, minWidth: 0 },
  syncAction: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  sectionBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing[1], marginBottom: Spacing[2] },
  sectionAction: { minHeight: 44, justifyContent: 'center' },
  sectionTitle: { paddingHorizontal: Spacing[1], marginBottom: Spacing[2] },
  filaTopo: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingRight: Spacing[1] },
  hour: { ...TextStyles.title3, minWidth: 56 },
});
