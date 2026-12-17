const mockRpc = jest.fn();
const mockRows = new Map<string, { vistoria_id: string; nome: string; cargo: string; pendente: number }>();
jest.mock('../../utils/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => mockRpc(...args) } }));
jest.mock('../../utils/logger', () => ({ logger: { warn: jest.fn() } }));
jest.mock('../../utils/database', () => ({ getDb: () => ({
  execSync: () => undefined,
  runSync: (sql: string, [id, nome, cargo, pendente]: [string, string, string, number]) => {
    if (sql.startsWith('DELETE')) mockRows.delete(id); else mockRows.set(id, { vistoria_id: id, nome, cargo, pendente });
  },
  getFirstSync: (_: string, [id]: [string]) => mockRows.get(id) ?? null,
  getAllSync: () => [...mockRows.values()].filter(row => row.pendente === 1),
}) }));

import { carregarTecnico, documentoAnteriorATroca, enviarTecnicosPendentes, lerTecnicoLocal, salvarTecnico, tecnicoEhOutraPessoa } from '../InspectionTechnicianService';

const troca = { nome: ' Técnico   Exemplo ', cargo: 'Coordenador' };

describe('técnico da vistoria', () => {
  beforeEach(() => { mockRows.clear(); mockRpc.mockReset(); });

  it('grava a troca no servidor, para o site sair com o mesmo nome', async () => {
    mockRpc.mockResolvedValue({ error: null });
    await expect(salvarTecnico('v1', troca)).resolves.toBe('salvo');
    expect(mockRpc).toHaveBeenCalledWith('set_inspection_technician', { p_inspection_id: 'v1', p_name: 'Técnico Exemplo', p_role: 'Coordenador' });
    expect(lerTecnicoLocal('v1')).toEqual({ nome: 'Técnico Exemplo', cargo: 'Coordenador', pendente: false });
  });

  it('sem internet guarda no aparelho, vale sobre o servidor e segue na sincronização', async () => {
    mockRpc.mockRejectedValueOnce(new Error('offline'));
    await expect(salvarTecnico('v1', troca)).resolves.toBe('pendente');
    await expect(carregarTecnico('v1')).resolves.toMatchObject({ nome: 'Técnico Exemplo' });
    expect(mockRpc).toHaveBeenCalledTimes(1);
    mockRpc.mockResolvedValue({ error: null });
    await enviarTecnicosPendentes();
    expect(lerTecnicoLocal('v1')?.pendente).toBe(false);
  });

  it('vistoria que ainda não subiu continua pendente; sem permissão, a troca é desfeita', async () => {
    mockRpc.mockResolvedValueOnce({ error: { code: 'P0002' } });
    await expect(salvarTecnico('v1', troca)).resolves.toBe('pendente');
    mockRpc.mockResolvedValueOnce({ error: { code: '42501' } });
    await expect(salvarTecnico('v2', troca)).resolves.toBe('recusado');
    expect(lerTecnicoLocal('v2')).toBeNull();
  });

  it('carrega a troca feita no site', async () => {
    mockRpc.mockResolvedValue({ data: { name: 'Outra Técnica', role: null }, error: null });
    await expect(carregarTecnico('v1')).resolves.toEqual({ nome: 'Outra Técnica', cargo: '' });
  });

  it('troca desfeita no site não reaproveita o PDF com o nome anterior', async () => {
    mockRpc.mockResolvedValueOnce({ data: { name: 'Outra Técnica', role: null }, error: null });
    await carregarTecnico('v1', 'José Exemplo');
    mockRpc.mockResolvedValue({ data: null, error: null });
    await carregarTecnico('v1', 'José Exemplo');
    await carregarTecnico('v1', 'José Exemplo');
    expect(documentoAnteriorATroca(lerTecnicoLocal('v1'), JSON.stringify({ payload: { agenteNome: 'Outra Técnica' } }))).toBe(true);
    await expect(carregarTecnico('v2', 'José Exemplo')).resolves.toEqual({ nome: '', cargo: '' });
  });

  it('não reaproveita o PDF emitido com o nome ou o cargo anterior', () => {
    const pdf = (agenteNome: string, cargo?: string) => JSON.stringify({ payload: { agenteNome, cargo } });
    const tecnico = { nome: 'Outra Técnica', cargo: 'Coordenadora' };
    expect(documentoAnteriorATroca(tecnico, pdf('José Exemplo', 'Coordenadora'))).toBe(true);
    expect(documentoAnteriorATroca(tecnico, pdf('Outra Técnica', 'Agente'))).toBe(true);
    expect(documentoAnteriorATroca(tecnico, pdf('Outra Técnica', 'Coordenadora'))).toBe(false);
    expect(documentoAnteriorATroca(null, pdf('José Exemplo'))).toBe(false);
    expect(documentoAnteriorATroca(tecnico, 'inválido')).toBe(false);
  });

  it('reconhece a mesma pessoa sem acento ou com outra caixa', () => {
    expect(tecnicoEhOutraPessoa('JOSE exemplo', 'José Exemplo')).toBe(false);
    expect(tecnicoEhOutraPessoa('Outra Técnica', 'José Exemplo', null)).toBe(true);
    expect(tecnicoEhOutraPessoa('', 'José Exemplo')).toBe(false);
  });
});
