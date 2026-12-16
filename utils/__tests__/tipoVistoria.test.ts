import { resolverCodigosDeFormulario, tipoDoCodigo } from '../tipoVistoria';
import { getFormularioCacheById } from '../database';
import { supabase } from '../supabase';

jest.mock('../database', () => ({ getFormularioCacheById: jest.fn() }));
jest.mock('../supabase', () => ({ supabase: { from: jest.fn() } }));

const uuid = '11111111-2222-4333-8444-555555555555';
const cache = getFormularioCacheById as jest.Mock;
const from = supabase.from as jest.Mock;
const servidor = (resposta: unknown) => from.mockReturnValue({ select: () => ({ in: async () => resposta }) });

beforeEach(() => jest.clearAllMocks());

it('ignora a versão e usa "generico" para o que não conhece', () => {
  expect(tipoDoCodigo('risco_inundacao_v1')).toBe('risco_inundacao');
  expect(tipoDoCodigo('vistoria_deslizamento_v3')).toBe('vistoria_deslizamento');
  expect(tipoDoCodigo('avaliacao_arvore_cbmmg_v2')).toBe('avaliacao_arvore_cbmmg');
  for (const desconhecido of [uuid, 'outro_v1', 'agendamento', '_pino', '', null]) expect(tipoDoCodigo(desconhecido)).toBe('generico');
});

it('troca o UUID pelo codigoSistema do servidor', async () => {
  servidor({ data: [{ id: uuid, codigoSistema: 'risco_inundacao_v1' }], error: null });
  await expect(resolverCodigosDeFormulario([uuid, uuid, 'risco_inundacao_v1', null], true))
    .resolves.toEqual({ [uuid]: 'risco_inundacao_v1' });
  expect(cache).not.toHaveBeenCalled();
});

it.each([['sem internet', false], ['com erro na consulta', true]])('%s usa o cache local', async (_caso, online) => {
  servidor({ data: null, error: { message: 'falha' } });
  cache.mockReturnValue({ classificacao_json: JSON.stringify({ codigoSistema: 'vistoria_geral_v1' }) });
  await expect(resolverCodigosDeFormulario([uuid], online)).resolves.toEqual({ [uuid]: 'vistoria_geral_v1' });
});

it('UUID sem cache fica sem código', async () => {
  cache.mockReturnValue(null);
  await expect(resolverCodigosDeFormulario([uuid], false)).resolves.toEqual({});
});
