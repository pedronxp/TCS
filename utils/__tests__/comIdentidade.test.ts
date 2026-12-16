import { comIdentidade } from '../comIdentidade';
import { getDocumentIdentity } from '../../services/DocumentIdentityService';
import type { LaudoData } from '../laudoPdfBuilder';

jest.mock('../../services/DocumentIdentityService', () => ({ getDocumentIdentity: jest.fn(async () => ({ motto: 'Frase fictícia' })) }));

const dados = { id: 'v1', formularioId: 'vistoria_geral_v1' } as LaudoData;

it('busca a identidade pela vistoria só para a Vistoria Geral', async () => {
  expect((await comIdentidade(dados)).identidade).toEqual({ motto: 'Frase fictícia' });
  expect(getDocumentIdentity).toHaveBeenCalledWith('v1');
  const outro = { ...dados, formularioId: 'vistoria_deslizamento_v3' };
  expect(await comIdentidade(outro)).toBe(outro);
  expect(getDocumentIdentity).toHaveBeenCalledTimes(1);
});

describe('rodapé por página', () => {
  const { Platform } = require('react-native');
  const Constants = require('expo-constants').default;
  const vg = { id: 'v', formularioId: 'vistoria_geral_v1' } as any;

  it.each([
    ['android', 'Mozilla/5.0 Chrome/140.0 Mobile', true],
    ['android', 'Mozilla/5.0 Chrome/120.0 Mobile', false],
    ['android', null, false],
    ['ios', 'Mozilla/5.0 Version/18 Safari', false],
  ])('%s com %s', async (sistema, agente, esperado) => {
    const antes = Platform.OS;
    Platform.OS = sistema;
    jest.spyOn(Constants, 'getWebViewUserAgentAsync').mockResolvedValue(agente);
    try {
      expect((await comIdentidade(vg)).rodapeNoMotor).toBe(esperado);
    } finally {
      Platform.OS = antes;
      jest.restoreAllMocks();
    }
  });
});
