import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../context/ThemeContext';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { TextStyles } from '../../../constants/Typography';
import { AppHeader, Button, EmptyState, InsetGroup, LoadingState, Segmented, Switch } from '../../../components/ui';
import { HitSlop } from '../../../constants/Spacing';
import {
  buscarLayoutDashboard,
  DashboardRole,
  DEFAULT_LAYOUTS,
  LayoutItem,
  normalizarLayout,
  salvarLayoutDashboard,
  WIDGET_SETS,
} from '../../../utils/dashboardLayout';

const ROLE_TABS: { value: DashboardRole; label: string }[] = [
  { value: 'agent', label: 'Agente' },
  { value: 'supervisor', label: 'Supervisor' },
  { value: 'admin', label: 'Admin' },
];

/**
 * Editor de templates do dashboard — admin da org personaliza, por papel,
 * quais blocos aparecem e em que ordem para sua equipe inteira.
 * Precedência: template da org > template global (owner) > padrão do sistema.
 */
export default function PersonalizarDashboardScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const [role, setRole] = useState<DashboardRole>('agent');
  const [layout, setLayout] = useState<LayoutItem[]>(DEFAULT_LAYOUTS.agent);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [sujo, setSujo] = useState(false);

  const carregar = useCallback(async (r: DashboardRole) => {
    setCarregando(true);
    const atual = await buscarLayoutDashboard(r);
    setLayout(atual);
    setCarregando(false);
    setSujo(false);
  }, []);

  useEffect(() => { void carregar(role); }, [carregar, role]);

  const mover = (index: number, direcao: -1 | 1) => {
    const alvo = index + direcao;
    if (alvo < 0 || alvo >= layout.length) return;
    const novo = [...layout];
    [novo[index], novo[alvo]] = [novo[alvo], novo[index]];
    setLayout(novo.map((it, i) => ({ ...it, ordem: i + 1 })));
    setSujo(true);
  };

  const alternar = (index: number) => {
    const novo = [...layout];
    novo[index] = { ...novo[index], visivel: !novo[index].visivel };
    setLayout(novo);
    setSujo(true);
  };

  const salvar = async () => {
    setSalvando(true);
    try {
      await salvarLayoutDashboard(role, layout);
      setSujo(false);
      Alert.alert('Modelo salvo', 'O painel desse papel na sua organização foi atualizado.');
    } catch (e: any) {
      Alert.alert('Erro ao salvar', e?.message || 'Tente novamente.');
    } finally {
      setSalvando(false);
    }
  };

  const restaurar = () => {
    Alert.alert('Restaurar padrão?', 'Volta para o modelo padrão do sistema para este papel.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Restaurar', onPress: () => { setLayout(normalizarLayout(DEFAULT_LAYOUTS[role], role).map(i => ({ ...i, visivel: true }))); setSujo(true); } },
    ]);
  };

  const widgets = WIDGET_SETS[role];
  const itens = layout.map((item, index) => ({ item, index, def: widgets.find(w => w.id === item.widget) })).filter(x => x.def);
  const visiveis = itens.filter(x => x.item.visivel);
  const papelNome = ROLE_TABS.find(t => t.value === role)?.label ?? '';
  const papelArtigo = role === 'agent' ? 'o agente' : role === 'supervisor' ? 'o supervisor' : 'o admin';

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={{ paddingTop: insets.top }}>
        <AppHeader title="Personalizar painel" onBack={() => router.back()} backLabel="Início" />
      </View>

      <View style={styles.tabs}>
        <Segmented options={ROLE_TABS} value={role} onChange={setRole} accessibilityLabel="Editar painel do papel" />
        <Text style={[TextStyles.footnote, styles.nota, { color: theme.textSecondary }]}>
          O modelo vale para toda a organização: quem tiver esse papel verá o painel nesta ordem.
        </Text>
      </View>

      {carregando ? (
        <LoadingState message="Carregando modelo do painel..." />
      ) : (
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottomPad }]}>
          {itens.length === 0 ? (
            <EmptyState icon="layout" title="Nenhum bloco para este papel" description="Restaure o padrão do sistema para voltar aos blocos de sempre." />
          ) : (
            <InsetGroup
              header={`Blocos · ${visiveis.length} de ${itens.length} visíveis`}
              footer="De cima para baixo. Avisos automáticos, como o de modo offline, aparecem sempre. Ordem aplicada: modelo da organização, depois modelo global, depois padrão do sistema."
              separatorInset={60}
            >
              {itens.map(({ item, index, def }) => (
                <View key={item.widget} style={styles.item}>
                  <View style={styles.ordemCol}>
                    <Pressable onPress={() => mover(index, -1)} disabled={index === 0} style={styles.seta}
                      accessibilityRole="button" accessibilityLabel={`Mover ${def!.nome} para cima`}
                      accessibilityState={{ disabled: index === 0 }}>
                      <Feather name="chevron-up" size={18} color={index === 0 ? theme.textTertiary : theme.primaryText} />
                    </Pressable>
                    <Pressable onPress={() => mover(index, 1)} disabled={index === layout.length - 1} style={styles.seta}
                      accessibilityRole="button" accessibilityLabel={`Mover ${def!.nome} para baixo`}
                      accessibilityState={{ disabled: index === layout.length - 1 }}>
                      <Feather name="chevron-down" size={18} color={index === layout.length - 1 ? theme.textTertiary : theme.primaryText} />
                    </Pressable>
                  </View>
                  <View style={styles.info}>
                    <Text style={[TextStyles.body, { color: item.visivel ? theme.text : theme.textSecondary }]}>{def!.nome}</Text>
                    <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>{def!.descricao}</Text>
                  </View>
                  <Switch
                    value={item.visivel}
                    onValueChange={() => alternar(index)}
                    accessibilityLabel={`Mostrar ${def!.nome}`}
                  />
                </View>
              ))}
            </InsetGroup>
          )}

          <View style={styles.padded}>
            <View style={styles.secaoTopo}>
              <Text accessibilityRole="header" style={[TextStyles.title3, { color: theme.text }]}>Prévia</Text>
              <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>{papelNome}</Text>
            </View>
            <View style={[styles.previa, { borderColor: theme.borderStrong, backgroundColor: theme.background }]} accessible accessibilityLabel={`Prévia do painel: ${visiveis.map(v => v.def!.nome).join(', ') || 'nenhum bloco visível'}`}>
              <View style={[styles.previaAlca, { backgroundColor: theme.divider }]} />
              <Text style={[TextStyles.title2, { color: theme.text, fontWeight: '700' }]}>Início</Text>
              <Text style={[TextStyles.caption, { color: theme.textSecondary, marginBottom: 6 }]}>{`Como ${papelArtigo} verá o painel`}</Text>
              {visiveis.length === 0 ? (
                <Text style={[TextStyles.footnote, { color: theme.textSecondary, paddingVertical: 12 }]}>Nenhum bloco visível.</Text>
              ) : visiveis.map(({ item, def }, i) => (
                <View key={item.widget} style={[styles.previaBloco, { backgroundColor: theme.surface }]}>
                  <Text style={[TextStyles.footnote, { color: theme.text, fontWeight: '600' }]}>{def!.nome}</Text>
                  <View style={[styles.previaLinha, { width: i % 2 ? '62%' : '82%', backgroundColor: theme.sunken }]} />
                  <View style={[styles.previaLinha, { width: i % 2 ? '84%' : '54%', backgroundColor: theme.sunken }]} />
                </View>
              ))}
            </View>
          </View>

          <View style={[styles.padded, styles.acoes]}>
            <Button
              label={sujo ? 'Salvar modelo' : 'Modelo salvo'}
              onPress={() => void salvar()}
              loading={salvando}
              disabled={!sujo}
              fullWidth
            />
            <Pressable onPress={restaurar} style={styles.restaurar} accessibilityRole="button" hitSlop={HitSlop}>
              <Text style={[TextStyles.body, { color: theme.primaryText, fontWeight: '600' }]}>Restaurar padrão</Text>
            </Pressable>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabs: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 4 },
  nota: { marginTop: 8, paddingHorizontal: 20 },
  content: { paddingTop: 16, gap: 24 },
  padded: { marginHorizontal: 16 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 16, paddingLeft: 4, paddingVertical: 4, minHeight: 60 },
  ordemCol: { alignItems: 'center', width: 44 },
  seta: { width: 44, height: 26, alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1, minWidth: 0 },
  secaoTopo: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 4, marginBottom: 8 },
  previa: { borderWidth: 1, borderRadius: 24, padding: 14, paddingTop: 10, gap: 8 },
  previaAlca: { alignSelf: 'center', width: 72, height: 5, borderRadius: 3, marginBottom: 6 },
  previaBloco: { borderRadius: 10, padding: 12, gap: 6 },
  previaLinha: { height: 5, borderRadius: 3 },
  acoes: { gap: 8 },
  restaurar: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
