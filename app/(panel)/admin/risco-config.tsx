import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { supabase } from '../../../utils/supabase';
import { riscoLabel } from '../../../utils/riscoUtils';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import {
  AppHeader, Button, ConfirmSheet, FormField, InsetGroup, InsetRow, LoadingState, RiskBadge, StateBanner,
} from '../../../components/ui';
import type { RiskCode } from '../../../components/ui';
import { tcRisk } from '../../../constants/tokens';
import { SpacingAlias } from '../../../constants/Spacing';
import { TextStyles } from '../../../constants/Typography';

const STORAGE_KEY = '@risco_config_v1';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

/** Configurações salvas antes da escala atual trazem rótulos antigos. */
const comRotulosOficiais = <T extends { nivel: string }>(itens: T[]) =>
  itens.map(item => ({ ...item, label: riscoLabel(item.nivel) }));

const DEFAULT_CONFIG = [
  { nivel: 'r1', label: 'Sem risco', cor: tcRisk.r1.fill as string, descricao: 'Monitoramento preventivo', minPontos: 0, maxPontos: 24 },
  { nivel: 'r2', label: 'Risco baixo', cor: tcRisk.r2.fill as string, descricao: 'Vistoria técnica necessária', minPontos: 25, maxPontos: 49 },
  { nivel: 'r3', label: 'Risco médio', cor: tcRisk.r3.fill as string, descricao: 'Laudo de engenheiro obrigatório', minPontos: 50, maxPontos: 74 },
  { nivel: 'r4', label: 'Risco alto', cor: tcRisk.r4.fill as string, descricao: 'Recomendar interdição imediata', minPontos: 75, maxPontos: 9999 },
];

export default function RiscoConfigScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [editMode, setEditMode] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'local' | 'cloud' | null>(null);
  const [resetVisible, setResetVisible] = useState(false);

  useEffect(() => { loadConfig(); }, []);

  const loadConfig = async () => {
    try {
      const stored = await AsyncStorage.getItem(STORAGE_KEY);
      if (stored) {
        const { config: cachedConfig, timestamp } = JSON.parse(stored) as { config: typeof DEFAULT_CONFIG; timestamp: number };
        if (Date.now() - (timestamp || 0) < CACHE_TTL_MS && Array.isArray(cachedConfig)) {
          setConfig(comRotulosOficiais(cachedConfig));
          setSyncStatus('local');
          return;
        }
      }

      if (profile?.municipio) {
        const { data } = await supabase
          .from('risk_configs')
          .select('configuracao')
          .eq('municipio', profile.municipio)
          .single();
        if (data?.configuracao) {
          setConfig(comRotulosOficiais(data.configuracao as typeof DEFAULT_CONFIG));
          await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ config: data.configuracao, timestamp: Date.now() }));
          setSyncStatus('cloud');
        }
      }
    } catch {
      // Mantém a configuração padrão quando cache ou rede não estão disponíveis.
    } finally {
      setLoading(false);
    }
  };

  const salvar = async () => {
    for (let i = 0; i < config.length; i++) {
      if (!config[i].descricao.trim() || config[i].maxPontos < config[i].minPontos) {
        Alert.alert('Configuração inválida', `Revise descrição e intervalo de ${riscoLabel(config[i].nivel)}.`);
        return;
      }
      if (i > 0 && config[i].minPontos !== config[i - 1].maxPontos + 1) {
        Alert.alert(
          'Configuração inválida',
          `O intervalo de ${riscoLabel(config[i].nivel)} deve começar em ${config[i - 1].maxPontos + 1}, sem lacunas ou sobreposição.`,
        );
        return;
      }
    }

    setSalvando(true);
    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ config, timestamp: Date.now() }));
      if (profile?.municipio) {
        const { error } = await supabase.rpc('save_municipio_risk_config', {
          p_configuracao: config,
        });
        if (error) throw error;
        setSyncStatus('cloud');
      }
      setEditMode(false);
      Alert.alert('Regras salvas', profile?.municipio
        ? 'A configuração foi sincronizada com os administradores do município.'
        : 'A configuração foi salva neste aparelho.');
    } catch {
      Alert.alert('Erro', 'Não foi possível salvar as regras de risco.');
    } finally {
      setSalvando(false);
    }
  };

  const confirmarReset = async () => {
    setResetVisible(false);
    try {
      // Servidor primeiro: se falhar, o aparelho continua com as regras de antes (nada fica pela metade).
      if (profile?.municipio) {
        const { error } = await supabase.rpc('reset_municipio_risk_config');
        if (error) throw error;
      }
      setConfig(DEFAULT_CONFIG);
      await AsyncStorage.removeItem(STORAGE_KEY);
      setSyncStatus(null);
      setEditMode(false);
      Alert.alert('Padrão restaurado', 'As regras padrão voltaram a ficar ativas.');
    } catch {
      Alert.alert('Não foi possível restaurar', 'Verifique a conexão e tente de novo. As regras atuais foram mantidas.');
    }
  };

  const updateField = (nivel: string, field: 'minPontos' | 'maxPontos' | 'descricao', value: string) => {
    setConfig(prev => prev.map(c => c.nivel === nivel
      ? { ...c, [field]: field === 'descricao' ? value : parseInt(value, 10) || 0 }
      : c
    ));
  };

  const codigoRisco = (nivel: string) => nivel.toUpperCase() as RiskCode;
  const faixaTexto = (item: { minPontos: number; maxPontos: number }) =>
    `${item.minPontos}–${item.maxPontos === 9999 ? '∞' : item.maxPontos} pts`;

  if (loading) {
    return (
      <View style={[styles.loading, { backgroundColor: theme.background }]}>
        <LoadingState message="Carregando regras de risco..." />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={{ paddingTop: insets.top }}>
        <AppHeader
          title="Regras de risco"
          subtitle="Faixas de pontuação do município"
          onBack={() => router.back()}
          actionIcon={editMode ? 'x' : 'edit-2'}
          actionLabel={editMode ? 'Cancelar edição' : 'Editar regras'}
          onAction={() => setEditMode(!editMode)}
        />
      </View>

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: bottomPad }]} keyboardShouldPersistTaps="handled">
        <StateBanner
          title={syncStatus === 'cloud' ? 'Sincronizado com o município' : syncStatus === 'local' ? 'Configuração carregada do aparelho' : 'Configuração padrão ativa'}
          description="A pontuação é calculada pela soma dos pesos. As faixas precisam ser contínuas e não podem se sobrepor."
          variant={syncStatus === 'local' ? 'warning' : 'info'}
        />
        <StateBanner
          title="Estas faixas ainda não entram no cálculo"
          description="O risco da vistoria é definido pelas faixas de cada formulário. Alterar os valores aqui não muda resultados nem laudos."
          variant="warning"
        />

        {editMode ? config.map((item, index) => (
          <View key={item.nivel} style={[styles.card, { backgroundColor: theme.surface }]}>
            <View style={styles.cardHeader}>
              <RiskBadge code={codigoRisco(item.nivel)} size={30} />
              <Text accessibilityRole="header" style={[styles.cardTitle, { color: theme.text }]}>{riscoLabel(item.nivel)}</Text>
            </View>
            <View style={styles.editorFields}>
              <FormField
                label="Orientação operacional"
                required
                value={item.descricao}
                onChangeText={value => updateField(item.nivel, 'descricao', value)}
                placeholder="Descreva a ação esperada"
              />
              <View style={styles.rangeRow}>
                <FormField
                  label="Mínimo"
                  required
                  containerStyle={styles.rangeItem}
                  value={String(item.minPontos)}
                  onChangeText={value => updateField(item.nivel, 'minPontos', value)}
                  keyboardType="numeric"
                  editable={index > 0}
                />
                <Feather name="arrow-right" size={18} color={theme.textSecondary} style={styles.rangeArrow} />
                <FormField
                  label="Máximo"
                  required
                  containerStyle={styles.rangeItem}
                  value={item.maxPontos === 9999 ? '∞' : String(item.maxPontos)}
                  onChangeText={value => updateField(item.nivel, 'maxPontos', value)}
                  keyboardType="numeric"
                  editable={index < config.length - 1}
                />
              </View>
            </View>
          </View>
        )) : (
          <InsetGroup header="Faixas de pontuação" separatorInset={58} style={styles.group}>
            {config.map(item => (
              <InsetRow
                key={item.nivel}
                leading={<RiskBadge code={codigoRisco(item.nivel)} size={30} />}
                title={`${codigoRisco(item.nivel)} · ${riscoLabel(item.nivel)}`}
                subtitle={item.descricao}
                value={faixaTexto(item)}
              />
            ))}
          </InsetGroup>
        )}

        {editMode ? (
          <View style={styles.actions}>
            <Button label="Salvar regras" variant="primary" size="lg" onPress={salvar} loading={salvando} disabled={salvando} fullWidth />
            <Button label="Restaurar padrão" variant="secondary" onPress={() => setResetVisible(true)} fullWidth />
          </View>
        ) : null}
      </ScrollView>

      <ConfirmSheet
        visible={resetVisible}
        title="Restaurar regras padrão?"
        description="A configuração personalizada deste município será removida para todos os administradores."
        onDismiss={() => setResetVisible(false)}
        actions={[
          { label: 'Restaurar padrão', variant: 'danger', onPress: confirmarReset },
          { label: 'Cancelar', variant: 'ghost', onPress: () => setResetVisible(false) },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loading: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 60, gap: 14 },
  group: { marginHorizontal: 0 },
  card: { borderRadius: SpacingAlias.radiusLg, padding: 16 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  cardTitle: { ...TextStyles.headline, flex: 1 },
  editorFields: { gap: 14 },
  rangeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  rangeItem: { flex: 1 },
  rangeArrow: { marginTop: 39 },
  actions: { gap: 12, marginTop: 4 },
});
