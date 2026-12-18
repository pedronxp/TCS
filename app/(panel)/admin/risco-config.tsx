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
  AppHeader, Button, ConfirmSheet, FormField, IconTile, InsetGroup, InsetRow, LoadingState, RiskBadge,
} from '../../../components/ui';
import type { RiskCode } from '../../../components/ui';
import { tcRisk } from '../../../constants/tokens';
import { Spacing, SpacingAlias } from '../../../constants/Spacing';
import { TextStyles } from '../../../constants/Typography';

const STORAGE_KEY = '@risco_config_v1';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

/** Configurações salvas antes da escala atual trazem rótulos antigos. */
const comRotulosOficiais = <T extends { nivel: string }>(itens: T[]) =>
  itens.map(item => ({ ...item, label: riscoLabel(item.nivel) }));

const DEFAULT_CONFIG = [
  { nivel: 'r1', label: 'Risco baixo', cor: tcRisk.r1.fill as string, descricao: 'Monitoramento preventivo', minPontos: 0, maxPontos: 24 },
  { nivel: 'r2', label: 'Risco médio', cor: tcRisk.r2.fill as string, descricao: 'Vistoria técnica necessária', minPontos: 25, maxPontos: 49 },
  { nivel: 'r3', label: 'Risco alto', cor: tcRisk.r3.fill as string, descricao: 'Laudo de engenheiro obrigatório', minPontos: 50, maxPontos: 74 },
  { nivel: 'r4', label: 'Risco muito alto', cor: tcRisk.r4.fill as string, descricao: 'Recomendar interdição imediata', minPontos: 75, maxPontos: 9999 },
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
  const [original, setOriginal] = useState<typeof DEFAULT_CONFIG | null>(null);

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

  /** Passo de 1 ponto nos limites; as validações de faixa seguem em `salvar`. */
  const ajustar = (nivel: string, field: 'minPontos' | 'maxPontos', delta: number) => {
    setConfig(prev => prev.map(c => c.nivel === nivel
      ? { ...c, [field]: Math.max(0, c[field] + delta) }
      : c
    ));
  };
  const iniciarEdicao = () => { setOriginal(config); setEditMode(true); };
  const cancelarEdicao = () => { if (original) setConfig(original); setEditMode(false); };

  const codigoRisco = (nivel: string) => nivel.toUpperCase() as RiskCode;
  const faixaTexto = (item: { minPontos: number; maxPontos: number }) =>
    item.maxPontos === 9999 ? `${item.minPontos}+ pts` : `${item.minPontos}–${item.maxPontos} pts`;

  if (loading) {
    return (
      <View style={[styles.loading, { backgroundColor: theme.background }]}>
        <LoadingState message="Carregando regras de risco..." />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader
        title="Regras de risco"
        backLabel={editMode ? 'Cancelar' : 'Início'}
        backAccessibilityLabel={editMode ? 'Cancelar edição' : undefined}
        onBack={editMode ? cancelarEdicao : () => router.back()}
        actionText={editMode ? (salvando ? 'Salvando…' : 'Salvar') : 'Editar'}
        actionLabel={editMode ? 'Salvar regras' : 'Editar regras'}
        onAction={editMode ? salvar : iniciarEdicao}
        style={{ paddingTop: insets.top + Spacing[2], minHeight: insets.top + 56 }}
      />

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: bottomPad }]} keyboardShouldPersistTaps="handled">
        <View style={styles.cabecalho}>
          <IconTile icon="sliders" color="red" size={44} />
          <View style={{ flex: 1 }}>
            <Text style={[TextStyles.headline, { color: theme.text }]}>Faixas de pontuação</Text>
            <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>
              {syncStatus === 'cloud' ? 'Sincronizado com o município' : syncStatus === 'local' ? 'Carregado deste aparelho' : 'Configuração padrão ativa'}
            </Text>
          </View>
        </View>

        <View style={[styles.aviso, { backgroundColor: theme.warningLight }]}>
          <Feather name="info" size={18} color={theme.warningText} />
          <View style={{ flex: 1 }}>
            <Text style={[TextStyles.subhead, { color: theme.text, fontWeight: '600' }]}>Ainda não entram no cálculo</Text>
            <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>
              O risco da vistoria é definido pelas faixas de cada formulário. Alterar os valores aqui não muda resultados nem laudos.
            </Text>
          </View>
        </View>

        {!editMode ? (
          <InsetGroup header="Escala" footer="A pontuação é a soma dos pesos das respostas. As faixas são contínuas e não se sobrepõem." style={styles.group}>
            <View style={styles.escalaBox}>
              <View style={styles.escalaBarra}>
                {config.map(item => (
                  <View key={item.nivel} style={{ flex: 1, backgroundColor: (tcRisk as any)[item.nivel].fill, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: (tcRisk as any)[item.nivel].onFill ?? '#fff', fontWeight: '700', fontSize: 11 }}>{item.nivel.toUpperCase()}</Text>
                  </View>
                ))}
              </View>
              <View style={styles.escalaMarcas}>
                {config.map((item, i) => (
                  <Text key={item.nivel} style={[TextStyles.caption, { color: theme.textSecondary, flex: 1 }]}>
                    {item.minPontos}{i === config.length - 1 ? '+' : ''}
                  </Text>
                ))}
              </View>
            </View>
          </InsetGroup>
        ) : null}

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
                {(['minPontos', 'maxPontos'] as const).map(field => {
                  const fixo = field === 'minPontos' ? index === 0 : index === config.length - 1;
                  const valor = item[field];
                  return (
                    <View key={field} style={styles.rangeItem}>
                      <Text style={[TextStyles.footnote, { color: theme.textSecondary, marginBottom: 6 }]}>{field === 'minPontos' ? 'Mínimo' : 'Máximo'}</Text>
                      {fixo ? (
                        <Text style={[TextStyles.body, { color: theme.textSecondary }]}>{field === 'maxPontos' ? 'Sem limite · Fixo' : `${valor} · Fixo`}</Text>
                      ) : (
                        <View style={styles.stepper}>
                          <Button label="−" variant="secondary" size="sm" accessibilityLabel={`Diminuir ${field === 'minPontos' ? 'mínimo' : 'máximo'} de ${riscoLabel(item.nivel)}`} onPress={() => ajustar(item.nivel, field, -1)} />
                          <Text style={[TextStyles.headline, { color: theme.text, minWidth: 36, textAlign: 'center' }]}>{valor}</Text>
                          <Button label="+" variant="secondary" size="sm" accessibilityLabel={`Aumentar ${field === 'minPontos' ? 'mínimo' : 'máximo'} de ${riscoLabel(item.nivel)}`} onPress={() => ajustar(item.nivel, field, 1)} />
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            </View>
          </View>
        )) : (
          <InsetGroup header="Faixas de pontuação" separatorInset={58} style={styles.group}>
            {config.map(item => (
              <InsetRow
                key={item.nivel}
                leading={<RiskBadge code={codigoRisco(item.nivel)} size={30} />}
                title={riscoLabel(item.nivel)}
                subtitle={item.descricao}
                value={faixaTexto(item)}
              />
            ))}
          </InsetGroup>
        )}

        {editMode ? (
          <View style={styles.actions}>
            <Button label="Restaurar padrão" variant="secondary" onPress={() => setResetVisible(true)} fullWidth />
          </View>
        ) : null}
      </ScrollView>

      <ConfirmSheet
        visible={resetVisible}
        title="Restaurar regras padrão?"
        description="As faixas voltam a 0–24, 25–49, 50–74 e 75+. A configuração personalizada será removida para todos os administradores do município."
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
  cabecalho: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  aviso: { flexDirection: 'row', gap: 10, padding: 14, borderRadius: SpacingAlias.radiusLg },
  escalaBox: { padding: 16, gap: 6 },
  escalaBarra: { flexDirection: 'row', height: 24, borderRadius: 7, overflow: 'hidden' },
  escalaMarcas: { flexDirection: 'row' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  scroll: { padding: 16, paddingBottom: 60, gap: 14 },
  group: { marginHorizontal: 0 },
  card: { borderRadius: SpacingAlias.radiusLg, padding: 16 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  cardTitle: { ...TextStyles.headline, flex: 1 },
  editorFields: { gap: 14 },
  rangeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  rangeItem: { flex: 1 },
  actions: { gap: 12, marginTop: 4 },
});
