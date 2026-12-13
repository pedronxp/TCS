import React, { useCallback, useMemo, useState } from 'react';
import {
  View, StyleSheet, FlatList,
  RefreshControl, TextInput, ScrollView
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { supabase } from '../../../utils/supabase';
import { logger } from '../../../utils/logger';
import { normalizarNivelRisco, resolverApresentacaoRisco, riscoLabel } from '../../../utils/riscoUtils';
import { formatarData } from '../../../utils/htmlUtils';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import {
  AppHeader, Button, EmptyState, InsetGroup, InsetRow, LoadingState, MetricCard,
  OptionSheet, RiskBadge, RiskCode, Segmented,
} from '../../../components/ui';

const PAGE_SIZE = 50;


type FiltroPeriodo = '7d' | '30d' | '90d' | 'todos';
type FiltroRisco = 'todos' | 'r1' | 'r2' | 'r3' | 'r4';

const PERIODOS: { value: FiltroPeriodo; label: string }[] = (['7d', '30d', '90d', 'todos'] as FiltroPeriodo[])
  .map(p => ({ value: p, label: p === 'todos' ? 'Todos' : p }));


// ─── Card memoizado para evitar re-renders desnecessários ──────────────────

interface CardProps {
  item: any;
  theme: any;
}

const VistoriaCard = React.memo(({ item: v, theme }: CardProps) => {
  const apresentacao = resolverApresentacaoRisco({ formularioId: v.formularioId, pontuacao: v.pontuacaoTotal, nivelRisco: v.nivelRisco, calculoRisco: v.calculoRisco });
  const code = normalizarNivelRisco(v.nivelRisco || apresentacao.nivelCompatibilidade).toUpperCase() as RiskCode;
  const addr = v.endereco || `${v.enderecoRua || ''}, ${v.enderecoNumero || ''} — ${v.enderecoBairro || ''}`;
  const meta = `${v.agenteNome || '—'} · ${formatarData(v.dataVistoria)}${v.pontuacaoTotal ? ` · ${v.pontuacaoTotal}pts` : ''}`;
  return (
    <View style={[styles.card, { backgroundColor: theme.surface }]}>
      <InsetRow
        leading={<RiskBadge code={code} />}
        title={addr}
        subtitle={`${[apresentacao.label, v.municipio].filter(Boolean).join(' · ')}\n${meta}`}
        onPress={() => router.push(`/(panel)/inspecoes/laudo?id=${v.id}`)}
      />
    </View>
  );
});

export default function RelatoriosScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [vistorias, setVistorias] = useState<any[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [busca, setBusca] = useState('');
  const [filtroMun, setFiltroMun] = useState('');
  const [periodo, setPeriodo] = useState<FiltroPeriodo>('30d');
  const [risco, setRisco] = useState<FiltroRisco>('todos');
  const [escolhendoRisco, setEscolhendoRisco] = useState(false);

  const carregar = async (refresh = false, append = false) => {
    if (append) setLoadingMore(true);
    else if (refresh) setRefreshing(true);
    else setLoading(true);
    try {
      const offset = append ? vistorias.length : 0;
      let query = supabase
        .from('vistorias')
        .select('id, endereco, enderecoRua, enderecoNumero, enderecoBairro, municipio, nivelRisco, pontuacaoTotal, dataVistoria, agenteNome, status, formularioId, calculoRisco')
        .order('dataVistoria', { ascending: false })
        .range(offset, offset + PAGE_SIZE - 1);

      if (profile?.role === 'agent') {
        query = query.eq('agenteUid', profile.uid);
      } else if (profile && !['master_admin', 'owner'].includes(profile.role) && profile.municipio) {
        query = query.eq('municipio', profile.municipio);
      }

      if (periodo !== 'todos') {
        const dias = periodo === '7d' ? 7 : periodo === '30d' ? 30 : 90;
        const desde = new Date(Date.now() - dias * 86400000).toISOString();
        query = query.gte('dataVistoria', desde);
      }

      if (risco !== 'todos') {
        query = query.eq('nivelRisco', risco);
      }

      const { data } = await query;
      const page = data || [];
      setVistorias(prev => append ? [...prev, ...page] : page);
      setHasMore(page.length === PAGE_SIZE);
    } catch (e) {
      logger.error('system', 'Erro relatorios', { erro: String(e) });
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
    }
  };

  useFocusEffect(useCallback(() => { carregar(); }, [periodo, risco]));

  const filtradas = useMemo(() => vistorias.filter(v => {
    let match = true;
    if (busca) {
      const q = busca.toLowerCase();
      const addr = (v.endereco || `${v.enderecoRua || ''} ${v.enderecoNumero || ''}`).toLowerCase();
      const agente = (v.agenteNome || '').toLowerCase();
      match = match && (addr.includes(q) || agente.includes(q));
    }
    if (filtroMun) {
      const m = filtroMun.toLowerCase();
      const mun = (v.municipio || '').toLowerCase();
      match = match && mun.includes(m);
    }
    return match;
  }), [vistorias, busca, filtroMun]);

  const stats = useMemo(() => ({
    total: filtradas.length,
    r4: filtradas.filter(v => v.nivelRisco === 'r4').length,
    r3: filtradas.filter(v => v.nivelRisco === 'r3').length,
    r2: filtradas.filter(v => v.nivelRisco === 'r2').length,
    r1: filtradas.filter(v => v.nivelRisco === 'r1').length,
  }), [filtradas]);

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <LoadingState />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={{ paddingTop: insets.top }}>
        <AppHeader title="Relatórios técnicos" subtitle={`${filtradas.length} ${filtradas.length === 1 ? 'vistoria' : 'vistorias'}`} onBack={() => router.back()} />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.statsScroll} contentContainerStyle={styles.statsBar}>
        {[
          { label: 'Total', value: stats.total, tone: 'primary' as const },
          { label: riscoLabel('r4'), value: stats.r4, tone: 'danger' as const },
          { label: riscoLabel('r3'), value: stats.r3, tone: 'danger' as const },
          { label: riscoLabel('r2'), value: stats.r2, tone: 'warning' as const },
          { label: riscoLabel('r1'), value: stats.r1, tone: 'success' as const },
        ].map(s => (
          <MetricCard key={s.label} value={s.value} label={s.label} tone={s.tone} style={styles.metricCard} />
        ))}
      </ScrollView>

      {/* Search */}
      <View style={styles.searchRow}>
        <View style={[styles.searchBox, { backgroundColor: theme.sunken }]}>
          <Feather name="search" size={17} color={theme.textSecondary} />
          <TextInput
            style={[styles.searchInput, { color: theme.text }]}
            value={busca}
            onChangeText={setBusca}
            placeholder="Buscar endereço, agente..."
            placeholderTextColor={theme.textSecondary}
          />
        </View>
        {profile && ['master_admin', 'owner'].includes(profile.role) && (
          <View style={[styles.searchBox, { backgroundColor: theme.sunken }]}>
            <Feather name="map" size={17} color={theme.textSecondary} />
            <TextInput
              style={[styles.searchInput, { color: theme.text }]}
              value={filtroMun}
              onChangeText={setFiltroMun}
              placeholder="Filtrar por município..."
              placeholderTextColor={theme.textSecondary}
            />
          </View>
        )}
      </View>

      {/* Filters */}
      <View style={styles.filters}>
        <View style={styles.padded}>
          <Segmented options={PERIODOS} value={periodo} onChange={setPeriodo} accessibilityLabel="Período" style={styles.segmented} />
        </View>
        <InsetGroup>
          <InsetRow title="Risco" value={risco === 'todos' ? 'Todos riscos' : riscoLabel(risco)} onPress={() => setEscolhendoRisco(true)} />
        </InsetGroup>
      </View>

      <FlatList
        data={filtradas}
        keyExtractor={item => item.id}
        contentContainerStyle={[styles.scroll, { paddingBottom: bottomPad }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => carregar(true)} tintColor={theme.primary} />}
        renderItem={({ item }) => <VistoriaCard item={item} theme={theme} />}
        ListEmptyComponent={() => (
          <EmptyState icon="file-text" title="Nenhuma vistoria" description="Ajuste período, risco ou busca para consultar outros relatórios." />
        )}
        ListFooterComponent={hasMore ? (
          <Button
            label="Carregar mais"
            variant="secondary"
            onPress={() => carregar(false, true)}
            loading={loadingMore}
            fullWidth
            style={styles.loadMore}
          />
        ) : undefined}
        removeClippedSubviews
        maxToRenderPerBatch={15}
        windowSize={10}
        initialNumToRender={15}
      />

      <OptionSheet
        visible={escolhendoRisco}
        title="Filtrar por risco"
        options={(['todos', 'r4', 'r3', 'r2', 'r1'] as FiltroRisco[]).map(r => ({
          key: r,
          title: r === 'todos' ? 'Todos riscos' : riscoLabel(r),
          selected: risco === r,
        }))}
        onSelect={key => { setRisco(key as FiltroRisco); setEscolhendoRisco(false); }}
        onDismiss={() => setEscolhendoRisco(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  statsScroll: { flexGrow: 0, flexShrink: 0 },
  statsBar: { gap: 10, paddingVertical: 12, paddingHorizontal: 16 },
  metricCard: { width: 112 },
  searchRow: { paddingHorizontal: 16, gap: 8 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, paddingHorizontal: 12, height: 44 },
  searchInput: { flex: 1, fontSize: 15 },
  filters: { paddingVertical: 10, gap: 10 },
  padded: { paddingHorizontal: 16 },
  segmented: { minHeight: 48 },
  scroll: { padding: 16, paddingBottom: 60 },
  card: { borderRadius: 12, overflow: 'hidden', marginBottom: 10 },
  loadMore: { marginTop: 8 },
});
