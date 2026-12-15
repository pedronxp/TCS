import { afterEach, describe, expect, it, vi } from 'vitest';

type Result = { data: unknown; error: { message: string } | null };

const calls = vi.hoisted(() => ({
  log: [] as Array<{ table: string; method: string; args: unknown[] }>,
  results: {} as Record<string, Result[]>,
}));

vi.mock('@/lib/supabase', () => {
  function builder(table: string) {
    const chain: Record<string, unknown> = {};
    for (const method of ['select', 'or', 'order', 'limit', 'eq', 'in']) {
      chain[method] = (...args: unknown[]) => {
        calls.log.push({ table, method, args });
        return chain;
      };
    }
    chain.then = (resolve: (value: Result) => void) => resolve(calls.results[table]?.shift() ?? { data: [], error: null });
    return chain;
  }
  return { supabase: { from: (table: string) => builder(table) } };
});

import { fetchHomeInspections, fetchHomeQeQueue, relativeAge, sortQeQueue, withQeStatus } from './portalHomeData';

afterEach(() => {
  calls.log = [];
  calls.results = {};
});

const vistoria = (id: string, risk: string) => ({
  id, protocolo: `PROT-${id}`, status: 'concluida', nivelRisco: risk, dataVistoria: '2026-12-12T13:40:00Z', criadoEm: null,
  endereco: 'Rua X', enderecoRua: 'Rua Coronel Vieira', enderecoNumero: '120', enderecoBairro: 'Centro', agenteNome: 'Ana Souza', formularioId: null,
});

describe('leituras do Início', () => {
  it('lê a janela de vistorias com risco oficial e endereço composto', async () => {
    calls.results.vistorias = [{ data: [vistoria('a', 'alto'), vistoria('b', 'r4')], error: null }];
    const result = await fetchHomeInspections({ since: new Date('2026-12-06T03:00:00Z'), limit: 2 });

    expect(result.truncated).toBe(true);
    expect(result.items.map((item) => item.risk)).toEqual(['R3', 'R4']);
    expect(result.items[0]).toMatchObject({ address: 'Rua Coronel Vieira, 120', neighborhood: 'Centro', agentName: 'Ana Souza', protocol: 'PROT-a' });
    expect(calls.log.find((call) => call.method === 'or')?.args[0]).toContain('dataVistoria.gte."2026-12-06T03:00:00.000Z"');
  });

  it('propaga erro real da leitura', async () => {
    calls.results.vistorias = [{ data: null, error: { message: 'permission denied' } }];
    await expect(fetchHomeInspections()).rejects.toThrow('permission denied');
  });

  it('conta só a revisão mais recente de cada vistoria ainda pendente', async () => {
    calls.results.revisoes_qe = [
      { data: [
        { id: 'r-old', vistoria_id: 'a', ciclo: 1, criado_em: '2026-12-10T10:00:00Z', vistoria: vistoria('a', 'r2') },
        { id: 'r-new', vistoria_id: 'a', ciclo: 2, criado_em: '2026-12-11T10:00:00Z', vistoria: vistoria('a', 'r2') },
        { id: 'r-b', vistoria_id: 'b', ciclo: 1, criado_em: '2026-12-12T10:00:00Z', vistoria: vistoria('b', 'r4') },
        { id: 'r-c', vistoria_id: 'c', ciclo: 1, criado_em: '2026-12-09T10:00:00Z', vistoria: vistoria('c', 'r1') },
      ], error: null },
      { data: [
        { vistoria_id: 'a', ciclo: 1, status: 'pendente' },
        { vistoria_id: 'a', ciclo: 2, status: 'pendente' },
        { vistoria_id: 'b', ciclo: 1, status: 'pendente' },
        { vistoria_id: 'c', ciclo: 1, status: 'pendente' },
        { vistoria_id: 'c', ciclo: 2, status: 'aprovada' },
      ], error: null },
    ];
    const queue = await fetchHomeQeQueue();

    expect(queue.items.map((item) => item.reviewId)).toEqual(['r-new', 'r-b']);
    expect(sortQeQueue(queue.items).map((item) => item.reviewId)).toEqual(['r-b', 'r-new']);
    expect(calls.log.find((call) => call.method === 'select')?.args[0]).toContain('vistoria:vistorias!inner(');
  });

  it('mantém a situação da vistoria quando a leitura de QE falha', async () => {
    calls.results.revisoes_qe = [{ data: null, error: { message: 'denied' } }];
    const items = await withQeStatus([{ id: 'a', protocol: null, status: 'concluida', qeStatus: null, risk: null, occurredAt: null, address: null, neighborhood: null, agentName: null, formularioId: null }]);
    expect(items[0].qeStatus).toBeNull();
  });

  it('descreve a idade relativa sem inventar data', () => {
    const now = new Date('2026-12-12T12:00:00Z');
    expect(relativeAge('2026-12-12T11:00:00Z', now)).toBe('há 1 h');
    expect(relativeAge('2026-12-10T12:00:00Z', now)).toBe('há 2 dias');
    expect(relativeAge(null, now)).toBeNull();
  });
});
