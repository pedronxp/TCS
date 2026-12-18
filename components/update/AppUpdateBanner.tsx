import React from 'react';
import { View, type ViewStyle } from 'react-native';
import { useAppUpdate } from '../../context/AppUpdateContext';
import { IconTile, InsetGroup, InsetRow, StateBanner } from '../ui';
import { progressLabel } from './UpdateActions';

/** Faixa do Início. Dispensada, só volta na próxima versão; durante o download ela mostra o andamento. */
export function AppUpdateBanner({ style }: { style?: ViewStyle }) {
  const update = useAppUpdate();
  if (!update?.bannerVisible) return null;
  const { phase, progress } = update;
  const version = `TCS ${update.decision?.config?.latestVersion ?? ''}`;

  return (
    <View style={style}>
      {phase === 'downloading' ? (
        <StateBanner icon="download-cloud" title="Baixando atualização" description={progressLabel(progress) || undefined} progress={progress.total ? progress.received / progress.total : 0} actionLabel="Ver" onAction={update.openSheet} />
      ) : phase === 'ready' ? (
        <StateBanner variant="success" title="Atualização pronta" description={version} actionLabel="Instalar" onAction={() => void update.install()} />
      ) : phase === 'downloadError' ? (
        <StateBanner variant="danger" title="O download não terminou" description="Confira a conexão." actionLabel="Tentar de novo" onAction={() => void update.download()} />
      ) : phase === 'notInstalled' ? (
        <StateBanner variant="danger" title="A atualização não foi instalada" description={version} actionLabel="Ver opções" onAction={update.openSheet} />
      ) : (
        <StateBanner icon="download-cloud" title="Nova versão disponível" description={version} actionLabel="Atualizar" onAction={update.openSheet} onDismiss={update.dismissBanner} />
      )}
    </View>
  );
}

/** Linha do Perfil: continua lá até a pessoa atualizar, mesmo com a faixa dispensada. */
export function AppUpdateProfileGroup({ style }: { style?: ViewStyle }) {
  const update = useAppUpdate();
  if (!update?.available) return null;
  return (
    <InsetGroup header="Aplicativo" style={style}>
      <InsetRow
        title="Atualizar o app"
        subtitle={`Versão ${update.decision?.config?.latestVersion} disponível`}
        leading={<IconTile icon="download-cloud" color="blue" />}
        onPress={update.openSheet}
      />
    </InsetGroup>
  );
}
