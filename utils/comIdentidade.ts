/**
 * O que só o app sabe na hora de emitir a Vistoria Geral: o brasão e o cabeçalho
 * da organização e se a impressão aceita rodapé por página.
 */
import { Platform } from 'react-native';
import { getDocumentIdentity } from '../services/DocumentIdentityService';
import { vistoriaClassificadaPeloVistoriador } from './formulariosAssets';
import type { LaudoData } from './laudoPdfBuilder';

export async function comIdentidade(dados: LaudoData): Promise<LaudoData> {
  if (!vistoriaClassificadaPeloVistoriador(dados.formularioId, dados.calculoRisco)) return dados;
  // O motor de impressão do iOS não numera páginas por CSS.
  return { ...dados, rodapeNoTexto: Platform.OS === 'ios', identidade: await getDocumentIdentity(dados.id) };
}
