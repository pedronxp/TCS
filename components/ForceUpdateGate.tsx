import { usePathname } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Spacing } from '../constants/Spacing';
import { TextStyles } from '../constants/Typography';
import { useAppUpdate } from '../context/AppUpdateContext';
import { useTheme } from '../context/ThemeContext';
import { followInspection, formatMegabytes, NO_INSPECTION } from '../utils/appUpdateRules';
import { OpeningBoot, ProductIdentity } from './brand';
import { InsetGroup, InsetRow } from './ui';
import { ReleaseNotes } from './update/ReleaseNotes';
import { UpdateActions } from './update/UpdateActions';

/**
 * Tela da atualização obrigatória. Espera a vistoria em andamento terminar, não deixa começar outra
 * e não prende quem está sem internet.
 * A mensagem de app_update_config fica só para as versões antigas instaladas: aqui o texto é do app.
 */
export function ForceUpdateGate({ children }: { children: ReactNode }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const update = useAppUpdate();
  const blocking = Boolean(update?.decision?.mustUpdate && !update.continuingOffline);
  const [flow, setFlow] = useState(NO_INSPECTION);
  // Ajuste durante a renderização: a decisão precisa valer já nesta tela, antes de desmontar o que está aberto.
  const next = update?.checked ? followInspection(flow, pathname, blocking) : flow;
  if (next.path !== flow.path || next.active !== flow.active || next.finishing !== flow.finishing) setFlow(next);

  if (!update) return <>{children}</>;
  if (!update.checked) return <OpeningBoot />;
  const { decision } = update;
  if (!decision || !blocking || next.active) return <>{children}</>;

  const { installed, config } = decision;
  const size = config?.apkSizeBytes ? formatMegabytes(config.apkSizeBytes) : null;
  return (
    <View style={[styles.container, { backgroundColor: theme.background, paddingBottom: Math.max(insets.bottom, Spacing[5]) }]}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + Spacing[5] }]}>
        <ProductIdentity variant="compact" />
        <View>
          <Text accessibilityRole="header" style={[TextStyles.title2, { color: theme.text }]}>Atualização necessária</Text>
          <Text style={[TextStyles.subhead, styles.message, { color: theme.textSecondary }]}>
            Esta versão do TCS não é mais aceita. Atualize para continuar. Suas vistorias ficam guardadas no aparelho.
          </Text>
        </View>
        <InsetGroup style={styles.group}>
          <InsetRow title="Instalada" value={installed.version} />
          <InsetRow title="Nova" value={[config?.latestVersion, size].filter(Boolean).join(' · ')} />
        </InsetGroup>
        <ReleaseNotes notes={config?.releaseNotes} />
      </ScrollView>
      <View style={styles.actions}><UpdateActions mandatory /></View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: Spacing[4], paddingBottom: Spacing[4], gap: Spacing[6] },
  message: { marginTop: 6 },
  group: { marginHorizontal: 0 },
  actions: { paddingHorizontal: Spacing[4], paddingTop: Spacing[3], gap: Spacing[3] },
});
