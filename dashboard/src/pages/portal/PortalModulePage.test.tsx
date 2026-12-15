// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { PortalModulePage } from './PortalModulePage';

const mocks = vi.hoisted(() => ({
  query: {
    data: undefined as { items: Array<Record<string, unknown>>; summary: Record<string, number | string | boolean | null> } | undefined,
    isLoading: false,
    isFetching: false,
    isError: false,
    refetch: vi.fn(),
  },
  access: {
    accountKind: 'individual' as 'individual' | 'organization',
    userId: 'user',
    organizationId: null as string | null,
    role: null as null | 'coordinator',
    features: { reports: true } as Record<string, boolean>,
    permissions: ['inspection.read', 'appointment.read'] as string[],
    creationAllowed: true,
    periodStart: null as string | null,
    limits: {} as Record<string, number | null>,
    usage: {} as Record<string, number>,
  },
  facts: {} as { data?: unknown; isError?: boolean },
  byAgent: {} as { data?: unknown; isError?: boolean },
}));

vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: { queryKey?: readonly unknown[]; enabled?: boolean }) => (
    options.queryKey?.[1] === 'inspection-facts'
      ? (options.enabled === false ? {} : mocks.facts)
      : options.queryKey?.[1] === 'consumption-by-agent'
        ? (options.enabled === false ? {} : mocks.byAgent)
        : mocks.query
  ),
}));
vi.mock('@/contexts/PortalAuthContext', () => ({ usePortalAuth: () => ({ access: mocks.access }) }));
vi.mock('@/lib/portal', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/portal')>();
  return { ...original, fetchPortalWorkspace: vi.fn() };
});

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname}{location.search}</output>;
}

function renderModule(section = 'vistorias', entry = '/portal/individual/vistorias') {
  return render(<MemoryRouter initialEntries={[entry]}><PortalModulePage section={section} /><LocationProbe /></MemoryRouter>);
}

describe('estados dos módulos do portal', () => {
  beforeEach(() => {
    mocks.query.data = undefined;
    mocks.query.isLoading = false;
    mocks.query.isFetching = false;
    mocks.query.isError = false;
    mocks.query.refetch.mockReset();
    mocks.access.accountKind = 'individual';
    mocks.access.organizationId = null;
    mocks.access.role = null;
    mocks.access.features = { reports: true };
    mocks.access.permissions = ['inspection.read', 'appointment.read'];
    mocks.access.creationAllowed = true;
    mocks.access.periodStart = null;
    mocks.facts = {};
    mocks.byAgent = {};
  });
  afterEach(cleanup);

  it('expõe carregamento acessível e respeita redução de movimento', () => {
    mocks.query.isLoading = true;
    const { container } = renderModule();
    expect(screen.getByRole('status', { name: 'Carregando itens' })).toBeVisible();
    expect(container.querySelectorAll('.motion-reduce\\:animate-none')).toHaveLength(4);
  });

  it('expõe erro recuperável sem estimar dados', () => {
    mocks.query.isError = true;
    renderModule();
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar este módulo');
    fireEvent.click(screen.getByRole('button', { name: /tentar novamente/i }));
    expect(mocks.query.refetch).toHaveBeenCalledOnce();
  });

  it('diferencia escopo vazio de filtro sem resultado e persiste filtros na URL', () => {
    mocks.query.data = { items: [], summary: {} };
    const { rerender } = renderModule();
    expect(screen.getByText('Nenhuma vistoria foi registrada neste escopo.')).toBeVisible();

    mocks.query.data = { items: [{ id: '1', title: 'TCS-001', status: 'pendente' }], summary: {} };
    rerender(<MemoryRouter initialEntries={['/portal/individual/vistorias']}><PortalModulePage section="vistorias" /><LocationProbe /></MemoryRouter>);
    fireEvent.change(screen.getByPlaceholderText('Buscar endereço, protocolo ou agente'), { target: { value: 'sem resultado' } });
    expect(screen.getByText('Ajuste a busca ou o filtro sem perder sua posição na lista.')).toBeVisible();
    expect(screen.getByTestId('location')).toHaveTextContent('/portal/individual/vistorias?busca=sem+resultado');
  });

  it('preserva filtros ao abrir o detalhe da vistoria', () => {
    mocks.query.data = { items: [{ id: 'inspection 1', title: 'TCS-001', status: 'concluida' }], summary: {} };
    renderModule('vistorias', '/portal/individual/vistorias?status=concluida');
    fireEvent.click(screen.getByRole('button', { name: /TCS-001/ }));
    expect(screen.getByRole('link', { name: 'Abrir vistoria' })).toHaveAttribute(
      'href',
      '/portal/individual/vistorias/inspection%201?returnTo=%2Fportal%2Findividual%2Fvistorias%3Fstatus%3Dconcluida',
    );
  });

  it('explica o bloqueio por plano e direciona quem pode ler cobrança para a assinatura', () => {
    mocks.access.accountKind = 'organization';
    mocks.access.organizationId = 'org-1';
    mocks.access.features = { reports: false };
    mocks.access.permissions = ['billing.read'];
    renderModule('relatorios', '/portal/municipal/relatorios');
    expect(screen.getByRole('heading', { name: 'Relatórios não incluídos neste plano' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Consultar assinatura' })).toHaveAttribute('href', '/portal/municipal/assinatura');
  });

  it.each<[Record<string, boolean>]>([[{ reports_basic: true }], [{ reports_advanced: true }]])(
    'libera relatórios para funcionalidades profissionais alternativas: %o',
    (features) => {
      mocks.access.features = features;
      mocks.query.data = { items: [], summary: { inspections: 3 } };
      renderModule('relatorios', '/portal/individual/relatorios');
      expect(screen.getByText('Relatório pronto para exportação')).toBeVisible();
      expect(screen.queryByText('Relatórios não incluídos neste plano')).not.toBeInTheDocument();
    },
  );

  it('esconde coluna e filtro de agente no portal individual', () => {
    const id = '5f2a0c1e-1111-4222-8333-444455556667';
    mocks.query.data = { items: [{ id, protocol: 'PROT-2026/0413', status: 'concluida', address: 'Rua B, 2' }], summary: {} };
    mocks.facts = { data: new Map([[id, { risk: 'R2', agentName: 'Ana Souza', neighborhood: 'Centro', score: 40, formularioId: null }]]) };
    mocks.access.accountKind = 'individual';
    renderModule();

    expect(screen.queryByRole('columnheader', { name: 'Agente' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Filtrar por agente' })).not.toBeInTheDocument();
  });

  it('completa risco, agente, bairro e pontuação pela leitura direta das vistorias', () => {
    const id = '5f2a0c1e-1111-4222-8333-444455556666';
    mocks.query.data = { items: [{ id, protocol: 'PROT-2026/0412', status: 'concluida', address: 'Rua Coronel Vieira, 120' }], summary: {} };
    mocks.facts = { data: new Map([[id, { risk: 'R4', agentName: 'Ana Souza', neighborhood: 'Centro', score: 86, formularioId: null }]]) };
    mocks.access.accountKind = 'organization';
    renderModule();

    expect(screen.getByRole('columnheader', { name: 'Risco' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Agente' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Filtrar por agente' })).toHaveTextContent('Todos os agentes');
    expect(screen.getByRole('cell', { name: 'Ana Souza' })).toBeInTheDocument();
    expect(screen.getByText('PROT-2026/0412 · Centro')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /Rua Coronel Vieira/ }));
    expect(screen.getByText('Pontuação')).toBeInTheDocument();
    expect(screen.getByText('86')).toBeInTheDocument();
  });

  it('mantém só o que o RPC entregou quando a leitura complementar falha', () => {
    mocks.query.data = { items: [{ id: '5f2a0c1e-1111-4222-8333-444455556666', protocol: 'PROT-2026/0412', status: 'concluida' }], summary: {} };
    mocks.facts = { isError: true };
    renderModule();

    expect(screen.queryByRole('columnheader', { name: 'Risco' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Filtrar por agente' })).not.toBeInTheDocument();
  });

  it('mostra vistorias por agente no ciclo quando a leitura das vistorias responde', () => {
    mocks.access.accountKind = 'organization';
    mocks.access.organizationId = 'org-1';
    mocks.access.periodStart = '2026-12-01T03:00:00.000Z';
    mocks.query.data = { items: [], summary: {} };
    const item = (agentName: string | null) => ({ id: agentName ?? 'x', protocol: null, status: null, qeStatus: null, risk: null, occurredAt: null, address: null, neighborhood: null, agentName, formularioId: null });
    mocks.byAgent = { data: { truncated: false, items: [item('Ana Souza'), item('Ana Souza'), item('Bruno Reis')] } };
    renderModule('consumo', '/portal/municipal/consumo');
    const section = screen.getByRole('region', { name: 'Vistorias por agente' });
    expect(section).toHaveTextContent('Desde 01/12/2026 · 3 no total');
    expect(section).toHaveTextContent('Ana Souza2');
  });

  it('oculta vistorias por agente quando a leitura falha ou sem permissão', () => {
    mocks.access.accountKind = 'organization';
    mocks.access.periodStart = '2026-12-01T03:00:00.000Z';
    mocks.query.data = { items: [], summary: {} };
    mocks.byAgent = { isError: true };
    renderModule('consumo', '/portal/municipal/consumo');
    expect(screen.queryByRole('region', { name: 'Vistorias por agente' })).not.toBeInTheDocument();
  });

  it('mantém o estado base sem violações automatizadas de acessibilidade', async () => {
    mocks.query.data = { items: [{ id: '1', title: 'TCS-001', status: 'concluida' }], summary: { inspections: 1 } };
    const { container } = renderModule();
    expect((await axe(container)).violations).toEqual([]);
  });
});
