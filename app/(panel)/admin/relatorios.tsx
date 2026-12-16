import React, { useCallback, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable,
  RefreshControl, TextInput
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { supabase } from '../../../utils/supabase';
import { logger } from '../../../utils/logger';
import { normalizarNivelRisco, resolverApresentacaoRisco, riscoLabel } from '../../../utils/riscoUtils';
import { protocolDisplay } from '../../../utils/protocoloDisplay';
import { TabularNums, TextStyles } from '../../../constants/Typography';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import {
  AppHeader, Badge, EmptyState, IconTile, InsetGroup, InsetRow, LoadingState,
  OptionSheet, RISK_LABELS, RiskBadge, RiskCode, Segmented,
} from '../../../components/ui';
import { vistoriaClassificadaPeloVistoriador } from '../../../utils/formulariosAssets';

const PAGE_SIZE = 50;


type FiltroPeriodo = '7d' | '30d' | '90d' | 'todos';
type FiltroRisco = 'todos' | 'r1' | 'r2' | 'r3' | 'r4';

const PERIODOS: { value: FiltroPeriodo; label: string }[] = (['7d', '30d', '90d', 'todos'] as FiltroPeriodo[])
  .map(p => ({ value: p, label: p === 'todos' ? 'Todos' : `${p === '7d' ? 7 : p === '30d' ? 30 : 90} dias` }));


// ─── Card memoizado para evitar re-renders desnecessários ──────────────────

interface CardProps {
  item: any;
  theme: any;
}

const VistoriaCard = React.memo(({ item: v, theme }: CardProps) => {
  const apresentacao = resolverApresentacaoRisco({ formularioId: v.formularioId, pontuacao: v.pontuacaoTotal, nivelRisco: v.nivelRisco, calculoRisco: v.calculoRisco });
  const semNivel = !v.nivelRisco && v.formularioId !== 'avaliacao_arvore_cbmmg_v1';
  const code = normalizarNivelRisco(v.nivelRisco || apresentacao.nivelCompatibilidade).toUpperCase() as RiskCode;
  const ruaNumero = [v.enderecoRua, v.enderecoNumero].filter(Boolean).join(', ');
  const addr = v.endereco || ruaNumero || 'Sem endereço';
  const linha2 = [v.enderecoBairro, v.agenteNome].filter(Boolean).join(' · ');
  const protocolo = protocolDisplay(v.protocolo);
  const data = v.dataVistoria ? new Date(v.dataVistoria) : null;
  const dataCurta = data && !Number.isNaN(data.getTime()) ? data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '';
  const pontos = typeof v.pontuacaoTotal === 'number' && v.pontuacaoTotal > 0 && !vistoriaClassificadaPeloVistoriador(v.formularioId, v.calculoRisco) ? `${v.pontuacaoTotal} pts` : null;
  return (
    <Pressable
      onPress={() => router.push(`/(panel)/inspecoes/laudo?id=${v.id}`)}
      accessibilityRole="button"
      accessibilityLabel={[addr, linha2, semNivel ? null : apresentacao.label, protocolo.isOfficial ? `Protocolo ${protocolo.value}` : protocolo.value, dataCurta].filter(Boolean).join(', ')}
      accessibilityHint="Abre o laudo"
      style={({ pressed }) => [styles.linha, pressed && { backgroundColor: theme.sunken }]}
    >
      {semNivel ? <IconTile icon="clipboard" color="gray" size={36} /> : <RiskBadge code={code} />}
      <View style={styles.flex}>
        <View style={styles.linhaTopo}>
          <Text style={[TextStyles.body, styles.flex, { color: theme.text }]} numberOfLines={1}>{addr}</Text>
          {dataCurta ? <Text style={[TextStyles.subhead, TabularNums, { color: theme.textSecondary }]}>{dataCurta}</Text> : null}
        </View>
        {linha2 ? <Text style={[TextStyles.subhead, { color: theme.textSecondary }]} numberOfLines={1}>{linha2}</Text> : null}
        <View style={styles.linhaMeta}>
          {semNivel ? null : <Badge label={apresentacao.label} variant={code} size="sm" />}
          <Text style={[protocolo.isOfficial ? TextStyles.mono : TextStyles.footnote, styles.meta, { color: theme.textSecondary }]} numberOfLines={1}>
            {[protocolo.value, pontos].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </View>
      <Feather name="chevron-right" size={20} color={theme.textTertiary} />
    </Pressable>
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
        .select('id, protocolo, endereco, enderecoRua, enderecoNumero, enderecoBairro, municipio, nivelRisco, pontuacaoTotal, dataVistoria, agenteNome, status, formularioId, calculoRisco')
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

  const podeFiltrarMunicipio = Boolean(profile && ['master_admin', 'owner'].includes(profile.role));
  const rotuloPeriodo = periodo === 'todos' ? 'todo o período' : `últimos ${periodo === '7d' ? 7 : periodo === '30d' ? 30 : 90} dias`;
  const contagens: { code: RiskCode | null; value: number }[] = [
    { code: null, value: stats.total },
    { code: 'R4', value: stats.r4 },
    { code: 'R3', value: stats.r3 },
    { code: 'R2', value: stats.r2 },
    { code: 'R1', value: stats.r1 },
  ];
  const filtroAtivo = risco !== 'todos' || Boolean(filtroMun);

  const cabecalho = (
    <View style={styles.cabecalho}>
      <AppHeader
        title="Relatórios técnicos"
        subtitle={`${filtradas.length} ${filtradas.length === 1 ? 'vistoria' : 'vistorias'} · toque para abrir o laudo`}
        large
        onBack={() => router.back()}
        backLabel="Início"
        actionIcon="filter"
        actionLabel={risco === 'todos' ? 'Filtrar por risco' : `Filtro: ${riscoLabel(risco)}`}
        onAction={() => setEscolhendoRisco(true)}
      />
      <View style={[styles.padded, styles.controles]}>
        <View style={[styles.searchBox, { backgroundColor: theme.sunken }]}>
          <Feather name="search" size={17} color={theme.textSecondary} />
          <TextInput
            style={[TextStyles.body, styles.searchInput, { color: theme.text }]}
            value={busca}
            onChangeText={setBusca}
            placeholder="Endereço ou agente"
            placeholderTextColor={theme.textSecondary}
            accessibilityLabel="Buscar por endereço ou agente"
          />
        </View>
        {podeFiltrarMunicipio && (
          <View style={[styles.searchBox, { backgroundColor: theme.sunken }]}>
            <Feather name="map" size={17} color={theme.textSecondary} />
            <TextInput
              style={[TextStyles.body, styles.searchInput, { color: theme.text }]}
              value={filtroMun}
              onChangeText={setFiltroMun}
              placeholder="Município"
              placeholderTextColor={theme.textSecondary}
              accessibilityLabel="Filtrar por município"
            />
          </View>
        )}
        <Segmented options={PERIODOS} value={periodo} onChange={setPeriodo} accessibilityLabel="Período" />
      </View>

      <View style={[styles.contagens, { backgroundColor: theme.surface }]}>
        {contagens.map((c, i) => (
          <React.Fragment key={c.code ?? 'total'}>
            {i > 0 ? <View style={[styles.contagemSep, { backgroundColor: theme.divider }]} /> : null}
            <View style={styles.contagem} accessible accessibilityLabel={`${c.code ? RISK_LABELS[c.code] : 'Total'}: ${c.value}`}>
              <Text style={[TextStyles.title2, TabularNums, { color: theme.text, fontWeight: '700' }]}>{c.value}</Text>
              {c.code ? <RiskBadge code={c.code} size={22} /> : <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>Total</Text>}
            </View>
          </React.Fragment>
        ))}
      </View>

      {risco !== 'todos' ? (
        <InsetGroup>
          <InsetRow title="Risco" value={riscoLabel(risco)} onPress={() => setEscolhendoRisco(true)} />
        </InsetGroup>
      ) : null}

      {filtradas.length > 0 ? (
        <Text style={[TextStyles.footnote, styles.grupoTitulo, { color: theme.textSecondary }]}>{`Mais recentes · ${rotuloPeriodo}`.toUpperCase()}</Text>
      ) : null}
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <FlatList
        data={filtradas}
        keyExtractor={item => item.id}
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top, paddingBottom: bottomPad }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => carregar(true)} tintColor={theme.primary} />}
        ListHeaderComponent={cabecalho}
        renderItem={({ item, index }) => (
          <View style={[
            styles.celula,
            { backgroundColor: theme.surface },
            index === 0 && styles.celulaPrimeira,
            index === filtradas.length - 1 && styles.celulaUltima,
          ]}>
            {index > 0 ? <View style={[styles.sep, { backgroundColor: theme.divider }]} /> : null}
            <VistoriaCard item={item} theme={theme} />
          </View>
        )}
        ListEmptyComponent={() => (
          <EmptyState
            icon="file-text"
            title="Nenhuma vistoria"
            description="Ajuste período, risco ou busca para consultar outros relatórios."
            actionLabel={filtroAtivo || busca ? 'Limpar filtros' : undefined}
            onAction={filtroAtivo || busca ? () => { setBusca(''); setFiltroMun(''); setRisco('todos'); } : undefined}
          />
        )}
        ListFooterComponent={hasMore ? (
          <InsetGroup style={styles.carregarMais}>
            <InsetRow
              title={loadingMore ? 'Carregando…' : 'Carregar mais'}
              tone="action"
              chevron={false}
              disabled={loadingMore}
              onPress={() => carregar(false, true)}
            />
          </InsetGroup>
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
  flex: { flex: 1, minWidth: 0 },
  cabecalho: { gap: 16, paddingBottom: 8 },
  controles: { gap: 12 },
  padded: { paddingHorizontal: 16 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, paddingHorizontal: 10, minHeight: 36 },
  searchInput: { flex: 1, paddingVertical: 7 },
  contagens: { flexDirection: 'row', marginHorizontal: 16, borderRadius: 12, overflow: 'hidden' },
  contagem: { flex: 1, alignItems: 'center', paddingVertical: 12, gap: 4 },
  contagemSep: { width: StyleSheet.hairlineWidth },
  grupoTitulo: { marginHorizontal: 32, marginTop: 8 },
  scroll: { paddingBottom: 60 },
  celula: { marginHorizontal: 16, overflow: 'hidden' },
  celulaPrimeira: { borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  celulaUltima: { borderBottomLeftRadius: 12, borderBottomRightRadius: 12 },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 64 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16, paddingRight: 12, paddingVertical: 10 },
  linhaTopo: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  linhaMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  meta: { flexShrink: 1, fontSize: 12 },
  carregarMais: { marginTop: 16 },
});
