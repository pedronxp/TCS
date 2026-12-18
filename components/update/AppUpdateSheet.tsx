import { Feather } from '@expo/vector-icons';
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Spacing } from '../../constants/Spacing';
import { TextStyles } from '../../constants/Typography';
import { useAppUpdate } from '../../context/AppUpdateContext';
import { useTheme } from '../../context/ThemeContext';
import { formatMegabytes } from '../../utils/appUpdateRules';
import { Button, FormSheet, IconTile, StateBanner } from '../ui';
import { ReleaseNotes } from './ReleaseNotes';
import { UpdateActions } from './UpdateActions';

/** Folha "Atualização": aberta pela faixa do Início, pelo Perfil e pelo toque na notificação. */
export function AppUpdateSheet() {
  const { theme } = useTheme();
  const update = useAppUpdate();
  if (!update) return null;
  const { decision, available, checking, fromCache } = update;
  const config = decision?.config;

  return (
    <FormSheet visible={update.sheetOpen} title="Atualização" cancelLabel="Fechar" onCancel={update.closeSheet} actions={available ? <UpdateActions /> : undefined}>
      {available && decision && config ? (
        <>
          <View style={styles.head}>
            <IconTile icon="download-cloud" color="blue" size={44} />
            <View style={styles.copy}>
              <Text style={[TextStyles.title3, { color: theme.text }]}>{`TCS ${config.latestVersion}`}</Text>
              <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>
                {[`Você usa a ${decision.installed.version}`, config.apkSizeBytes ? formatMegabytes(config.apkSizeBytes) : null].filter(Boolean).join(' · ')}
              </Text>
            </View>
          </View>
          <ReleaseNotes notes={config.releaseNotes} />
        </>
      ) : checking ? (
        <ActivityIndicator size="large" color={theme.primary} accessibilityLabel="Procurando atualização" style={styles.center} />
      ) : fromCache || !decision ? (
        <>
          <StateBanner variant="warning" title="Não foi possível verificar" description="Confira a conexão e tente de novo." />
          <Button fullWidth variant="ghost" onPress={() => void update.check()}>Verificar novamente</Button>
        </>
      ) : (
        <View style={styles.center}>
          <Feather name="check-circle" size={40} color={theme.success} />
          <Text style={[TextStyles.title3, styles.upToDate, { color: theme.text }]}>O app está atualizado</Text>
          <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>{`Você usa a versão ${decision.installed.version}, a mais recente.`}</Text>
        </View>
      )}
    </FormSheet>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing[3], paddingHorizontal: Spacing[1], marginBottom: Spacing[2] },
  copy: { flex: 1 },
  center: { alignItems: 'center', paddingVertical: Spacing[6], gap: Spacing[2] },
  upToDate: { marginTop: Spacing[2] },
});
