import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Platform, Pressable,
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
  AppHeader, Badge, Button, ConfirmSheet, FormSheet, IconTile, InsetGroup, InsetRow, Segmented,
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
  else if (horas > 0) texto = `${horas}h ${String(mins).padStart(2, '0')}min`;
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
  const [aba, setAba] = useState<'ativos' | 'usados' | 'expirados'>('ativos');
  const [abertoCodigo, setAbertoCodigo] = useState<string | null>(null);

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
      setErro('Não foi possível carregar a lista de convites. Tente novamente.');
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
      message: `Convite TCS\n\nCódigo: ${token.codigo}\nPerfil: ${role}\nMunicípio: ${token.municipio}\nExpira em: ${texto}\n\nAcesse o app e use este código para criar sua conta.`,
      title: 'Convite de acesso — TCS',
    });
  };

  const cancelarToken = (token: any) => {
    setPendingRemoval({ lista: [token], titulo: 'Convite ativo' });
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
      Alert.alert('Erro', 'Não foi possível remover os convites selecionados.');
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

  const statusDe = (t: any): Aba => (t.usado === true ? 'usados' : t.expiraEm && new Date(t.expiraEm).getTime() <= Date.now() ? 'expirados' : 'ativos');
  const listas: Record<Aba, any[]> = { ativos, usados, expirados };
  const lista = listas[aba];
  const cidade = profile?.municipio ? profile.municipio.replace(/\s*\([A-Z]{2}\)$/, '') : null;
  const tituloAba: Record<Aba, string> = { ativos: 'Ativos', usados: 'Utilizados', expirados: 'Expirados' };
  const rodapeAba: Record<Aba, string> = {
    ativos: 'Toque em um convite para copiar, compartilhar ou cancelar.',
    usados: 'Limpar a lista não afeta contas já criadas.',
    expirados: 'Limpar a lista não afeta contas já criadas.',
  };
  const vazioAba: Record<Aba, string> = { ativos: 'Nenhum convite ativo', usados: 'Nenhum convite utilizado', expirados: 'Nenhum convite expirado' };
  const novoConvite = () => router.push('/(panel)/admin/gerar-token');
  const aberto = abertoCodigo ? tokens.find(t => t.codigo === abertoCodigo) ?? null : null;
  const abertoStatus = aberto ? statusDe(aberto) : null;
  const pill = (t: any) => {
    const st = statusDe(t);
    if (st === 'usados') return <Badge label="Utilizado" variant="success" size="sm" />;
    if (st === 'expirados') return <Badge label="Expirado" variant="neutral" size="sm" />;
    const { texto, tone } = getTempoRestante(t.expiraEm);
    return <Badge label={texto} variant={tone} size="sm" />;
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top, paddingBottom: bottomPad }]}>
        <AppHeader
          title="Convites"
          subtitle={[`${tokens.length} ${tokens.length === 1 ? 'convite emitido' : 'convites emitidos'}`, isMasterAdmin ? null : cidade].filter(Boolean).join(' · ')}
          large
          onBack={() => router.back()}
          backLabel="Início"
          actionIcon="plus"
          actionLabel="Novo convite"
          onAction={novoConvite}
        />

        <View style={styles.padded}>
          <Segmented<Aba>
            accessibilityLabel="Situação dos convites"
            options={[
              { value: 'ativos', label: `Ativos · ${ativos.length}` },
              { value: 'usados', label: `Utilizados · ${usados.length}` },
              { value: 'expirados', label: `Expirados · ${expirados.length}` },
            ]}
            value={aba}
            onChange={setAba}
          />
          <Text style={[TextStyles.footnote, styles.nota, { color: theme.textSecondary }]}>
            Convites são pessoais e de uso único. Confirme perfil, município e validade antes de compartilhar o código.
          </Text>
        </View>

        {/* Resumo por admin, só para o master_admin (como antes). */}
        {isMasterAdmin && Object.keys(tokensPorAdmin).length > 0 && (
          <InsetGroup header="Por administrador">
            {Object.entries(tokensPorAdmin).map(([uid, stats]) => {
              const totalGerado = stats.ativos + stats.usados + stats.expirados;
              const pct = stats.limite > 0 ? Math.min(totalGerado / stats.limite, 1) : 0;
              const corBarra = pct >= 1 ? theme.error : pct >= 0.8 ? theme.warning : theme.success;
              return (
                <View key={uid} style={styles.adminSummaryCard}>
                  <View style={styles.adminTopo}>
                    <View style={{ flex: 1 }}>
                      <Text style={[TextStyles.body, { color: theme.text }]} numberOfLines={1}>{stats.nome}</Text>
                      {stats.municipio ? <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>{stats.municipio}</Text> : null}
                    </View>
                    <Text style={[TextStyles.subhead, TabularNums, { color: pct >= 1 ? theme.errorText : theme.textSecondary }]}>{`${totalGerado} de ${stats.limite} este mês`}</Text>
                  </View>
                  <View style={[styles.adminProgressBg, { backgroundColor: theme.sunken }]}>
                    <View style={[styles.adminProgressFill, { width: `${pct * 100}%`, backgroundColor: corBarra }]} />
                  </View>
                </View>
              );
            })}
          </InsetGroup>
        )}

        {tokens.length === 0 || lista.length === 0 ? (
          <EmptyState
            icon="key"
            title={tokens.length === 0 ? 'Nenhum convite' : vazioAba[aba]}
            description="Gere um convite para liberar o acesso de uma nova pessoa."
            actionLabel="Novo convite"
            onAction={novoConvite}
          />
        ) : (
          <>
            <InsetGroup header={`${tituloAba[aba]} · ${lista.length}`} footer={rodapeAba[aba]} separatorInset={58}>
              {lista.map(t => {
                const role = ROLE_LABELS[t.role] || t.role;
                const removendo = cancelando === t.codigo;
                return (
                  <Pressable
                    key={t.codigo}
                    onPress={() => setAbertoCodigo(t.codigo)}
                    accessibilityRole="button"
                    accessibilityLabel={`Convite ${t.codigo.split('').join(' ')}, ${role}`}
                    accessibilityHint="Abre o convite para copiar, compartilhar ou cancelar"
                    style={({ pressed }) => [styles.linha, pressed && { backgroundColor: theme.sunken }]}
                  >
                    <IconTile icon="grid" color={aba === 'ativos' ? 'blue' : 'gray'} />
                    <View style={styles.flex}>
                      <Text style={[TextStyles.body, styles.codigo, { color: aba === 'ativos' ? theme.text : theme.textSecondary }]} numberOfLines={1}>{t.codigo}</Text>
                      <Text style={[TextStyles.subhead, { color: theme.textSecondary }]} numberOfLines={1}>
                        {[role, t.municipio ? String(t.municipio).replace(/\s*\([A-Z]{2}\)$/, '') : null, isMasterAdmin && t.criadoPorNome ? t.criadoPorNome : null].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    <View style={styles.selo}>{removendo ? <ActivityIndicator size="small" color={theme.error} /> : pill(t)}</View>
                    <Feather name="chevron-right" size={20} color={theme.textTertiary} />
                  </Pressable>
                );
              })}
            </InsetGroup>
            {aba !== 'ativos' ? (
              <InsetGroup>
                <InsetRow
                  title={limpando ? 'Limpando…' : aba === 'usados' ? 'Limpar utilizados' : 'Limpar expirados'}
                  tone="danger"
                  chevron={false}
                  disabled={limpando}
                  onPress={() => limparSecao(lista, tituloAba[aba])}
                />
              </InsetGroup>
            ) : null}
          </>
        )}
      </ScrollView>

      {/* Um convite: código, copiar e compartilhar como antes; cancelar só para ativo. */}
      <FormSheet
        visible={Boolean(aberto)}
        title="Convite"
        onCancel={() => setAbertoCodigo(null)}
        onSubmit={() => setAbertoCodigo(null)}
        submitLabel="OK"
      >
        {aberto ? (
          <>
            <View style={styles.heroi}>
              <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>Código de convite</Text>
              <Text style={[styles.codigoGrande, { color: abertoStatus === 'ativos' ? theme.text : theme.textSecondary }]} selectable>{aberto.codigo}</Text>
              <View style={styles.selo}>{pill(aberto)}</View>
            </View>
            {abertoStatus === 'ativos' ? (
              <View style={styles.acoes}>
                <Button label="Copiar" variant="secondary" iconLeft={<Feather name="copy" size={18} color={theme.primaryText} />} onPress={() => copiarToken(aberto.codigo)} style={styles.flex} />
                <Button label="Compartilhar" variant="secondary" iconLeft={<Feather name="share" size={18} color={theme.primaryText} />} onPress={() => compartilharToken(aberto)} style={styles.flex} />
              </View>
            ) : null}
            <InsetGroup>
              <InsetRow title="Perfil" value={ROLE_LABELS[aberto.role] || aberto.role} chevron={false} />
              {aberto.municipio ? <InsetRow title="Município" value={aberto.municipio} chevron={false} /> : null}
              {aberto.expiraEm ? (
                <InsetRow title={abertoStatus === 'expirados' ? 'Expirou em' : 'Expira em'} value={formatarDataHora(aberto.expiraEm)} chevron={false} />
              ) : null}
              {isMasterAdmin && aberto.criadoPorNome ? <InsetRow title="Gerado por" value={aberto.criadoPorNome} chevron={false} /> : null}
            </InsetGroup>
            {abertoStatus === 'usados' && (aberto.usadoPorNome || aberto.usadoPorIp || aberto.usadoEm) ? (
              <InsetGroup header="Conta criada">
                <InsetRow
                  leading={<IconTile icon="user-check" color="green" />}
                  title={aberto.usadoPorNome || 'Usuário desconhecido'}
                  subtitle={[aberto.usadoEm ? formatarDataHora(aberto.usadoEm) : null, aberto.usadoPorIp ? `IP ${aberto.usadoPorIp}` : null].filter(Boolean).join(' · ') || undefined}
                  chevron={false}
                />
              </InsetGroup>
            ) : null}
            {abertoStatus === 'ativos' ? (
              <InsetGroup footer="O código deixa de funcionar na hora.">
                <InsetRow
                  title="Cancelar convite"
                  tone="danger"
                  chevron={false}
                  disabled={cancelando === aberto.codigo}
                  onPress={() => { const t = aberto; setAbertoCodigo(null); setTimeout(() => cancelarToken(t), 350); }}
                />
              </InsetGroup>
            ) : null}
          </>
        ) : null}
      </FormSheet>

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

type Aba = 'ativos' | 'usados' | 'expirados';

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: { paddingBottom: 60, gap: 20 },
  padded: { paddingHorizontal: 16 },
  nota: { marginTop: 10, paddingHorizontal: 20 },
  codigo: { fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }), fontWeight: '700', letterSpacing: 1 },
  codigoGrande: { fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }), fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: 2 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10, minHeight: 60 },
  selo: { alignSelf: 'center', alignItems: 'center' },
  heroi: { alignItems: 'center', gap: 8, paddingVertical: 12 },
  acoes: { flexDirection: 'row', gap: 12, paddingHorizontal: 16 },
  adminSummaryCard: { paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  adminTopo: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  adminProgressBg: { height: 5, borderRadius: 3, overflow: 'hidden' },
  adminProgressFill: { height: 5, borderRadius: 3 },
});
