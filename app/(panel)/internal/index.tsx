import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../../context/AuthContext';
import { useConnectivity } from '../../../context/ConnectivityContext';
import { useTheme } from '../../../context/ThemeContext';
import { AppUpdateBanner } from '../../../components/update/AppUpdateBanner';
import { IconTile, InsetGroup, InsetRow, LargeTitle, MetricCard, StateBanner, badgeText } from '../../../components/ui';
import { tcTile, type TcTileColor } from '../../../constants/tokens';
import { FontWeight, TextStyles } from '../../../constants/Typography';
import { HitSlop, Spacing } from '../../../constants/Spacing';
import { supabase } from '../../../utils/supabase';
import { logger } from '../../../utils/logger';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { useNotifications } from '../../../context/NotificationContext';
import { getMobileFieldOperations } from '../../../services/MobileAccessService';
import { useOwnerExperience } from '../../../context/OwnerExperienceContext';

interface InternalMetric {
  key: string;
  label: string;
  value: number;
}

interface InternalAttention {
  label: string;
  detail: string | null;
}

const ROLE_PRESENTATION = {
  owner: { label: 'Proprietário TCS', title: 'Visão executiva', desc: 'Acompanhe a operação sem misturar sua conta com uma prefeitura.' },
  developer: { label: 'Desenvolvimento', title: 'Saúde técnica', desc: 'Indicadores técnicos liberados pelo seu perfil.' },
  support: { label: 'Suporte TCS', title: 'Atendimento e operação', desc: 'Indicadores de atendimento liberados pelo seu perfil.' },
  auditor: { label: 'Auditoria TCS', title: 'Acompanhamento', desc: 'Indicadores liberados pelo seu perfil, somente leitura.' },
} as const;

function parseMetrics(value: unknown): InternalMetric[] {
  if (!value || typeof value !== 'object') return [];
  const metrics = (value as { metrics?: unknown }).metrics;
  if (!Array.isArray(metrics)) return [];
  return metrics
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => ({
      key: typeof item.key === 'string' ? item.key : 'indicator',
      label: typeof item.label === 'string' ? item.label : 'Indicador',
      value: typeof item.value === 'number' ? item.value : 0,
    }))
    .slice(0, 6);
}

function parseAttention(value: unknown): InternalAttention[] {
  if (!value || typeof value !== 'object') return [];
  const attention = (value as { attention?: unknown }).attention;
  if (!Array.isArray(attention)) return [];
  return attention
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => ({
      label: typeof item.label === 'string' ? item.label : 'Acompanhamento necessário',
      detail: typeof item.detail === 'string' ? item.detail : null,
    }))
    .slice(0, 4);
}

export default function InternalDashboardScreen() {
  const { theme } = useTheme();
  const { profile } = useAuth();
  const { mode: ownerMode, error: ownerModeError } = useOwnerExperience();
  const { isOnlineReal } = useConnectivity();
  const bottomPadding = useBottomTabPadding();
  const { badgeCount } = useNotifications();
  const [metrics, setMetrics] = useState<InternalMetric[]>([]);
  const [attention, setAttention] = useState<InternalAttention[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [atualizadoEm, setAtualizadoEm] = useState('');

  const permissions = useMemo(() => new Set(profile?.permissions ?? []), [profile?.permissions]);
  const presentation = profile?.role === 'support'
    && (permissions.has('commercial.read') || permissions.has('commercial.write'))
    ? {
        label: 'Comercial TCS',
        title: 'Carteira e assinaturas',
        desc: 'Indicadores comerciais liberados pelo seu perfil.',
      }
    : profile && profile.role in ROLE_PRESENTATION
      ? ROLE_PRESENTATION[profile.role as keyof typeof ROLE_PRESENTATION]
      : ROLE_PRESENTATION.support;
  const canLoadDashboard = permissions.has('dashboard.executive.read')
    || permissions.has('dashboard.technical.read');

  const load = useCallback(async (refresh = false) => {
    if (!profile) return;
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    if (!isOnlineReal) {
      setError('Conecte-se à internet para atualizar os indicadores internos.');
      setLoading(false);
      setRefreshing(false);
      return;
    }

    if (!canLoadDashboard) {
      setMetrics([]);
      setAttention([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      const { data, error: dashboardError } = await supabase.rpc('get_internal_dashboard');
      if (dashboardError) throw dashboardError;
      setMetrics(parseMetrics(data));
      setAttention(parseAttention(data));
      setAtualizadoEm(new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
    } catch (cause) {
      logger.warn('system', 'Não foi possível carregar o painel interno mobile', { erro: String(cause) });
      setError('Os indicadores internos não puderam ser atualizados agora.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [canLoadDashboard, isOnlineReal, profile]);

  useFocusEffect(useCallback(() => {
    void load();
  }, [load]));

  const fieldOperations = new Set(
    profile?.role === 'owner'
      ? ownerMode === 'operate' ? ['new-inspection', 'inspections', 'tactical-map'] : []
      : getMobileFieldOperations(profile?.permissions),
  );

  const operando = profile?.role === 'owner' && ownerMode === 'operate';
  const atalhos: { title: string; subtitle: string; icon: React.ComponentProps<typeof Feather>['name']; color: TcTileColor; onPress: () => void }[] = [
    ...(operando ? [
      { title: 'Administrar TCS', subtitle: 'Contas, equipe e decisões', icon: 'briefcase' as const, color: 'graphite' as TcTileColor, onPress: () => router.push('/(panel)/internal/administracao') },
      { title: 'Qualidade', subtitle: 'Revisar vistorias', icon: 'check-square' as const, color: 'teal' as TcTileColor, onPress: () => router.push('/(panel)/qe') },
      { title: 'Vistorias', subtitle: 'Protocolos, fotos e laudos', icon: 'file-text' as const, color: 'blue' as TcTileColor, onPress: () => router.push('/(panel)/inspecoes') },
      { title: 'Equipe interna', subtitle: 'Membros e permissões', icon: 'users' as const, color: 'orange' as TcTileColor, onPress: () => router.push('/(panel)/internal/equipe') },
      { title: 'Tokens de acesso', subtitle: 'Convites e validade', icon: 'key' as const, color: 'indigo' as TcTileColor, onPress: () => router.push('/(panel)/internal/tokens') },
    ] : []),
    ...(fieldOperations.has('new-inspection') ? [
      { title: 'Nova vistoria', subtitle: 'Iniciar coleta técnica', icon: 'plus' as const, color: 'green' as TcTileColor, onPress: () => router.push('/(panel)/inspecoes/dados-iniciais') },
    ] : []),
    ...(['owner', 'support', 'developer'].includes(profile?.role ?? '') ? [
      { title: 'Vistoria de teste', subtitle: 'Pratique neste aparelho · não entra na base', icon: 'list' as const, color: 'gray' as TcTileColor, onPress: () => router.push({ pathname: '/(panel)/inspecoes/selecao-formulario', params: { teste: '1' } }) },
    ] : []),
    ...(profile?.role === 'owner' ? [
      { title: 'Modo do proprietário', subtitle: ownerModeError || (ownerMode === 'operate' ? 'Atual: administrar e operar' : 'Atual: acompanhar'), icon: 'sliders' as const, color: 'purple' as TcTileColor, onPress: () => router.push('/(panel)/internal/modo') },
    ] : []),
    { title: 'Minha conta', subtitle: 'Acesso e segurança', icon: 'user' as const, color: 'gray' as TcTileColor, onPress: () => router.push('/(panel)/perfil') },
  ];
  const iniciais = (() => {
    const partes = (profile?.name ?? '').trim().split(/\s+/).filter(Boolean);
    if (!partes.length) return '?';
    return ((partes[0][0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toLocaleUpperCase('pt-BR');
  })();

  const dataHoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const webNota = 'Ativação de módulos, permissões, planos e ações administrativas são feitas somente pelo painel web.';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottomPadding + Spacing[4] }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={theme.primary} />}
        showsVerticalScrollIndicator={false}
      >
        <LargeTitle
          title="Início"
          subtitle={`${presentation.label} · ${dataHoje.charAt(0).toUpperCase()}${dataHoje.slice(1)}`}
          trailing={(
            <View style={styles.headerActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={badgeCount > 0 ? `Avisos, ${badgeText(badgeCount)} não lidos` : 'Avisos'}
                onPress={() => router.push('/(panel)/avisos')}
                hitSlop={HitSlop}
                style={styles.iconBtn}
              >
                <Feather name="bell" size={22} color={theme.primaryText} />
                {badgeCount > 0 ? (
                  <View style={[styles.bellBadge, { backgroundColor: theme.error }]}>
                    <Text style={[styles.bellBadgeText, { color: theme.onError }]} maxFontSizeMultiplier={1}>{badgeText(badgeCount)}</Text>
                  </View>
                ) : null}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Abrir perfil${profile?.name ? ` de ${profile.name}` : ''}`}
                onPress={() => router.push('/(panel)/perfil')}
                hitSlop={HitSlop}
                style={styles.iconBtn}
              >
                <View style={[styles.avatar, { backgroundColor: tcTile.indigo }]}>
                  <Text style={styles.avatarText} maxFontSizeMultiplier={1.2}>{iniciais}</Text>
                </View>
              </Pressable>
            </View>
          )}
        />

        {!isOnlineReal ? (
          <View style={styles.padded}>
            <StateBanner variant="warning" title="Sem conexão" description="O painel interno será atualizado quando a internet retornar." />
          </View>
        ) : null}

        <AppUpdateBanner style={styles.padded} />

        {error && isOnlineReal ? (
          <View style={styles.padded}>
            <StateBanner variant="warning" title="Atualização indisponível" description={error} actionLabel="Tentar" onAction={() => void load(true)} />
          </View>
        ) : null}

        <View style={styles.padded}>
          <View style={styles.secaoTopo}>
            <Text accessibilityRole="header" style={[TextStyles.title3, { color: theme.text }]}>{presentation.title}</Text>
            {atualizadoEm && metrics.length ? (
              <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>{`Atualizado ${atualizadoEm}`}</Text>
            ) : null}
          </View>
          <Text style={[TextStyles.subhead, styles.desc, { color: theme.textSecondary }]}>{presentation.desc}</Text>
          {loading ? (
            <ActivityIndicator size="small" color={theme.primary} style={styles.loading} />
          ) : metrics.length ? (
            <View style={styles.metricGrid}>
              {metrics.map((metric, index) => (
                <MetricCard
                  key={`${metric.key}-${index}`}
                  value={metric.value.toLocaleString('pt-BR')}
                  label={metric.label}
                  tone="neutral"
                  style={styles.metricCard}
                />
              ))}
            </View>
          ) : !error ? (
            <StateBanner
              variant="info"
              title="Acesso delimitado"
              description="Sua conta não possui indicadores globais. A gestão completa permanece no painel web, conforme suas permissões."
            />
          ) : null}
        </View>

        {attention.length ? (
          <View>
            <View style={[styles.secaoTopo, styles.padded]}>
              <Text accessibilityRole="header" style={[TextStyles.title3, { color: theme.text }]}>Exige atenção</Text>
              <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>{`${attention.length} · informado pelo servidor`}</Text>
            </View>
            <InsetGroup separatorInset={58} style={styles.grupoColado}>
              {attention.map((item, index) => (
                <InsetRow
                  key={`${item.label}-${index}`}
                  title={item.label}
                  subtitle={item.detail || undefined}
                  leading={<IconTile icon="alert-triangle" color="orange" />}
                />
              ))}
            </InsetGroup>
          </View>
        ) : null}

        <View>
          <View style={[styles.secaoTopo, styles.padded]}>
            <Text accessibilityRole="header" style={[TextStyles.title3, { color: theme.text }]}>Acesso rápido</Text>
            <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>{`${atalhos.length} ${atalhos.length === 1 ? 'ferramenta' : 'ferramentas'}`}</Text>
          </View>
          <InsetGroup
            separatorInset={58}
            style={styles.grupoColado}
            footer={operando ? undefined : webNota}
          >
            {atalhos.map(atalho => (
              <InsetRow
                key={atalho.title}
                title={atalho.title}
                subtitle={atalho.subtitle}
                leading={<IconTile icon={atalho.icon} color={atalho.color} />}
                onPress={atalho.onPress}
              />
            ))}
          </InsetGroup>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  padded: { paddingHorizontal: 16 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 4, marginRight: 12 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  avatarText: { ...TextStyles.footnote, fontWeight: FontWeight.bold, color: '#FFFFFF' },
  bellBadge: { position: 'absolute', top: 2, right: 0, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  bellBadgeText: { fontSize: 11, fontWeight: FontWeight.semibold },
  content: { gap: 28 },
  secaoTopo: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, paddingHorizontal: 4 },
  desc: { marginHorizontal: 4, marginTop: 2, marginBottom: 10 },
  grupoColado: { marginTop: 8 },
  loading: { marginVertical: Spacing[5] },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  metricCard: { width: '47%', flexGrow: 1, minWidth: 140 },
});
