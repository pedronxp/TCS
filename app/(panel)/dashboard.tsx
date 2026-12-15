import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { countAgendamentosPendentesAgente, getAgendamentosByAgente, getVistoriasNaoSincronizadas } from '../../utils/database';
import type { AgendamentoLocal } from '../../types/agendamento';
import { tempoRelativo } from '../../utils/htmlUtils';
import { verificarLaudosExpirando } from '../../utils/laudoExpiracaoNotif';
import { supabase } from '../../utils/supabase';
import { logger } from '../../utils/logger';
import { isInternalMobileRole } from '../../services/AppProfileService';
import { resolveMobileOrganizationAccess } from '../../services/MobileAccessService';
import { syncPendentes } from '../../services/SyncService';
import { resolveInstitutionalIdentity } from '../../utils/institutionalIdentity';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useConnectivity } from '../../context/ConnectivityContext';
import { useTraining } from '../../context/TrainingContext';
import { useSubscription } from '../../context/SubscriptionContext';
import { DashboardGuide } from '../../components/DashboardGuide';
import BillingBanner from '../../components/billing/BillingBanner';
import { AlertasRiscoWidget, QePendenciasWidget } from '../../components/dashboard/widgets';
import { buscarLayoutDashboard, DEFAULT_LAYOUTS, LayoutItem } from '../../utils/dashboardLayout';
import { ErrorState, IconTile, InsetGroup, InsetRow, LargeTitle, MetricCard, RISK_LABELS, RiskBadge, SectionHeader, StateBanner, badgeText, type RiskCode } from '../../components/ui';
import { useBottomTabPadding } from '../../utils/useBottomTabPadding';
import { FontWeight, TextStyles } from '../../constants/Typography';
import { Spacing } from '../../constants/Spacing';

const WEEKDAYS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export default function DashboardScreen() {
  const { theme } = useTheme();
  const bottomPadding = useBottomTabPadding();
  const { profile, loading: authLoading } = useAuth();
  const { isTrainingActive } = useTraining();
  const { isConnected, isOnlineReal } = useConnectivity();
  const { context: subscriptionContext } = useSubscription();
  const [metrics, setMetrics] = useState<{ today: number; weekHighRisk: number; returned: number | null }>({ today: 0, weekHighRisk: 0, returned: null });
  const [recentes, setRecentes] = useState<{ id: string; endereco: string | null; nivelRisco: string | null; dataVistoria: string; formularioId: string | null }[]>([]);
  const [agendaHoje, setAgendaHoje] = useState<AgendamentoLocal[]>([]);
  const [metricsLoading, setMetricsLoading] = useState(true);
  const [metricsError, setMetricsError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [pendingAppointments, setPendingAppointments] = useState(0);
  const [pendingSync, setPendingSync] = useState(0);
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
        supabase.from('revisoes_qe').select('vistoria_id, ciclo, status, vistorias!inner("agenteUid")').eq('vistorias.agenteUid', uid),
      ]);
      let returned: number | null = null;
      if (!qeRes.error && Array.isArray(qeRes.data)) {
        const ultima = new Map<string, { ciclo: number; status: string }>();
        for (const row of qeRes.data as { vistoria_id: string; ciclo: number; status: string }[]) {
          const atual = ultima.get(row.vistoria_id);
          if (!atual || row.ciclo > atual.ciclo) ultima.set(row.vistoria_id, { ciclo: row.ciclo, status: row.status });
        }
        returned = [...ultima.values()].filter(item => item.status === 'devolvida').length;
      }
      setMetrics({ today: countToday || 0, weekHighRisk: countWeek || 0, returned });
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
      setPendingSync(getVistoriasNaoSincronizadas()
        .filter((vistoria) => vistoria.agente_uid === profile.uid).length);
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

  if (authLoading || isTrainingActive) {
    return (
      <View style={[styles.loading, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  const firstName = profile?.name?.split(' ')[0] ?? 'Agente';
  const initial = firstName[0]?.toUpperCase() ?? '?';
  const institutionalIdentity = resolveInstitutionalIdentity(subscriptionContext);
  const organizationLabel = institutionalIdentity?.organizationName || profile?.municipio || null;
  const access = resolveMobileOrganizationAccess(profile, subscriptionContext);
  const individualAccount = access.kind === 'individual';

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
          subtitle={[dateLabel, organizationLabel, individualAccount ? 'Conta profissional' : 'Agente'].filter(Boolean).join(' · ')}
          trailing={(
            <View style={styles.headerActions}>
              <DashboardGuide role="agent" />
              <Pressable
                onPress={() => router.push('/(panel)/agendamentos')}
                style={styles.headerButton}
                accessibilityRole="button"
                accessibilityLabel="Abrir agenda"
              >
                <Feather name="calendar" size={22} color={theme.primary} />
                {pendingAppointments > 0 ? (
                  <View style={[styles.notification, { backgroundColor: theme.error }]}>
                    <Text style={[styles.notificationText, { color: theme.onError }]} maxFontSizeMultiplier={1}>{badgeText(pendingAppointments)}</Text>
                  </View>
                ) : null}
              </Pressable>
              <Pressable
                onPress={() => router.push('/(panel)/perfil')}
                style={styles.headerButton}
                accessibilityRole="button"
                accessibilityLabel="Abrir perfil"
              >
                <View style={[styles.avatar, { backgroundColor: theme.primary }]}>
                  <Text style={[styles.avatarText, { color: theme.onPrimary }]}>{initial}</Text>
                </View>
              </Pressable>
            </View>
          )}
        />

        {!isConnected ? (
          <StateBanner title="Modo offline ativo" description="Você pode criar vistorias normalmente. A sincronização retorna com a conexão." variant="warning" />
        ) : null}

        <BillingBanner />

        {access.requiresOrganizationLink ? (
          <StateBanner
            variant="warning"
            title="Vínculo municipal pendente"
            description="Seu acesso precisa ser vinculado a uma organização pelo painel web para receber avisos e compartilhar informações municipais."
          />
        ) : null}

        <InsetGroup separatorInset={58} style={styles.group}>
          <InsetRow
            title={pendingSync > 0 ? `${pendingSync} vistoria${pendingSync === 1 ? '' : 's'} para enviar` : 'Tudo sincronizado'}
            subtitle={pendingSync > 0
              ? (isOnlineReal ? 'Toque para enviar agora.' : 'Ficam guardadas no aparelho até a conexão voltar.')
              : 'Nenhuma vistoria esperando envio neste aparelho.'}
            leading={<IconTile icon={pendingSync > 0 ? 'upload-cloud' : 'check-circle'} color={pendingSync > 0 ? 'orange' : 'green'} />}
            value={syncing ? 'Enviando…' : undefined}
            onPress={pendingSync > 0 && isOnlineReal && !syncing ? () => void syncNow() : undefined}
            chevron={false}
            accessibilityHint={pendingSync > 0 && isOnlineReal ? 'Envia as vistorias pendentes' : undefined}
          />
        </InsetGroup>

        {layout.filter(w => w.visivel).map(item => {
          switch (item.widget) {
            case 'metricas_turno':
              return (
                <View key={item.widget}>
                  <SectionHeader
                    title={individualAccount ? 'Sua atividade' : 'Seu turno'}
                    subtitle={individualAccount ? 'Resumo das suas vistorias profissionais' : 'Resumo da atividade de hoje'}
                  />
                  {metricsError ? <ErrorState message={metricsError} onRetry={onRefresh} /> : (
                    <View style={styles.metricGrid}>
                      <MetricCard value={metricsLoading ? '—' : metrics.today} label="Hoje" detail="Vistorias registradas" tone="primary" style={styles.metricHalf} />
                      <MetricCard value={pendingSync} label="Para enviar" detail="Neste aparelho" tone={pendingSync > 0 ? 'warning' : 'success'} style={styles.metricHalf} />
                      {metrics.returned !== null ? (
                        <MetricCard value={metricsLoading ? '—' : metrics.returned} label="Devolvidas" detail="Pela qualidade" tone={metrics.returned > 0 ? 'warning' : 'success'} style={styles.metricHalf} />
                      ) : null}
                      <MetricCard value={metricsLoading ? '—' : metrics.weekHighRisk} label="Semana R3–R4" detail="Últimos 7 dias" tone="danger" style={styles.metricHalf} />
                    </View>
                  )}
                </View>
              );

            case 'alertas_risco':
              return <AlertasRiscoWidget key={item.widget} agenteUid={profile?.uid} />;

            case 'qe_pendencias':
              return <QePendenciasWidget key={item.widget} />;

            case 'acao_principal':
              return (
                <InsetGroup key={item.widget} header="Coleta" separatorInset={58} style={styles.group}>
                  <InsetRow
                    title="Nova vistoria"
                    subtitle="Funciona sem sinal"
                    leading={<IconTile icon="plus" color="blue" />}
                    trailing={(
                      <View style={[styles.pill, { backgroundColor: theme.primarySubtle }]}>
                        <Text style={[styles.pillText, { color: theme.primaryText }]}>Principal</Text>
                      </View>
                    )}
                    onPress={() => router.push('/(panel)/inspecoes/dados-iniciais')}
                  />
                </InsetGroup>
              );

            // "Acesso rápido" repetia a barra de abas; o bloco agora mostra a agenda de hoje e as vistorias recentes.
            case 'acesso_rapido':
              return (
                <View key={item.widget} style={styles.stack}>
                  <InsetGroup header="Agenda de hoje" separatorInset={58} style={styles.group}>
                    {agendaHoje.length ? agendaHoje.map(ag => (
                      <InsetRow
                        key={ag.id}
                        title={ag.titulo}
                        subtitle={[new Date(ag.data_agendada).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }), ag.endereco].filter(Boolean).join(' · ')}
                        leading={<IconTile icon="calendar" color="red" />}
                        onPress={() => router.push(`/(panel)/agendamentos/${ag.id}` as any)}
                      />
                    )) : (
                      <InsetRow title="Nada agendado para hoje" leading={<IconTile icon="calendar" color="gray" />} />
                    )}
                    <InsetRow title="Abrir agenda" tone="action" onPress={() => router.push('/(panel)/agendamentos')} />
                  </InsetGroup>
                  {recentes.length ? (
                    <InsetGroup header="Recentes" separatorInset={64} style={styles.group}>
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

const styles = StyleSheet.create({
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  notificationText: { fontSize: 11, fontWeight: FontWeight.semibold },
  largeTitle: { paddingHorizontal: 0 },
  stack: { gap: Spacing[5] },
  pill: { borderRadius: 999, paddingHorizontal: 10, minHeight: 24, justifyContent: 'center' },
  pillText: { ...TextStyles.footnote, fontWeight: '600' },
  group: { marginHorizontal: 0 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  safeArea: { flex: 1 },
  avatarText: { ...TextStyles.headline },
  notification: { position: 'absolute', top: -4, right: -4, minWidth: 17, height: 17, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  content: { paddingHorizontal: Spacing[5], gap: Spacing[8] },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing[3] },
  metricHalf: { width: '48%', flexGrow: 1, minHeight: 96 },
});
