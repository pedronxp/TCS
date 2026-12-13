import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../context/ThemeContext';
import { supabase } from '../../../utils/supabase';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { AppHeader, EmptyState, ErrorState, LoadingState } from '../../../components/ui';
import { InsetGroup, InsetRow } from '../../../components/ui/InsetGroup';
import { RiskBadge, RISK_LABELS, type RiskCode } from '../../../components/ui/RiskBadge';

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

// Inclui os valores legados do banco (baixo = r1, medio = r2, alto = r3).
const RISCO_CODE: Record<string, RiskCode> = { r1: 'R1', r2: 'R2', r3: 'R3', r4: 'R4', baixo: 'R1', medio: 'R2', alto: 'R3' };

export default function QeFilaScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const [itens, setItens] = useState<FilaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const carregar = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true); else setLoading(true);
    setErro(null);
    try {
      const { data, error } = await supabase.rpc('qe_fila');
      if (error) throw error;
      setItens((data ?? []) as FilaItem[]);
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

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={{ paddingTop: insets.top }}>
        <AppHeader
          title="Revisão de qualidade"
          subtitle={`${itens.length} vistoria${itens.length === 1 ? '' : 's'} aguardando análise`}
          onBack={goBack}
        />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottomPad }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void carregar(true)} tintColor={theme.primary} />}
      >
        {itens.length === 0 ? (
          <EmptyState
            icon="check-circle"
            title="Fila vazia"
            description="Nenhuma vistoria pendente disponível para seu perfil. Confira a sincronização no aparelho de origem e o escopo da sua conta."
          />
        ) : (
          <InsetGroup separatorInset={64}>
            {itens.map(item => {
              const code = RISCO_CODE[item.nivel_risco ?? ''];
              const risco = code ? RISK_LABELS[code] : (item.nivel_risco ?? 'Risco n/d');
              const data = item.data_vistoria ? new Date(item.data_vistoria).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
              return (
                <InsetRow
                  key={item.revisao_id}
                  leading={code ? <RiskBadge code={code} /> : undefined}
                  title={item.agente_nome ?? 'Agente'}
                  subtitle={`${risco} · ${data}\n${item.endereco ?? 'Endereço não informado'}`}
                  value={item.ciclo > 1 ? `ciclo ${item.ciclo} ↻` : undefined}
                  chevron
                  accessibilityHint="Abre a revisão desta vistoria"
                  onPress={() => router.push({ pathname: '/(panel)/qe/[id]', params: { id: item.revisao_id } })}
                />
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
});
