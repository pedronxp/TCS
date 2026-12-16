import { Platform } from 'react-native';
import Constants from 'expo-constants';

/** No Android a impressão usa o WebView do sistema, que desenha as margens de página a partir do Chromium 131. */
async function motorDesenhaRodape(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    const agente = await Constants.getWebViewUserAgentAsync();
    return Number(/Chrome\/(\d+)/.exec(agente || '')?.[1] ?? 0) >= 131;
  } catch {
    return false;
  }
}

/** Acrescenta o brasão e o cabeçalho da organização aos documentos que os usam (só a Vistoria Geral). */
import { getDocumentIdentity } from '../services/DocumentIdentityService';
import { vistoriaClassificadaPeloVistoriador } from './formulariosAssets';
import { registrarIdentidadeUsada } from './identidadeUsada';
import type { LaudoData } from './laudoPdfBuilder';

export async function comIdentidade(dados: LaudoData): Promise<LaudoData> {
  if (!vistoriaClassificadaPeloVistoriador(dados.formularioId, dados.calculoRisco)) return dados;
  const identidade = await getDocumentIdentity(dados.id);
  registrarIdentidadeUsada(dados.id, identidade);
  return { ...dados, rodapeNoMotor: await motorDesenhaRodape(), identidade };
}
