import { Feather } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { TabularNums, TextStyles } from '../../constants/Typography';
import { Spacing } from '../../constants/Spacing';
import { useAppUpdate } from '../../context/AppUpdateContext';
import { useConnectivity } from '../../context/ConnectivityContext';
import { useTheme } from '../../context/ThemeContext';
import type { DownloadProgress } from '../../services/AppUpdateInstaller';
import { formatMegabytes } from '../../utils/appUpdateRules';
import { Button, StateBanner } from '../ui';
import { ProgressBar } from '../ui/ProgressBar';

export function progressLabel({ received, total }: DownloadProgress): string {
  if (!received) return total ? formatMegabytes(total) : '';
  return total ? `${Math.round(received / 1_000_000)} de ${formatMegabytes(total)}` : formatMegabytes(received);
}

/** Botões e avisos de cada fase do download. Os mesmos na folha e na tela obrigatória. */
export function UpdateActions({ mandatory = false }: { mandatory?: boolean }) {
  const { theme } = useTheme();
  const { isConnected, isOnlineReal } = useConnectivity();
  const update = useAppUpdate();
  if (!update) return null;
  const { phase, progress } = update;

  const browser = (
    <Button variant="ghost" fullWidth onPress={() => void update.openInBrowser()} iconLeft={<Feather name="external-link" size={17} color={theme.text} />}>
      Baixar pelo navegador
    </Button>
  );
  const note = (text: string) => <Text style={[TextStyles.footnote, styles.note, { color: theme.textSecondary }]}>{text}</Text>;

  if (phase === 'downloading') {
    return (
      <>
        <View style={styles.progress}>
          <View style={styles.progressRow}>
            <Text style={[TextStyles.subhead, styles.progressTitle, { color: theme.text }]}>Baixando…</Text>
            <Text style={[TextStyles.subhead, TabularNums, { color: theme.textSecondary }]}>{progressLabel(progress)}</Text>
          </View>
          <ProgressBar height={6} value={progress.total ? progress.received / progress.total : 0} />
        </View>
        <Button variant="ghost" fullWidth onPress={update.cancelDownload}>Cancelar</Button>
        {note(mandatory ? 'Deixe o app aberto até terminar.' : 'Você pode fechar esta folha e continuar usando o app.')}
      </>
    );
  }

  if (phase === 'ready') {
    return (
      <>
        <StateBanner variant="success" title="Download concluído" description="O Android vai pedir a sua confirmação. Na primeira vez, permita a instalação pelo TCS." />
        <Button size="lg" fullWidth onPress={() => void update.install()}>Instalar</Button>
      </>
    );
  }

  if (phase === 'installError') {
    return (
      <>
        <StateBanner variant="danger" title="O instalador não abriu" description="Tente de novo ou baixe pelo navegador." />
        <Button size="lg" fullWidth onPress={() => void update.install()}>Tentar de novo</Button>
        {browser}
      </>
    );
  }

  if (!isConnected || !isOnlineReal) {
    return (
      <>
        <StateBanner
          variant="warning"
          title="Sem conexão"
          description={mandatory
            ? 'Conecte-se para baixar a nova versão. Até lá, você pode continuar a vistoria.'
            : 'Conecte-se para baixar. Enquanto isso, pode usar o app normalmente.'}
        />
        <Button size="lg" fullWidth disabled onPress={() => undefined} iconLeft={<Feather name="download" size={18} color={theme.textTertiary} />}>Baixar atualização</Button>
        {mandatory ? <Button variant="ghost" fullWidth onPress={update.continueOffline}>Continuar sem internet</Button> : null}
      </>
    );
  }

  if (phase === 'downloadError') {
    return (
      <>
        <StateBanner variant="danger" title="O download não terminou" description="Confira a conexão e o espaço livre no aparelho e tente de novo." />
        <Button size="lg" fullWidth onPress={() => void update.download()} iconLeft={<Feather name="refresh-cw" size={18} color={theme.onPrimary} />}>Tentar de novo</Button>
        {browser}
      </>
    );
  }

  return (
    <>
      <Button size="lg" fullWidth onPress={() => void update.download()} iconLeft={<Feather name="download" size={18} color={theme.onPrimary} />}>Baixar atualização</Button>
      {mandatory ? (
        <Button variant="ghost" fullWidth loading={update.checking} onPress={() => void update.check()} iconLeft={<Feather name="refresh-cw" size={17} color={theme.text} />}>Verificar novamente</Button>
      ) : note('Suas vistorias continuam guardadas no aparelho.')}
    </>
  );
}

const styles = StyleSheet.create({
  note: { textAlign: 'center' },
  progress: { gap: Spacing[2] },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between' },
  progressTitle: { fontWeight: '600' },
});
