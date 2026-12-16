// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExecutiveOverview } from './ExecutiveOverview';

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => mocks.rpc(...args) } }));
vi.mock('@/components/domain/MonthlyInspectionsChart', async (original) => ({
  ...(await original<typeof import('./MonthlyInspectionsChart')>()),
  MonthlyInspectionsChart: () => <div>gráfico</div>,
}));

const series = [{ mes: '2026-11', vistorias: 100 }, { mes: '2026-12', vistorias: 40 }];
const ok = (name: string) => ({ data: name === 'get_owner_analytics' ? { series_6m: series } : { accounts: [] }, error: null });
const denied = { data: null, error: { code: '42501', message: 'owner_only' } };

const open = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter>
      <ExecutiveOverview metrics={[{ key: 'customers', label: 'Clientes', value: 3 }, { key: 'support', label: 'Chamados', value: 0 }]} can={() => true} billingActive={false} />
    </MemoryRouter>
  </QueryClientProvider>,
);
const columns = () => screen.getByRole('region', { name: 'Indicadores principais' }).className;

// Com chaves: o que o beforeEach devolve vira limpeza no vitest.
beforeEach(() => { mocks.rpc.mockReset().mockImplementation(async (name: string) => ok(name)); });
afterEach(cleanup);

describe('Visão geral: consultas do painel', () => {
  it('reserva o espaço enquanto carrega, sem afirmar que não há pendência', () => {
    mocks.rpc.mockImplementation(() => new Promise(() => {}));
    open();
    expect(screen.getAllByRole('status')).toHaveLength(3);
    expect(screen.getByText(/lista pode estar incompleta/)).toBeTruthy();
    expect(screen.queryByText(/Nenhuma decisão pendente/)).toBeNull();
    expect(columns()).toContain('lg:grid-cols-4');
  });

  it('mostra cartão e gráfico quando dá certo', async () => {
    open();
    expect(await screen.findByText('Vistorias por mês')).toBeTruthy();
    expect(screen.getByText('gráfico')).toBeTruthy();
    expect(await screen.findByText(/Nenhuma decisão pendente/)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('avisa no lugar do bloco que falhou e tenta de novo', async () => {
    mocks.rpc.mockImplementation(async (name: string) => (name === 'get_owner_analytics' ? denied : ok(name)));
    open();
    expect(await screen.findByText('Não foi possível carregar o gráfico de vistorias por mês.')).toBeTruthy();
    expect(screen.getByText('Não foi possível carregar as vistorias no mês.')).toBeTruthy();

    mocks.rpc.mockImplementation(async (name: string) => ok(name));
    fireEvent.click(screen.getAllByRole('button', { name: 'Tentar de novo' })[0]);
    await waitFor(() => expect(screen.getByText('gráfico')).toBeTruthy());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('avisa quando os vínculos falham', async () => {
    mocks.rpc.mockImplementation(async (name: string) => (name === 'get_owner_analytics' ? ok(name) : denied));
    open();
    expect(await screen.findByText('Não foi possível carregar as vistorias fora de organização.')).toBeTruthy();
    expect(screen.getByText(/Os vínculos não carregaram/)).toBeTruthy();
  });

  it('sem série para mostrar, o resumo ocupa a linha e os cartões não deixam vazio', async () => {
    mocks.rpc.mockImplementation(async (name: string) => (name === 'get_owner_analytics' ? { data: { series_6m: [] }, error: null } : ok(name)));
    open();
    await waitFor(() => expect(columns()).toContain('lg:grid-cols-3'));
    expect(screen.queryByText('Vistorias por mês')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Resumo para decisão' }).closest('.grid')?.className).not.toContain('1.48fr');
  });
});
