/** Acrescenta o brasão e o cabeçalho da organização aos documentos que os usam (só a Vistoria Geral). */
import { getDocumentIdentity } from '../services/DocumentIdentityService';
import { vistoriaClassificadaPeloVistoriador } from './formulariosAssets';
import type { LaudoData } from './laudoPdfBuilder';

export async function comIdentidade(dados: LaudoData): Promise<LaudoData> {
  if (!vistoriaClassificadaPeloVistoriador(dados.formularioId, dados.calculoRisco)) return dados;
  return { ...dados, identidade: await getDocumentIdentity(dados.id) };
}
