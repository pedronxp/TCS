import React, { useEffect, useState } from 'react';
import {
  View, StyleSheet, ScrollView,
  ActivityIndicator
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useTheme } from '../../context/ThemeContext';
import { supabase } from '../../utils/supabase';
import { logger } from '../../utils/logger';
import { resolverApresentacaoRisco } from '../../utils/riscoUtils';
import { formatarData } from '../../utils/htmlUtils';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabPadding } from '../../utils/useBottomTabPadding';
import { AppHeader, EmptyState, IconTile, InsetGroup, InsetRow, MetricCard, RiskBadge, Segmented, type RiskCode } from '../../components/ui';

type FiltroRisco = 'todos' | 'alto' | 'medio' | 'baixo';


export default function AgenteVistoriasScreen() {
  const { uid } = useLocalSearchParams<{ uid: string }>();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const [loading, setLoading] = useState(true);
  const [agente, setAgente] = useState<any>(null);
  const [vistorias, setVistorias] = useState<any[]>([]);
  const [filtro, setFiltro] = useState<FiltroRisco>('todos');

  useEffect(() => { loadData(); }, [uid]);

  const loadData = async () => {
    if (!uid) return;
    setLoading(true);
    try {
      const [agenteRes, vistoriasRes] = await Promise.all([
        supabase.rpc('get_operational_user', { p_uid: uid }),
        supabase
          .from('vistorias')
          .select('id, nivelRisco, endereco, dataVistoria, pontuacaoTotal, formularioId, calculoRisco')
          .eq('agenteUid', uid)
          .order('dataVistoria', { ascending: false }),
      ]);
      let supervisores = '';
      const { data: atribuicoes } = await supabase
        .from('atribuicoes')
        .select('supervisor_uid')
        .eq('agente_uid', uid);

      const supervisorUids = (atribuicoes || [])
        .map((a: any) => a.supervisor_uid)
        .filter(Boolean);

      if (supervisorUids.length > 0) {
        const { data: supervisoresData } = await supabase.rpc('list_operational_users', {
          p_role: 'supervisor', p_municipio: null, p_include_unapproved: false, p_offset: 0, p_limit: 500,
        });

        supervisores = (supervisoresData || [])
          .filter((s: any) => supervisorUids.includes(s.uid))
          .map((s: any) => s.name)
          .filter(Boolean)
          .join(', ');
      }

      setAgente({ ...(agenteRes.data || {}), supervisores });
      setVistorias(vistoriasRes.data || []);
    } catch (e) {
      logger.error('system', 'Erro ao carregar agente', { erro: String(e) });
    } finally {
      setLoading(false);
    }
  };

  const filtradas = vistorias.filter(v => {
    if (filtro === 'todos') return true;
    if (filtro === 'alto') return v.nivelRisco === 'r3' || v.nivelRisco === 'r4' || v.nivelRisco === 'alto';
    if (filtro === 'medio') return v.nivelRisco === 'r2' || v.nivelRisco === 'medio';
    return v.nivelRisco === 'r1' || v.nivelRisco === 'baixo';
  });

  const total = vistorias.length;
  const alto = vistorias.filter(v => v.nivelRisco === 'r3' || v.nivelRisco === 'r4' || v.nivelRisco === 'alto').length;
  const medio = vistorias.filter(v => v.nivelRisco === 'r2' || v.nivelRisco === 'medio').length;
  const baixo = vistorias.filter(v => v.nivelRisco === 'r1' || v.nivelRisco === 'baixo').length;

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background, justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={{ paddingTop: insets.top }}>
        <AppHeader
          title={agente?.name || 'Agente'}
          subtitle={`${agente?.municipio || 'Município não informado'} · ${total} vistorias`}
          onBack={() => router.back()}
          actionIcon="refresh-cw"
          actionLabel="Atualizar agente"
          onAction={() => void loadData()}
        />
      </View>

      {/* Stats do agente */}
      <View style={styles.statsGrid}>
        {[
          { label: 'Total', value: total, tone: 'primary' as const },
          { label: 'R3 e R4', value: alto, tone: 'danger' as const },
          { label: 'Risco médio', value: medio, tone: 'warning' as const },
          { label: 'Risco baixo', value: baixo, tone: 'success' as const },
        ].map(s => (
          <MetricCard key={s.label} {...s} style={styles.metricCard} />
        ))}
      </View>

      {!!agente?.supervisores && (
        <InsetGroup separatorInset={58} style={styles.supervisorBar}>
          <InsetRow title="Supervisor" subtitle={agente.supervisores} leading={<IconTile icon="shield" />} />
        </InsetGroup>
      )}

      <Segmented
        accessibilityLabel="Filtrar por risco"
        style={styles.filterBar}
        value={filtro}
        onChange={setFiltro}
        options={[
          { value: 'todos', label: 'Todos' },
          { value: 'alto', label: 'R3 e R4' },
          { value: 'medio', label: 'Risco médio' },
          { value: 'baixo', label: 'Risco baixo' },
        ]}
      />

      <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}>
        {filtradas.length === 0 ? (
          <EmptyState icon="clipboard" title="Nenhuma vistoria encontrada" description="Altere o filtro ou aguarde novos registros deste agente." />
        ) : (
          <InsetGroup separatorInset={64}>
            {filtradas.map(v => {
              const apresentacao = resolverApresentacaoRisco({ formularioId: v.formularioId, pontuacao: v.pontuacaoTotal, nivelRisco: v.nivelRisco, calculoRisco: v.calculoRisco });
              const codigo = v.formularioId !== 'avaliacao_arvore_cbmmg_v1' && /^r[1-4]$/i.test(v.nivelRisco || '') ? String(v.nivelRisco).toUpperCase() as RiskCode : null;
              return (
                <InsetRow
                  key={v.id}
                  title={v.endereco || 'Endereço não informado'}
                  subtitle={`${apresentacao.label} · ${formatarData(v.dataVistoria)}${v.pontuacaoTotal ? ` · ${v.pontuacaoTotal} pts` : ''}`}
                  leading={codigo ? <RiskBadge code={codigo} /> : <IconTile icon="alert-circle" color="gray" size={36} />}
                  onPress={() => router.push(`/(panel)/inspecoes/${v.id}`)}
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
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, padding: 16 },
  metricCard: { flexGrow: 1, flexBasis: '46%' },
  supervisorBar: { marginBottom: 12 },
  filterBar: { marginHorizontal: 16, marginBottom: 8 },
  scrollContent: { paddingTop: 8, paddingBottom: 60 },
});
