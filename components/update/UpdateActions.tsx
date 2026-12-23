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
  const { phase, progress, pace, cancelled } = update;
  const offline = !isConnected || !isOnlineReal;
  const weak = offline || update.fromCache || cancelled === 'weak';

  const browser = (
    <Button variant="ghost" fullWidth onPress={() => void update.openInBrowser()} iconLeft={<Feather name="external-link" size={17} color={theme.text} />}>
      Baixar pelo navegador
    </Button>
  );
  // Nenhuma tela obrigatória com sinal ruim fica sem saída.
  const goOn = mandatory ? <Button variant="ghost" fullWidth onPress={update.continueOffline}>Continuar sem internet</Button> : null;
  const note = (text: string) => <Text style={[TextStyles.footnote, styles.note, { color: theme.textSecondary }]}>{text}</Text>;

  if (phase === 'downloading') {
    const stopped = pace === 'stalled' || offline;
    const stuck = stopped || pace === 'slow';
    return (
      <>
        {stopped ? (
          <StateBanner variant="warning" title="O download parou" description="O sinal está fraco. Aguarde a conexão melhorar ou cancele." />
        ) : stuck ? (
          <StateBanner variant="warning" title="Download lento" description="Com este sinal, ainda pode levar vários minutos." />
        ) : null}
        <View style={styles.progress}>
          <View style={styles.progressRow}>
            <Text style={[TextStyles.subhead, styles.progressTitle, { color: theme.text }]}>Baixando…</Text>
            <Text style={[TextStyles.subhead, TabularNums, { color: theme.textSecondary }]}>{progressLabel(progress)}</Text>
          </View>
          <ProgressBar height={6} value={progress.total ? progress.received / progress.total : 0} />
        </View>
        <Button variant="ghost" fullWidth onPress={update.cancelDownload}>Cancelar</Button>
        {stuck && !offline ? browser : null}
        {stuck ? goOn : null}
        {stuck ? null : note(mandatory ? 'Deixe o app aberto até terminar.' : 'Você pode fechar esta folha e continuar usando o app.')}
      </>
    );
  }

  const installing = (
    <>
      <Button size="lg" fullWidth onPress={() => void update.install()}>Instalar</Button>
      {offline ? null : (
        <>
          <Button variant="ghost" fullWidth onPress={() => void update.download()} iconLeft={<Feather name="refresh-cw" size={17} color={theme.text} />}>Baixar de novo</Button>
          {browser}
        </>
      )}
      {weak ? goOn : null}
    </>
  );

  if (phase === 'ready') {
    return (
      <>
        <StateBanner variant="success" title="Download concluído" description="O Android vai pedir a sua confirmação. Na primeira vez, permita a instalação pelo TCS." />
        {installing}
      </>
    );
  }

  if (phase === 'notInstalled') {
    return (
      <>
        <StateBanner variant="danger" title="A atualização não foi instalada" description="Confira o espaço livre e a permissão para instalar pelo TCS. Se continuar, baixe de novo." />
        {installing}
      </>
    );
  }

  if (offline) {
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
        {goOn}
      </>
    );
  }

  if (phase === 'downloadError') {
    return (
      <>
        <StateBanner variant="danger" title="O download não terminou" description="Confira a conexão e o espaço livre no aparelho e tente de novo." />
        <Button size="lg" fullWidth onPress={() => void update.download()} iconLeft={<Feather name="refresh-cw" size={18} color={theme.onPrimary} />}>Tentar de novo</Button>
        {browser}
        {goOn}
      </>
    );
  }

  if (mandatory && weak) {
    // A rede existe, mas o servidor não respondeu ou o download não andava: sinal fraco ou Wi-Fi sem internet.
    return (
      <>
        <StateBanner variant="warning" title="Conexão instável" description="Tente baixar agora ou continue e atualize quando o sinal melhorar." />
        <Button size="lg" fullWidth onPress={() => void update.download()} iconLeft={<Feather name="download" size={18} color={theme.onPrimary} />}>Baixar atualização</Button>
        {browser}
        {goOn}
      </>
    );
  }

  return (
    <>
      <Button size="lg" fullWidth onPress={() => void update.download()} iconLeft={<Feather name="download" size={18} color={theme.onPrimary} />}>Baixar atualização</Button>
      {mandatory ? (
        <Button variant="ghost" fullWidth loading={update.checking} onPress={() => void update.check()} iconLeft={<Feather name="refresh-cw" size={17} color={theme.text} />}>Verificar novamente</Button>
      ) : note('Suas vistorias continuam guardadas no aparelho.')}
      {cancelled ? browser : null}
    </>
  );
}

const styles = StyleSheet.create({
  note: { textAlign: 'center' },
  progress: { gap: Spacing[2] },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between' },
  progressTitle: { fontWeight: '600' },
});
