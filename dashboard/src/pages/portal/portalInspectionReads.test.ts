import { afterEach, describe, expect, it, vi } from 'vitest';

type Result = { data: unknown; error: { message: string } | null };

const calls = vi.hoisted(() => ({
  log: [] as Array<{ table: string; method: string; args: unknown[] }>,
  results: {} as Record<string, Result[]>,
}));

vi.mock('@/lib/supabase', () => {
  function builder(table: string) {
    const chain: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'in', 'order', 'limit']) {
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

import { fetchInspectionContext, fetchInspectionFacts } from './portalInspectionReads';

const ID = '5f2a0c1e-1111-4222-8333-444455556666';

afterEach(() => {
  calls.log = [];
  calls.results = {};
});

describe('leituras complementares de vistoria', () => {
  it('não consulta ids técnicos inválidos e lê risco, agente, bairro e pontuação', async () => {
    expect((await fetchInspectionFacts(['1', 'abc'])).size).toBe(0);
    expect(calls.log).toHaveLength(0);

    calls.results.vistorias = [{ data: [{ id: ID, nivelRisco: 'critico', agenteNome: 'Ana', enderecoBairro: 'Centro', pontuacaoTotal: 86, formularioId: null }], error: null }];
    const facts = await fetchInspectionFacts([ID, ID]);
    expect(facts.get(ID)).toEqual({ risk: 'R4', agentName: 'Ana', neighborhood: 'Centro', score: 86, formularioId: null });
    expect(calls.log.find((call) => call.method === 'in')?.args).toEqual(['id', [ID]]);
  });

  it('lê bairro, CEP, formulário e a revisão de QE mais recente', async () => {
    calls.results.vistorias = [{ data: [{ id: ID, enderecoBairro: 'Centro', enderecoCep: '36770-034', formularioId: 'risco_inundacao_v1', formularioVersao: 3 }], error: null }];
    calls.results.revisoes_qe = [{ data: [{ ciclo: 2, status: 'devolvida', revisor_nome: 'Marina Rocha', criado_em: '2026-12-12T13:41:00Z', respondida_em: '2026-12-12T14:05:00Z' }], error: null }];
    const context = await fetchInspectionContext(ID);
    expect(context).toEqual({
      neighborhood: 'Centro', postalCode: '36770-034', formularioId: 'risco_inundacao_v1', formularioVersion: 3,
      review: { status: 'devolvida', cycle: 2, reviewer: 'Marina Rocha', queuedAt: '2026-12-12T13:41:00Z', answeredAt: '2026-12-12T14:05:00Z' },
    });
  });

  it('segue sem revisão quando a leitura de QE falha e falha quando a vistoria não é visível', async () => {
    calls.results.vistorias = [{ data: [{ id: ID }], error: null }];
    calls.results.revisoes_qe = [{ data: null, error: { message: 'denied' } }];
    expect((await fetchInspectionContext(ID)).review).toBeNull();

    calls.results.vistorias = [{ data: [], error: null }];
    await expect(fetchInspectionContext(ID)).rejects.toThrow('inspection_not_visible');
  });
});
