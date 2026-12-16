// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { AnalyticsPage } from './AnalyticsPage';
import { CommercialMetricsPage } from './CommercialMetricsPage';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => mocks.rpc(...a), from: (...a: unknown[]) => mocks.from(...a) } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ profile: { userId: 'u', role: 'owner' }, can: () => true }) }));
vi.mock('@/hooks/useBillingActive', () => ({ useBillingActive: () => false }));
vi.mock('@/components/domain/MonthlyInspectionsChart', async (original) => ({
  ...(await original<typeof import('@/components/domain/MonthlyInspectionsChart')>()),
  MonthlyInspectionsChart: () => <div>gráfico</div>,
}));

const analytics = {
  series_6m: [{ mes: '2026-12', vistorias: 4, receita_centavos: 0 }], qe: { pendentes: 1, avaliadas_30d: 2, aprovadas_30d: 1 },
  organizacoes: { active: 2 }, agentes_ativos_30d: 3, top_orgs_90d: [], mrr_centavos: 0, recebido_mes_centavos: 0,
};
const business = { metrics: [{ key: 'customers', label: 'Clientes', value: 3 }], priorities: [] };
const ok = (name: string) => ({
  data: name === 'get_owner_analytics' ? analytics : name === 'get_internal_dashboard' ? business : { accounts: [] },
  error: null,
});
const denied = { data: null, error: { code: '42501', message: 'owner_only' } };
/** Consulta de tabela: encadeável e aguardável. */
const table = (result: object) => {
  const chain: Record<string, unknown> = { then: (resolve: (value: object) => void) => resolve(result) };
  for (const method of ['select', 'order', 'limit', 'single', 'eq', 'update']) chain[method] = () => chain;
  return chain;
};

const open = (page: ReactNode) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter>{page}</MemoryRouter>
  </QueryClientProvider>,
);

beforeEach(() => {
  mocks.rpc.mockReset().mockImplementation(async (name: string) => ok(name));
  mocks.from.mockReset().mockImplementation(() => table({ data: [], error: null }));
});
afterEach(cleanup);

describe('Indicadores: falha de consulta aparece', () => {
  it('avisa no lugar do gráfico e das contas, e tenta de novo', async () => {
    mocks.rpc.mockImplementation(async (name: string) => (name === 'get_internal_dashboard' ? ok(name) : denied));
    open(<CommercialMetricsPage />);
    expect(await screen.findByText('Não foi possível carregar as vistorias por mês e a qualidade.')).toBeTruthy();
    expect(screen.getByText('Não foi possível carregar as contas sem organização.')).toBeTruthy();
    expect(screen.queryByText('Nenhuma prioridade na carteira agora.')).toBeNull();

    mocks.rpc.mockImplementation(async (name: string) => ok(name));
    for (const button of screen.getAllByRole('button', { name: 'Tentar de novo' })) fireEvent.click(button);
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(screen.getByText('gráfico')).toBeTruthy();
    expect(screen.getByText('Nenhuma prioridade na carteira agora.')).toBeTruthy();
  });

  it('reserva o espaço enquanto carrega', async () => {
    mocks.rpc.mockImplementation((name: string) => (name === 'get_internal_dashboard' ? Promise.resolve(ok(name)) : new Promise(() => {})));
    open(<CommercialMetricsPage />);
    expect(await screen.findByText('Carregando vistorias por mês e qualidade…')).toBeTruthy();
    expect(screen.getByText('Carregando contas sem organização…')).toBeTruthy();
  });
});

describe('Analytics: falha de consulta aparece', () => {
  it('não troca erro por "sem dados"', async () => {
    mocks.rpc.mockResolvedValue(denied);
    open(<AnalyticsPage />);
    expect(await screen.findByText('Não foi possível carregar os indicadores.')).toBeTruthy();
    mocks.rpc.mockImplementation(async (name: string) => ok(name));
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('gráfico')).toBeTruthy();
  });

  it('não diz "nenhum relatório" nem deixa salvar prazo quando a consulta falha', async () => {
    mocks.from.mockImplementation(() => table(denied));
    open(<AnalyticsPage />);
    expect(await screen.findByText('Não foi possível carregar os relatórios mensais.')).toBeTruthy();
    expect(await screen.findByText('Não foi possível carregar o prazo atual.')).toBeTruthy();
    expect(screen.queryByText(/Nenhum ainda/)).toBeNull();
    expect((screen.getByRole('button', { name: 'Salvar' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
