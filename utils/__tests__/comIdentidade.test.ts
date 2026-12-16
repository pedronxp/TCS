import { comIdentidade } from '../comIdentidade';
import { getDocumentIdentity } from '../../services/DocumentIdentityService';
import type { LaudoData } from '../laudoPdfBuilder';

jest.mock('../../services/DocumentIdentityService', () => ({ getDocumentIdentity: jest.fn(async () => ({ motto: 'Frase fictícia' })) }));

const dados = { id: 'v1', formularioId: 'vistoria_geral_v1' } as LaudoData;

it('busca a identidade pela vistoria só para a Vistoria Geral', async () => {
  const pronto = await comIdentidade(dados);
  expect(pronto.identidade).toEqual({ motto: 'Frase fictícia' });
  expect(typeof pronto.rodapeNoTexto).toBe('boolean');
  expect(getDocumentIdentity).toHaveBeenCalledWith('v1');
  const outro = { ...dados, formularioId: 'vistoria_deslizamento_v3' };
  expect(await comIdentidade(outro)).toBe(outro);
  expect(getDocumentIdentity).toHaveBeenCalledTimes(1);
});
