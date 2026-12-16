import React from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useOwnerExperience } from '../context/OwnerExperienceContext';
import { useTheme } from '../context/ThemeContext';
import { TextStyles } from '../constants/Typography';
import { IconTile, InsetGroup, StateBanner } from './ui';

type Modo = 'follow' | 'operate';

const OPCOES: { modo: Modo; titulo: string; descricao: string; icon: React.ComponentProps<typeof Feather>['name']; color: 'teal' | 'blue' }[] = [
  { modo: 'follow', titulo: 'Acompanhar', descricao: 'Indicadores e acompanhamento no celular; administração pelo painel web.', icon: 'bar-chart-2', color: 'teal' },
  { modo: 'operate', titulo: 'Administrar e operar', descricao: 'Vistorias, revisão de qualidade, contas, equipe e decisões administrativas pelo celular.', icon: 'zap', color: 'blue' },
];

// O que o Início do proprietário mostra em cada modo (mesma regra de app/(panel)/internal/index.tsx).
const RECURSOS: { titulo: string; acompanhar: boolean }[] = [
  { titulo: 'Indicadores e exige atenção', acompanhar: true },
  { titulo: 'Vistoria de teste', acompanhar: true },
  { titulo: 'Minha conta', acompanhar: true },
  { titulo: 'Administrar TCS', acompanhar: false },
  { titulo: 'Qualidade · revisar vistorias', acompanhar: false },
  { titulo: 'Vistorias e laudos', acompanhar: false },
  { titulo: 'Equipe interna e tokens', acompanhar: false },
  { titulo: 'Nova vistoria e mapa tático', acompanhar: false },
];

export function OwnerExperienceChoice() {
  const { theme } = useTheme();
  const { mode, loading, saving, error, reload, choose } = useOwnerExperience();
  const select = async (next: Modo) => {
    if (saving) return;
    try { await choose(next); }
    catch { Alert.alert('Modo não salvo', 'Confira a conexão e tente novamente. Sua escolha anterior foi preservada.'); }
  };
  const marca = (sim: boolean, destaque = false) => sim
    ? <Feather name="check" size={18} color={destaque ? theme.primaryText : theme.successText} />
    : <Text style={[TextStyles.body, { color: theme.textTertiary }]}>—</Text>;

  return <View style={styles.content}>
    <View style={styles.heroi}>
      <IconTile icon="sliders" color="purple" size={56} />
      <Text accessibilityRole="header" style={[TextStyles.title2, styles.centro, { color: theme.text }]}>Como você quer usar o app?</Text>
      <Text style={[TextStyles.subhead, styles.centro, { color: theme.textSecondary }]}>Você continua sendo o proprietário. Escolha a experiência deste celular e mude quando quiser no perfil.</Text>
    </View>

    {loading ? <ActivityIndicator color={theme.primary} /> : error ? <View style={styles.padded}>
      <StateBanner variant="warning" title="Modo não carregado" description={error} actionLabel="Tentar novamente" onAction={() => void reload()} />
    </View> : <InsetGroup separatorInset={60} footer={mode ? `Atual: ${mode === 'operate' ? 'administrar e operar' : 'acompanhar'}.` : undefined}>
      {OPCOES.map(opcao => {
        const ativo = mode === opcao.modo;
        return <Pressable
          key={opcao.modo}
          accessibilityRole="radio"
          accessibilityState={{ checked: ativo, disabled: saving }}
          accessibilityLabel={`${opcao.titulo}. ${opcao.descricao}`}
          disabled={saving}
          onPress={() => void select(opcao.modo)}
          style={({ pressed }) => [styles.opcao, pressed && { backgroundColor: theme.sunken }]}
        >
          <IconTile icon={opcao.icon} color={opcao.color} size={36} />
          <View style={styles.flex}>
            <Text style={[TextStyles.headline, { color: theme.text }]}>{opcao.titulo}</Text>
            <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>{opcao.descricao}</Text>
          </View>
          <View style={[styles.radio, { borderColor: ativo ? theme.primary : theme.borderStrong, backgroundColor: ativo ? theme.primary : 'transparent' }]}>
            {ativo ? <Feather name="check" size={14} color={theme.onPrimary} /> : null}
          </View>
        </Pressable>;
      })}
    </InsetGroup>}
    {saving ? <ActivityIndicator accessibilityLabel="Salvando modo" color={theme.primary} /> : null}

    <View>
      <Text accessibilityRole="header" style={[TextStyles.title3, styles.secao, { color: theme.text }]}>O que aparece no Início</Text>
      <InsetGroup separatorInset={16}>
        <View style={styles.tabela}>
          <Text style={[TextStyles.footnote, styles.flex, styles.celula, { color: theme.textSecondary }]}>Recurso</Text>
          <Text style={[TextStyles.footnote, styles.coluna, { color: theme.textSecondary }]}>Acompanhar</Text>
          <View style={[styles.coluna, styles.operar, { backgroundColor: theme.primarySubtle }]}><Text style={[TextStyles.footnote, { color: theme.primaryText }]}>Operar</Text></View>
        </View>
        {RECURSOS.map(recurso => (
          <View key={recurso.titulo} style={styles.tabela} accessible accessibilityLabel={`${recurso.titulo}: ${recurso.acompanhar ? 'nos dois modos' : 'só em administrar e operar'}`}>
            <Text style={[TextStyles.body, styles.flex, styles.celula, { color: theme.text }]}>{recurso.titulo}</Text>
            <View style={styles.coluna}>{marca(recurso.acompanhar)}</View>
            <View style={[styles.coluna, styles.operar, { backgroundColor: theme.primarySubtle }]}>{marca(true, true)}</View>
          </View>
        ))}
      </InsetGroup>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  content: { paddingVertical: 16, gap: 24 },
  padded: { paddingHorizontal: 16 },
  flex: { flex: 1 },
  heroi: { alignItems: 'center', gap: 8, paddingHorizontal: 24 },
  centro: { textAlign: 'center' },
  opcao: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  secao: { marginHorizontal: 20, marginBottom: 8 },
  tabela: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 16, minHeight: 44 },
  celula: { paddingVertical: 10 },
  operar: { alignSelf: 'stretch', justifyContent: 'center' },
  coluna: { width: 88, alignItems: 'center', textAlign: 'center' },
});
