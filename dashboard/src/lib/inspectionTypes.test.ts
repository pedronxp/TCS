import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchFormCodes } from './formCodes';
import { inspectionType } from './inspectionTypes';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), select: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: mocks.rpc, from: () => ({ select: () => ({ in: mocks.select }) }) } }));

const uuid = '11111111-2222-3333-4444-555555555555';

beforeEach(() => vi.resetAllMocks());

describe('tipo de vistoria', () => {
  it('resolve pelo código, ignorando a versão; desconhecido é genérico', () => {
    expect(inspectionType('vistoria_deslizamento_v3')).toBe('vistoria_deslizamento');
    expect(inspectionType(uuid, new Map([[uuid, 'risco_inundacao_v1']]))).toBe('risco_inundacao');
    expect(inspectionType(uuid)).toBe('generico');
    expect(inspectionType('modelo_da_prefeitura_v1')).toBe('generico');
    expect(inspectionType('toString')).toBe('generico');
    expect(inspectionType(null)).toBe('generico');
  });

  it('busca só os UUIDs, pela função do servidor', async () => {
    mocks.rpc.mockResolvedValue({ data: [{ id: uuid, codigo: 'vistoria_geral_v1' }], error: null });
    await expect(fetchFormCodes([uuid, uuid, 'risco_inundacao_v1', null])).resolves.toEqual(new Map([[uuid, 'vistoria_geral_v1']]));
    expect(mocks.rpc).toHaveBeenCalledWith('form_system_codes', { p_ids: [uuid] });
  });

  it('sem a função, lê a tabela; sem permissão nenhuma, não quebra o mapa', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202' } });
    mocks.select.mockResolvedValueOnce({ data: [{ id: uuid, codigoSistema: 'risco_inundacao_v1' }], error: null });
    await expect(fetchFormCodes([uuid])).resolves.toEqual(new Map([[uuid, 'risco_inundacao_v1']]));
    mocks.select.mockRejectedValueOnce(new Error('rede'));
    await expect(fetchFormCodes([uuid])).resolves.toEqual(new Map());
  });
});
