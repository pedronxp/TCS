// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { PortalMapPage } from './PortalMapPage';

const mocks = vi.hoisted(() => ({
  query: { data: undefined as { items: Array<Record<string, unknown>> } | undefined, isLoading: false, isError: false, refetch: vi.fn() },
  facts: {} as { data?: unknown },
  access: { accountKind: 'organization' as const, userId: 'user-1', organizationId: 'org-1', role: 'coordinator' as const },
}));

vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: { queryKey: readonly unknown[]; enabled?: boolean }) => (
    options.queryKey[1] === 'inspection-facts' ? (options.enabled ? mocks.facts : {})
      : options.queryKey[1] === 'form-codes' ? {} : mocks.query
  ),
}));
vi.mock('@/contexts/PortalAuthContext', () => ({ usePortalAuth: () => ({ access: mocks.access }) }));
vi.mock('@/lib/portal', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/portal')>()), fetchPortalWorkspace: vi.fn() }));
vi.mock('@/components/portal/PortalMap', () => ({ PortalMap: ({ points }: { points: Array<{ protocol: string }> }) => <div aria-label="Mapa de vistorias">{points.map((point) => point.protocol).join(', ')}</div> }));

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname}{location.search}</output>;
}

function renderPage(entry = '/portal/municipal/mapa') {
  return render(<MemoryRouter initialEntries={[entry]}><PortalMapPage /><LocationProbe /></MemoryRouter>);
}

describe('mapa operacional do portal', () => {
  beforeEach(() => {
    mocks.query.data = {
      items: [
        { id: '1', protocol: 'TCS-001', status: 'concluida', address: 'Rua A', latitude: -8.1, longitude: -34.9, formulario_id: 'inspecao_bueiro_drenagem_v1' },
        { id: '2', protocol: 'TCS-002', status: 'pendente', address: 'Rua B', latitude: null, longitude: null, formulario_id: 'risco_inundacao_v1' },
      ],
    };
    mocks.query.isLoading = false;
    mocks.query.isError = false;
    mocks.query.refetch.mockReset();
    mocks.facts = {};
  });
  afterEach(cleanup);

  it('mantém mapa e alternativa textual no mesmo recorte autorizado', () => {
    renderPage();
    expect(screen.getByLabelText('Mapa de vistorias')).toHaveTextContent('TCS-001, TCS-002');
    expect(screen.getByText('1 de 2 vistorias possuem coordenadas disponíveis.')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Lista das vistorias exibidas' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /Rua A/ }));
    expect(screen.getByRole('link', { name: 'Abrir vistoria' })).toHaveAttribute('href', expect.stringContaining('/portal/municipal/vistorias/1'));
  });

  it('mostra o bairro do ponto selecionado quando a leitura complementar responde', () => {
    const id = '5f2a0c1e-1111-4222-8333-444455556666';
    mocks.query.data!.items[0].id = id;
    mocks.facts = { data: new Map([[id, { risk: null, agentName: null, neighborhood: 'Centro', score: null, formularioId: null }]]) };
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /Rua A/ }));
    expect(screen.getByText('Centro')).toBeVisible();
    expect(screen.getAllByText('Bueiro e drenagem').length).toBeGreaterThan(1);
  });

  it.each(['r4', 'crítico'])('apresenta %s como R4 Risco muito alto e mantém o filtro funcional', (risk) => {
    mocks.query.data!.items[0].risk_level = risk;
    renderPage();
    const riskFilter = screen.getByRole('button', { name: /R4\s*Risco muito alto\s*1/ });
    fireEvent.click(riskFilter);
    expect(riskFilter).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('location')).toHaveTextContent('risco=R4');
    expect(screen.getByLabelText('Mapa de vistorias')).toHaveTextContent('TCS-001');
    expect(screen.queryByText('TCS-002')).not.toBeInTheDocument();
  });

  it('persiste busca e status na URL e aplica o mesmo filtro à lista e ao mapa', () => {
    renderPage('/portal/municipal/mapa?status=pendente');
    fireEvent.change(screen.getByPlaceholderText('Buscar vistoria ou endereço'), { target: { value: 'Rua B' } });
    expect(screen.getByLabelText('Mapa de vistorias')).toHaveTextContent('TCS-002');
    expect(screen.queryByText('TCS-001')).not.toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('status=pendente&busca=Rua+B');
  });

  it('filtra por um ou mais tipos de vistoria e limpa', () => {
    renderPage('/portal/municipal/mapa?tipo=inspecao_bueiro_drenagem');
    expect(screen.getByLabelText('Mapa de vistorias')).toHaveTextContent('TCS-001');
    expect(screen.queryByText('TCS-002')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tipo de vistoria (1)' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Alagamento e inundação/ }));
    expect(screen.getByLabelText('Mapa de vistorias')).toHaveTextContent('TCS-001, TCS-002');
    fireEvent.click(screen.getByRole('button', { name: 'Limpar' }));
    expect(screen.getByTestId('location')).not.toHaveTextContent('tipo=');
  });

  it('diferencia vazio real de filtro sem resultado', () => {
    const { rerender } = renderPage('/portal/municipal/mapa?busca=inexistente');
    expect(screen.getByRole('heading', { name: 'Nenhum ponto corresponde aos filtros' })).toBeVisible();
    mocks.query.data = { items: [] };
    rerender(<MemoryRouter><PortalMapPage /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Nenhuma vistoria no mapa' })).toBeVisible();
  });

  it('trata coordenadas fora dos limites geográficos como indisponíveis', () => {
    mocks.query.data = { items: [{ id: '1', protocol: 'TCS-001', status: 'concluida', address: 'Rua A', latitude: 91, longitude: -34.9 }] };
    renderPage();
    expect(screen.getByText('0 de 1 vistoria possui coordenadas disponíveis.')).toBeVisible();
    expect(screen.getByText(/Sem coordenadas/)).toBeVisible();
  });

  it('oferece retry quando o escopo do mapa falha', () => {
    mocks.query.isError = true;
    mocks.query.data = undefined;
    renderPage();
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar as vistorias do mapa');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(mocks.query.refetch).toHaveBeenCalledOnce();
  });

  it('não apresenta violações automatizadas de acessibilidade', async () => {
    const { container } = renderPage();
    expect((await axe(container)).violations).toEqual([]);
  });
});
