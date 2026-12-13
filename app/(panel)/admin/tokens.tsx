import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  ActivityIndicator, Alert, Share
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { supabase } from '../../../utils/supabase';
import { logger } from '../../../utils/logger';
import { LoadingState } from '../../../components/ui/LoadingState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { EmptyState } from '../../../components/ui/EmptyState';
import {
  AppHeader, Badge, ConfirmSheet, IconTile, InsetGroup, InsetRow, MetricCard, StateBanner,
} from '../../../components/ui';
import { TabularNums, TextStyles } from '../../../constants/Typography';
import { formatarDataHora } from '../../../utils/htmlUtils';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';

const ROLE_LABELS: Record<string, string> = {
  agent: 'Agente', supervisor: 'Supervisor', admin: 'Administrador',
};

function getTempoRestante(expiresAt: string | null) {
  if (!expiresAt) return { texto: 'Sem prazo', tone: 'success' as const, expirado: false };
  const diff = new Date(expiresAt).getTime() - Date.now();
  if (diff <= 0) return { texto: 'Expirado', tone: 'error' as const, expirado: true };
  const horas = Math.floor(diff / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  const dias = Math.floor(horas / 24);
  let texto = '';
  if (dias > 0) texto = `${dias}d ${horas % 24}h`;
  else if (horas > 0) texto = `${horas}h ${mins}min`;
  else texto = `${mins}min`;
  const tone = diff < 2 * 3600000 ? 'error' as const : diff < 24 * 3600000 ? 'warning' as const : 'success' as const;
  return { texto, tone, expirado: false };
}

export default function TokensScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const { profile } = useAuth();
  const isMasterAdmin = profile?.role === 'master_admin';
  const [loading, setLoading] = useState(true);
  const [tokens, setTokens] = useState<any[]>([]);
  const [adminLimites, setAdminLimites] = useState<Record<string, number>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [cancelando, setCancelando] = useState<string | null>(null);
  const [limpando, setLimpando] = useState(false);
  const [pendingRemoval, setPendingRemoval] = useState<{ lista: any[]; titulo: string } | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [tick, setTick] = useState(0);

  // Atualiza contagem de tempo a cada minuto
  useEffect(() => {
    timerRef.current = setInterval(() => setTick(t => t + 1), 60000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, []);

  const loadTokens = async () => {
    setLoading(true);
    try {
      if (!profile) return;

      let query = supabase
        .from('invite_tokens')
        .select('*')
        .order('criadoEm', { ascending: false });

      if (profile.role === 'master_admin') {
        // Master admin vê todos os tokens
      } else {
        // Admin comum vê SOMENTE os tokens que ELE GEROU + da SUA CIDADE
        query = query
          .eq('criadoPor', profile.uid)
          .eq('municipio', profile.municipio);
      }

      const { data, error: queryError } = await query;

      if (queryError) {
        logger.error('token', 'Erro na query de tokens', { erro: queryError.message });
      }

      // Filtro de segurança client-side (caso RLS não filtre corretamente)
      const tokensSeguro = profile.role === 'master_admin'
        ? (data || [])
        : (data || []).filter(t => t.criadoPor === profile.uid);

      setTokens(tokensSeguro);

      // Para master_admin: buscar limites de cada admin que gerou tokens
      if (profile.role === 'master_admin') {
        const { data: limiteData, error: limiteError } = await supabase.rpc('list_operational_users', {
          p_role: 'admin', p_municipio: null, p_include_unapproved: true, p_offset: 0, p_limit: 500,
        });
        if (limiteError) throw limiteError;
        const mapa: Record<string, number> = {};
        (limiteData || []).forEach((u: any) => { mapa[u.uid] = u.token_limit ?? 20; });
        setAdminLimites(mapa);
      }
      setErro(null);
    } catch (e: any) {
      logger.error('token', 'Erro ao carregar tokens', { erro: String(e) });
      setErro('Não foi possível carregar a lista de tokens. Tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(useCallback(() => { loadTokens(); }, []));

  // Separar por status
  const ativos = tokens.filter(t => {
    if (t.usado) return false;
    if (!t.expiraEm) return true;
    return new Date(t.expiraEm).getTime() > Date.now();
  });
  const expirados = tokens.filter(t => {
    if (t.usado) return false;
    if (!t.expiraEm) return false;
    return new Date(t.expiraEm).getTime() <= Date.now();
  });
  const usados = tokens.filter(t => t.usado === true);

  // Para master_admin: agrupar por admin criador
  const tokensPorAdmin = React.useMemo(() => {
    if (tokens.length === 0) return {};
    const grupos: Record<string, { nome: string; municipio: string; ativos: number; usados: number; expirados: number; limite: number }> = {};
    tokens.forEach(t => {
      const key = t.criadoPor || 'unknown';
      if (!grupos[key]) {
        grupos[key] = {
          nome: t.criadoPorNome || 'Desconhecido',
          municipio: t.municipio || '',
          ativos: 0, usados: 0, expirados: 0,
          limite: adminLimites[key] ?? 20,
        };
      } else {
        // Atualizar limite caso já carregado
        grupos[key].limite = adminLimites[key] ?? grupos[key].limite;
      }
      const isUsado = t.usado === true;
      const isExpirado = !isUsado && t.expiraEm && new Date(t.expiraEm).getTime() <= Date.now();
      if (isUsado) grupos[key].usados++;
      else if (isExpirado) grupos[key].expirados++;
      else grupos[key].ativos++;
    });
    return grupos;
  }, [tokens, adminLimites]);

  const copiarToken = async (codigo: string) => {
    await Clipboard.setStringAsync(codigo);
    Alert.alert('Copiado!', 'Código de convite copiado para a área de transferência.');
  };

  const compartilharToken = async (token: any) => {
    const role = ROLE_LABELS[token.role] || token.role;
    const { texto } = getTempoRestante(token.expiraEm);
    await Share.share({
      message: `🔐 Convite TCS\n\nCódigo: ${token.codigo}\nPerfil: ${role}\nMunicípio: ${token.municipio}\nExpira em: ${texto}\n\nAcesse o app e use este código para criar sua conta.`,
      title: 'Token de Acesso — TCS',
    });
  };

  const cancelarToken = (token: any) => {
    setPendingRemoval({ lista: [token], titulo: 'Token ativo' });
  };

  const limparSecao = (lista: any[], titulo: string) => {
    if (lista.length === 0) return;
    setPendingRemoval({ lista, titulo });
  };

  const confirmarRemocao = async () => {
    const pending = pendingRemoval;
    if (!pending) return;
    setPendingRemoval(null);
    const codigos = pending.lista.map(t => t.codigo);
    const unica = codigos.length === 1;
    if (unica) setCancelando(codigos[0]); else setLimpando(true);
    try {
      const { error } = await supabase.rpc('cancel_legacy_invite_tokens', {
        p_codigos: codigos,
      });
      if (error) throw error;
      setTokens(prev => prev.filter(t => !codigos.includes(t.codigo)));
      logger.info('token', `${codigos.length} token(s) removido(s): ${pending.titulo}`);
    } catch (e) {
      Alert.alert('Erro', 'Não foi possível remover os tokens selecionados.');
      logger.error('token', 'Erro ao remover tokens', { erro: String(e) });
    } finally {
      setCancelando(null);
      setLimpando(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <LoadingState />
      </View>
    );
  }

  if (erro) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
          <ErrorState
            title="Falha ao Carregar"
            message={erro}
            onRetry={loadTokens}
          />
        </View>
      </View>
    );
  }

  const renderToken = (t: any, variante: 'ativo' | 'expirado' | 'usado') => {
    const { texto: tempoTexto, tone: tempoTone } = getTempoRestante(t.expiraEm);
    const role = ROLE_LABELS[t.role] || t.role;
    const isExpirado = variante === 'expirado';
    const isUsado = variante === 'usado';
    const dimmed = isExpirado || isUsado;

    return (
      <InsetGroup key={t.codigo}>
        {/* Código */}
        <View style={styles.tokenHeader}>
          <IconTile
            icon={isUsado ? 'check-circle' : 'key'}
            color={isUsado ? 'green' : isExpirado ? 'red' : 'blue'}
          />
          <Text style={[styles.tokenCode, TabularNums, { color: dimmed ? theme.textSecondary : theme.text }]}>
            {t.codigo}
          </Text>
          {variante === 'ativo' && (
            <TouchableOpacity
              style={styles.copyBtn}
              onPress={() => copiarToken(t.codigo)}
              accessibilityRole="button"
              accessibilityLabel={`Copiar código ${t.codigo}`}
            >
              <Feather name="copy" size={20} color={theme.primary} />
            </TouchableOpacity>
          )}
        </View>

        {/* Info */}
        <View style={styles.tokenInfo}>
          <Badge label={role} variant={t.role} size="sm" />
          <View style={styles.infoItem}>
            <Feather name="map-pin" size={14} color={theme.textSecondary} />
            <Text style={[styles.infoText, { color: theme.textSecondary }]}>{t.municipio}</Text>
          </View>
          {isUsado ? (
            <Badge label="Utilizado" variant="success" size="sm" />
          ) : (
            <Badge
              label={tempoTexto}
              variant={tempoTone}
              size="sm"
            />
          )}
        </View>

        {/* Info de quem usou o token */}
        {isUsado && (t.usadoPorNome || t.usadoPorIp || t.usadoEm) ? (
          <InsetRow
            leading={<IconTile icon="user-check" color="green" />}
            title={t.usadoPorNome || 'Usuário desconhecido'}
            subtitle={[t.usadoEm ? formatarDataHora(t.usadoEm) : null, t.usadoPorIp ? `IP ${t.usadoPorIp}` : null].filter(Boolean).join('\n')}
          />
        ) : null}

        {/* Ações */}
        {variante === 'ativo' ? (
          <InsetRow title="Compartilhar" tone="action" onPress={() => compartilharToken(t)} />
        ) : null}
        {variante === 'ativo' ? (
          cancelando === t.codigo ? (
            <InsetRow title="Cancelar" tone="danger" trailing={<ActivityIndicator size="small" color={theme.error} />} />
          ) : (
            <InsetRow title="Cancelar" tone="danger" onPress={() => cancelarToken(t)} />
          )
        ) : null}
      </InsetGroup>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={{ paddingTop: insets.top }}>
        <AppHeader
          title="Convites de acesso"
          subtitle={`${tokens.length} ${tokens.length === 1 ? 'convite emitido' : 'convites emitidos'}`}
          onBack={() => router.back()}
          actionIcon="plus"
          actionLabel="Gerar convite"
          onAction={() => router.push('/(panel)/admin/gerar-token')}
        />
      </View>

      <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}>
        <View style={[styles.metricsRow, styles.padded]}>
          <MetricCard value={ativos.length} label="Ativos" tone="primary" style={styles.metric} />
          <MetricCard value={usados.length} label="Utilizados" tone="success" style={styles.metric} />
          <MetricCard value={expirados.length} label="Expirados" tone="danger" style={styles.metric} />
        </View>
        <View style={styles.padded}>
          <StateBanner
            title="Convites são pessoais e de uso único"
            description="Confirme perfil, município e validade antes de compartilhar o código."
            variant="info"
          />
        </View>
        {/* Resumo por admin — apenas para master_admin */}
        {isMasterAdmin && Object.keys(tokensPorAdmin).length > 0 && (
          <InsetGroup header="Por administrador">
            {Object.entries(tokensPorAdmin).map(([uid, stats]) => {
              const totalGerado = stats.ativos + stats.usados + stats.expirados;
              const pct = stats.limite > 0 ? Math.min(totalGerado / stats.limite, 1) : 0;
              const corBarra = pct >= 1 ? theme.error : pct >= 0.8 ? theme.warning : theme.success;
              return (
                <View key={uid} style={styles.adminSummaryCard}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 }}>
                    <IconTile icon="shield" />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.adminSummaryNome, { color: theme.text }]} numberOfLines={1}>
                        {stats.nome}
                      </Text>
                      <Text style={[styles.adminSummaryMun, { color: theme.textSecondary }]}>
                        {stats.municipio}
                      </Text>
                    </View>
                    {/* Quota numérica */}
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[styles.adminQuotaNum, TabularNums, { color: pct >= 1 ? theme.errorText : theme.text }]}>
                        {totalGerado}/{stats.limite}
                      </Text>
                      <Text style={[styles.adminQuotaLabel, { color: theme.textSecondary }]}>este mês</Text>
                    </View>
                  </View>

                  {/* Barra de progresso */}
                  <View style={[styles.adminProgressBg, { backgroundColor: theme.sunken }]}>
                    <View style={[styles.adminProgressFill, {
                      width: `${pct * 100}%`,
                      backgroundColor: corBarra,
                    }]} />
                  </View>

                  {/* Badges contagem */}
                  <View style={[styles.adminSummaryStats, { marginTop: 10 }]}>
                    {stats.ativos > 0 && <Badge label={`${stats.ativos} ativos`} variant="info" size="sm" />}
                    {stats.usados > 0 && <Badge label={`${stats.usados} usados`} variant="success" size="sm" />}
                    {stats.expirados > 0 && <Badge label={`${stats.expirados} expirados`} variant="error" size="sm" />}
                    {pct >= 1 && <Badge label="limite atingido" variant="error" size="sm" style={{ marginLeft: 'auto' }} />}
                  </View>
                </View>
              );
            })}
          </InsetGroup>
        )}

        {tokens.length === 0 ? (
          <EmptyState
            icon="key"
            title="Nenhum token"
            description="Gere um token de convite para permitir que novos usuários criem conta."
            actionLabel="Gerar Token"
            onAction={() => router.push('/(panel)/admin/gerar-token')}
          />
        ) : (
          <>
            {/* Tokens ativos */}
            {ativos.length > 0 && (
              <View style={styles.tokenSection}>
                <View style={styles.sectionHeaderRow}>
                  <Text accessibilityRole="header" style={[styles.sectionLabel, { color: theme.textSecondary }]}>
                    ATIVOS — {ativos.length}
                  </Text>
                </View>
                {ativos.map(t => renderToken(t, 'ativo'))}
              </View>
            )}

            {/* Tokens expirados */}
            {expirados.length > 0 && (
              <View style={styles.tokenSection}>
                <View style={styles.sectionHeaderRow}>
                  <Text accessibilityRole="header" style={[styles.sectionLabel, { color: theme.errorText }]}>
                    EXPIRADOS — {expirados.length}
                  </Text>
                  <TouchableOpacity
                    style={styles.limparBtn}
                    onPress={() => limparSecao(expirados, 'Expirados')}
                    disabled={limpando}
                    accessibilityRole="button"
                  >
                    {limpando
                      ? <ActivityIndicator size="small" color={theme.error} />
                      : (
                        <>
                          <Feather name="trash-2" size={15} color={theme.errorText} />
                          <Text style={[styles.limparBtnText, { color: theme.errorText }]}>Limpar todos</Text>
                        </>
                      )
                    }
                  </TouchableOpacity>
                </View>
                {expirados.map(t => renderToken(t, 'expirado'))}
              </View>
            )}

            {/* Tokens utilizados */}
            {usados.length > 0 && (
              <View style={styles.tokenSection}>
                <View style={styles.sectionHeaderRow}>
                  <Text accessibilityRole="header" style={[styles.sectionLabel, { color: theme.successText }]}>
                    UTILIZADOS — {usados.length}
                  </Text>
                  <TouchableOpacity
                    style={styles.limparBtn}
                    onPress={() => limparSecao(usados, 'Utilizados')}
                    disabled={limpando}
                    accessibilityRole="button"
                  >
                    {limpando
                      ? <ActivityIndicator size="small" color={theme.success} />
                      : (
                        <>
                          <Feather name="trash-2" size={15} color={theme.successText} />
                          <Text style={[styles.limparBtnText, { color: theme.successText }]}>Limpar todos</Text>
                        </>
                      )
                    }
                  </TouchableOpacity>
                </View>
                {usados.map(t => renderToken(t, 'usado'))}
              </View>
            )}
          </>
        )}
      </ScrollView>
      <ConfirmSheet
        visible={Boolean(pendingRemoval)}
        title={pendingRemoval?.lista.length === 1 ? 'Cancelar convite?' : `Limpar ${pendingRemoval?.titulo.toLowerCase()}?`}
        description={pendingRemoval?.lista.length === 1
          ? `O código ${pendingRemoval?.lista[0]?.codigo} será invalidado e não poderá mais ser usado.`
          : `${pendingRemoval?.lista.length ?? 0} convites serão removidos permanentemente.`}
        onDismiss={() => setPendingRemoval(null)}
        actions={[
          { label: pendingRemoval?.lista.length === 1 ? 'Cancelar convite' : 'Remover convites', variant: 'danger', onPress: confirmarRemocao },
          { label: 'Manter', variant: 'ghost', onPress: () => setPendingRemoval(null) },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { paddingTop: 16, paddingBottom: 60, gap: 18 },
  padded: { paddingHorizontal: 16 },
  metricsRow: { flexDirection: 'row', gap: 8 },
  metric: { flex: 1, minWidth: 0 },
  adminSummaryCard: { paddingHorizontal: 16, paddingVertical: 12 },
  adminSummaryNome: { ...TextStyles.headline },
  adminSummaryMun: { ...TextStyles.footnote, marginTop: 1 },
  adminSummaryStats: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  adminQuotaNum: { ...TextStyles.headline },
  adminQuotaLabel: { ...TextStyles.footnote },
  adminProgressBg: { height: 5, borderRadius: 3, overflow: 'hidden' },
  adminProgressFill: { height: 5, borderRadius: 3 },
  tokenSection: { gap: 10 },
  sectionHeaderRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    minHeight: 44, paddingHorizontal: 32,
  },
  sectionLabel: { ...TextStyles.footnote },
  limparBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 4 },
  limparBtnText: { ...TextStyles.subhead, fontWeight: '600' },
  tokenHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8, minHeight: 60 },
  tokenCode: { flex: 1, fontSize: 20, fontWeight: '700', letterSpacing: 2 },
  copyBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  tokenInfo: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap', paddingHorizontal: 16, paddingVertical: 12 },
  infoItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  infoText: { ...TextStyles.subhead },
});
