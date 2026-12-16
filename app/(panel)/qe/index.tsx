import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../context/ThemeContext';
import { supabase } from '../../../utils/supabase';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { AppHeader, Badge, EmptyState, ErrorState, LoadingState, Segmented } from '../../../components/ui';
import { getNavTabs, useNavTabsInput } from '../../../components/BottomNavBar';
import { InsetGroup } from '../../../components/ui/InsetGroup';
import { RiskBadge, type RiskCode } from '../../../components/ui/RiskBadge';
import { riscoParaRevisao } from '../../../utils/riscoUtils';
import { Pressable, Text } from 'react-native';
import { TextStyles } from '../../../constants/Typography';

interface FilaItem {
  revisao_id: string;
  vistoria_id: string;
  ciclo: number;
  agente_nome: string | null;
  endereco: string | null;
  nivel_risco: string | null;
  data_vistoria: string | null;
  criado_em: string;
}

// A qe_fila não devolve a metodologia; sem ela a árvore apareceria como R1–R4.
interface Metodologia {
  id: string;
  formularioId: string | null;
  calculoRisco: unknown;
  pontuacaoTotal: number | null;
}

export default function QeFilaScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const [itens, setItens] = useState<FilaItem[]>([]);
  const [metodologias, setMetodologias] = useState<Record<string, Metodologia>>({});
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [aba, setAba] = useState<'aguardando' | 'reenvios'>('aguardando');
  // Qualidade é aba raiz para quem a tem na barra: sem seta de voltar.
  const navInput = useNavTabsInput();
  const ehAba = navInput ? getNavTabs(navInput).some(t => t.key === 'qe') : false;

  const carregar = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true); else setLoading(true);
    setErro(null);
    try {
      const { data, error } = await supabase.rpc('qe_fila');
      if (error) throw error;
      const fila = (data ?? []) as FilaItem[];
      const porVistoria: Record<string, Metodologia> = {};
      if (fila.length > 0) {
        // Falha aqui não esconde a fila: o risco cai para o nível gravado.
        const { data: vistorias } = await supabase
          .from('vistorias')
          .select('id, "formularioId", "calculoRisco", "pontuacaoTotal"')
          .in('id', fila.map(item => item.vistoria_id));
        for (const v of (vistorias ?? []) as Metodologia[]) porVistoria[v.id] = v;
      }
      setMetodologias(porVistoria);
      setItens(fila);
    } catch {
      setErro('Não foi possível carregar a fila de qualidade.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void carregar(); }, [carregar]));

  const goBack = () => router.canGoBack() ? router.back() : router.replace('/(panel)/dashboard');
  if (loading || erro) return <View style={[styles.container, { backgroundColor: theme.background }]}>
    <View style={{ paddingTop: insets.top }}><AppHeader title="Revisão de qualidade" onBack={goBack} /></View>
    {loading ? <LoadingState message="Carregando fila de qualidade..." /> : <ErrorState message={erro!} onRetry={() => void carregar(true)} />}
  </View>;

  const reenvios = itens.filter(item => item.ciclo > 1);
  const visiveis = aba === 'reenvios' ? reenvios : itens;
  const subtitulo = `${itens.length} vistoria${itens.length === 1 ? '' : 's'} aguardando análise`;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {ehAba ? (
        <AppHeader title="Qualidade" subtitle={subtitulo} large actionIcon="refresh-cw" actionLabel="Atualizar fila" onAction={() => void carregar(true)} style={{ paddingTop: insets.top }} />
      ) : (
        <View style={{ paddingTop: insets.top }}>
          <AppHeader title="Revisão de qualidade" subtitle={subtitulo} onBack={goBack} />
        </View>
      )}

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottomPad }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void carregar(true)} tintColor={theme.primary} />}
      >
        {itens.length > 0 ? (
          <View style={styles.segmento}>
            <Segmented
              accessibilityLabel="Filtrar fila"
              value={aba}
              onChange={setAba}
              options={[
                { value: 'aguardando', label: `Aguardando · ${itens.length}` },
                { value: 'reenvios', label: `Reenvios · ${reenvios.length}` },
              ]}
            />
          </View>
        ) : null}
        {visiveis.length === 0 ? (
          itens.length > 0 ? (
            <EmptyState icon="inbox" title="Nenhum reenvio" description="Nenhuma vistoria devolvida voltou para nova análise." />
          ) : (
          <EmptyState
            icon="check-circle"
            title="Fila vazia"
            description="Nenhuma vistoria pendente disponível para seu perfil. Confira a sincronização no aparelho de origem e o escopo da sua conta."
          />
          )
        ) : (
          <InsetGroup separatorInset={64} header={`Pendentes · ${visiveis.length}`} footer="Mais antigas primeiro. Toque para conferir; devolver exige o motivo.">
            {visiveis.map(item => {
              const metodologia = metodologias[item.vistoria_id];
              const risco = riscoParaRevisao({
                formularioId: metodologia?.formularioId,
                pontuacao: metodologia?.pontuacaoTotal,
                nivelRisco: item.nivel_risco,
                calculoRisco: metodologia?.calculoRisco,
              });
              const dataCurta = item.data_vistoria ? new Date(item.data_vistoria).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '') : '—';
              return (
                <Pressable
                  key={item.revisao_id}
                  style={({ pressed }) => [styles.linha, pressed && { backgroundColor: theme.sunken }]}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.agente_nome ?? 'Agente'}, ${item.endereco ?? 'Endereço não informado'}, ${risco.label}${item.ciclo > 1 ? `, ciclo ${item.ciclo}` : ''}`}
                  accessibilityHint="Abre a revisão desta vistoria"
                  onPress={() => router.push({ pathname: '/(panel)/qe/[id]', params: { id: item.revisao_id } })}
                >
                  {risco.code ? <RiskBadge code={risco.code.toUpperCase() as RiskCode} /> : null}
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={styles.linhaTopo}>
                      <Text style={[TextStyles.body, { color: theme.text, fontWeight: '600', flexShrink: 1 }]} numberOfLines={1}>{item.agente_nome ?? 'Agente'}</Text>
                      <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>{dataCurta}</Text>
                    </View>
                    <Text style={[TextStyles.subhead, { color: theme.textSecondary }]} numberOfLines={2}>{item.endereco ?? 'Endereço não informado'}</Text>
                    <View style={styles.linhaTopo}>
                      <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>{risco.label}</Text>
                      {item.ciclo > 1 ? <Badge label={`Ciclo ${item.ciclo}`} variant="warning" size="sm" /> : null}
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </InsetGroup>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingVertical: 16 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  linhaTopo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  segmento: { paddingHorizontal: 16, paddingBottom: 12 },
});
