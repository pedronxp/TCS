// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { axe } from 'vitest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PortalDashboardPage } from './PortalDashboardPage';
import type { PortalAccessContext, PortalDashboardData } from '@/types/portal';
import { startOfDay, type HomeInspection } from './portalHomeData';

type Hsl = readonly [number, number, number];

const contrastCases: ReadonlyArray<readonly [string, Hsl, Hsl]> = [
  ['texto light sobre o fundo da página', [0, 0, 9], [0, 0, 98]],
  ['texto light sobre fundo secundário', [0, 0, 9], [0, 0, 96]],
  ['texto light sobre fundo de sucesso', [0, 0, 9], [158, 50, 96]],
  ['texto light sobre fundo de alerta', [0, 0, 9], [38, 80, 95]],
  ['texto light sobre fundo destrutivo', [0, 0, 9], [0, 70, 96]],
  ['texto dark sobre o fundo da página', [0, 0, 98], [0, 0, 9]],
  ['texto dark sobre fundo secundário', [0, 0, 98], [0, 0, 15]],
  ['texto dark sobre fundo de sucesso', [0, 0, 98], [158, 40, 15]],
  ['texto dark sobre fundo de alerta', [0, 0, 98], [38, 60, 15]],
  ['texto dark sobre fundo destrutivo', [0, 0, 98], [0, 60, 15]],
];

const queryState = vi.hoisted(() => ({
  data: null as PortalDashboardData | null,
  isLoading: false,
  isError: false,
  isFetching: false,
  refetch: vi.fn(),
  options: null as { queryKey?: readonly unknown[]; enabled?: boolean } | null,
}));

const authState = vi.hoisted(() => ({ access: null as PortalAccessContext | null }));

type ExtraState = { data?: unknown; isLoading?: boolean; isError?: boolean };
const extraStates = vi.hoisted(() => ({
  inspections: {} as ExtraState,
  qe: {} as ExtraState,
  acknowledgements: {} as ExtraState,
  keys: [] as Array<readonly unknown[]>,
}));

vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: { queryKey?: readonly unknown[]; enabled?: boolean }) => {
    const scope = options.queryKey?.[1];
    if (scope === 'dashboard') {
      queryState.options = options;
      return queryState;
    }
    extraStates.keys.push(options.queryKey ?? []);
    const state = scope === 'home-inspections'
      ? extraStates.inspections
      : scope === 'home-qe'
        ? extraStates.qe
        : extraStates.acknowledgements;
    // Consulta desligada (sem permissão) nunca entrega dado.
    return options.enabled === false ? {} : state;
  },
}));
vi.mock('@/contexts/PortalAuthContext', () => ({ usePortalAuth: () => authState }));
vi.mock('@/components/portal/PortalOnboardingChecklist', () => ({ PortalOnboardingChecklist: () => null }));

function individualAccess(overrides: Partial<PortalAccessContext> = {}): PortalAccessContext {
  return {
    accountKind: 'individual',
    userId: 'user-1',
    displayName: 'Ana Lima',
    organizationId: null,
    organizationName: null,
    role: null,
    membershipStatus: null,
    subscriptionStatus: 'active',
    cancelAtPeriodEnd: false,
    planId: 'plan-1',
    planVersionId: 'version-1',
    planName: 'Profissional',
    features: {},
    limits: {},
    usage: {},
    permissions: ['dashboard.read', 'inspection.read', 'inspection.create', 'appointment.read'],
    creationAllowed: true,
    restrictionCause: null,
    ...overrides,
  };
}

const dashboardData: PortalDashboardData = {
  metrics: [
    { key: 'inspections', label: 'Vistorias no escopo', value: 12 },
    { key: 'appointments', label: 'Próximos agendamentos', value: 2 },
  ],
  recentInspections: [{ id: 'inspection-1', protocol: 'VIS-1042', status: 'concluída', riskLevel: null, occurredAt: '2026-08-08T12:00:00Z' }],
  upcoming: [{ id: 'appointment-1', title: 'Visita ao lote 12', scheduledAt: '2026-08-09T12:00:00Z', status: 'agendada' }],
};

afterEach(() => {
  cleanup();
  authState.access = null;
  queryState.data = null;
  queryState.isLoading = false;
  queryState.isError = false;
  queryState.isFetching = false;
  queryState.refetch.mockReset();
  queryState.options = null;
  extraStates.inspections = {};
  extraStates.qe = {};
  extraStates.acknowledgements = {};
  extraStates.keys = [];
  delete document.documentElement.dataset.theme;
});

describe('dashboard do portal', () => {
  it.each(['light', 'dark'] as const)('prioriza dados reais e mantém contraste no tema %s', async (theme) => {
    authState.access = individualAccess();
    queryState.data = dashboardData;
    const { container } = render(<MemoryRouter><PortalDashboardPage /></MemoryRouter>);
    document.documentElement.dataset.theme = theme;

    expect(screen.getByRole('heading', { level: 1, name: 'Início' })).toBeVisible();
    expect(screen.queryByText(/Olá, /)).not.toBeInTheDocument();
    expect(screen.getByText(/Plano Profissional · uso individual/)).toBeVisible();
    expect(screen.getByText('12')).toBeVisible();
    expect(screen.getByText('VIS-1042')).toBeVisible();
    expect(screen.getByText('Visita ao lote 12')).toBeVisible();
    expect(screen.getByRole('link', { name: /Novo agendamento/ })).toHaveAttribute('href', '/portal/individual/agenda?novo=1');
    const result = await axe(container);
    expect(result.violations).toEqual([]);
  });

  it.each(contrastCases)('mantém razão AA determinística para %s', (_label, foreground, background) => {
    expect(contrastRatio(foreground, background)).toBeGreaterThanOrEqual(4.5);
  });

  it('não expõe módulos nem CTA quando faltam permissões efetivas', () => {
    authState.access = individualAccess({
      planName: null,
      permissions: ['dashboard.read'],
      creationAllowed: false,
      restrictionCause: 'plan_feature',
    });
    queryState.data = dashboardData;
    render(<MemoryRouter><PortalDashboardPage /></MemoryRouter>);

    expect(screen.getByText(/Plano não definido/)).toBeVisible();
    expect(screen.getByText('Vistorias fora do seu acesso')).toBeVisible();
    expect(screen.getByText('Agenda fora do seu acesso')).toBeVisible();
    expect(screen.queryByText('VIS-1042')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Novo agendamento/ })).not.toBeInTheDocument();
  });

  it('mantém um skeleton estável e respeita reduced-motion', () => {
    authState.access = individualAccess();
    queryState.isLoading = true;
    const { container } = render(<MemoryRouter><PortalDashboardPage /></MemoryRouter>);

    expect(screen.getByRole('status', { name: 'Carregando panorama' })).toBeVisible();
    expect(container.querySelectorAll('.h-\\[118px\\]')).toHaveLength(4);
    container.querySelectorAll('.animate-pulse').forEach((skeleton) => expect(skeleton).toHaveClass('motion-reduce:animate-none'));
  });

  it('oferece retry honesto quando a consulta falha', async () => {
    const user = userEvent.setup();
    authState.access = individualAccess();
    queryState.isError = true;
    render(<MemoryRouter><PortalDashboardPage /></MemoryRouter>);

    expect(screen.getByRole('alert')).toHaveTextContent('Os dados não foram substituídos por estimativas.');
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(queryState.refetch).toHaveBeenCalledOnce();
  });

  it('mantém cache utilizável sem afirmar que está atualizado quando o refetch falha', async () => {
    const user = userEvent.setup();
    authState.access = individualAccess();
    queryState.data = dashboardData;
    queryState.isError = true;
    render(<MemoryRouter><PortalDashboardPage /></MemoryRouter>);

    expect(screen.getByRole('status')).toHaveTextContent('Os dados abaixo são da última atualização disponível e podem estar desatualizados.');
    expect(screen.getByText('Últimos dados disponíveis')).toBeVisible();
    expect(screen.queryByText(/Dados do seu escopo/)).not.toBeInTheDocument();
    expect(screen.getByText('VIS-1042')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(queryState.refetch).toHaveBeenCalledOnce();
  });

  it('separa o cache ao atualizar o acesso individual para municipal', () => {
    authState.access = individualAccess();
    const view = render(<MemoryRouter><PortalDashboardPage /></MemoryRouter>);
    const individualKey = queryState.options?.queryKey;

    authState.access = individualAccess({
      accountKind: 'organization',
      organizationId: 'org-1',
      organizationName: 'Município Piloto',
      role: 'agent',
      membershipStatus: 'active',
      permissions: ['dashboard.read', 'inspection.read'],
    });
    view.rerender(<MemoryRouter><PortalDashboardPage /></MemoryRouter>);
    const municipalKey = queryState.options?.queryKey;

    expect(individualKey).toEqual([
      'portal', 'dashboard', 'user-1', 'individual', null, 'individual',
      'no-membership::active::version-1::creation-allowed::no-restriction::appointment.read|dashboard.read|inspection.create|inspection.read',
    ]);
    expect(municipalKey).toEqual([
      'portal', 'dashboard', 'user-1', 'organization', 'org-1', 'agent',
      'active::active::version-1::creation-allowed::no-restriction::dashboard.read|inspection.read',
    ]);
    expect(municipalKey).not.toEqual(individualKey);
  });

  it('separa o cache quando o perfil de autorização municipal muda', () => {
    authState.access = individualAccess({
      accountKind: 'organization',
      organizationId: 'org-1',
      organizationName: 'Município Piloto',
      role: 'supervisor',
      membershipStatus: 'active',
      permissions: ['dashboard.read', 'inspection.read', 'team.read'],
    });
    const view = render(<MemoryRouter><PortalDashboardPage /></MemoryRouter>);
    const supervisorKey = queryState.options?.queryKey;

    authState.access = { ...authState.access, role: 'agent', permissions: ['dashboard.read', 'inspection.read'] };
    view.rerender(<MemoryRouter><PortalDashboardPage /></MemoryRouter>);
    const agentKey = queryState.options?.queryKey;

    expect(supervisorKey).not.toEqual(agentKey);
    expect(supervisorKey).toContain('supervisor');
    expect(agentKey).toContain('agent');
  });

  it('separa o cache quando a autorização muda sem alterar a função', () => {
    authState.access = individualAccess({
      accountKind: 'organization',
      organizationId: 'org-1',
      organizationName: 'Município Piloto',
      role: 'agent',
      membershipStatus: 'active',
      permissions: ['dashboard.read', 'inspection.read'],
    });
    const view = render(<MemoryRouter><PortalDashboardPage /></MemoryRouter>);
    const activeKey = queryState.options?.queryKey;

    authState.access = {
      ...authState.access,
      subscriptionStatus: 'past_due',
      creationAllowed: false,
      restrictionCause: 'subscription_past_due',
      permissions: ['dashboard.read'],
    };
    view.rerender(<MemoryRouter><PortalDashboardPage /></MemoryRouter>);
    const restrictedKey = queryState.options?.queryKey;

    expect(restrictedKey).not.toEqual(activeKey);
    expect(restrictedKey?.at(-1)).toContain('creation-blocked');
    expect(restrictedKey?.at(-1)).toContain('subscription_past_due');
  });
});

function municipalAccess(overrides: Partial<PortalAccessContext> = {}): PortalAccessContext {
  return individualAccess({
    accountKind: 'organization',
    organizationId: 'org-1',
    organizationName: 'Cataguases (MG)',
    role: 'admin',
    membershipStatus: 'active',
    planName: 'Municipal',
    permissions: ['dashboard.read', 'inspection.read', 'appointment.read', 'document.read'],
    ...overrides,
  });
}

function homeInspection(overrides: Partial<HomeInspection>): HomeInspection {
  return {
    id: 'v-1', protocol: 'PROT-2026/0411', status: 'concluida', qeStatus: null, risk: 'R3',
    occurredAt: new Date().toISOString(), address: 'Rua Coronel Vieira, 120', neighborhood: 'Centro',
    agentName: 'Ana Souza', formularioId: 'risco_inundacao_v1',
    ...overrides,
  };
}

const atToday = () => new Date(startOfDay(new Date()).getTime() + 60_000).toISOString();
const atYesterday = () => new Date(startOfDay(new Date(), -1).getTime() + 3_600_000).toISOString();

describe('blocos complementares do Início', () => {
  it('mostra indicadores, R3/R4, fila de QE e ciências do escopo municipal', async () => {
    authState.access = municipalAccess();
    queryState.data = { ...dashboardData, metrics: [{ key: 'inspections', label: 'Vistorias no escopo', value: 99 }] };
    const r4 = homeInspection({ id: 'v-r4', risk: 'R4', occurredAt: atToday(), qeStatus: 'pendente' });
    const r3 = homeInspection({ id: 'v-r3', risk: 'R3', occurredAt: atYesterday(), address: 'Av. Astolfo Dutra, 845', neighborhood: 'Vila Nova', agentName: 'Marcos Lima', qeStatus: 'devolvida' });
    const r1 = homeInspection({ id: 'v-r1', risk: 'R1', occurredAt: atToday() });
    extraStates.inspections = { data: { window: { items: [r4, r1, r3], truncated: false }, display: [r4, r3] } };
    extraStates.qe = { data: { truncated: false, items: [
      { reviewId: 'q-1', inspectionId: 'v-r1', cycle: 1, queuedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(), inspection: { ...r1, qeStatus: 'pendente' } },
      { reviewId: 'q-2', inspectionId: 'v-r4', cycle: 2, queuedAt: new Date(Date.now() - 3 * 3_600_000).toISOString(), inspection: { ...r4, qeStatus: 'pendente' } },
    ] } };
    extraStates.acknowledgements = { data: { section: 'ciencias', summary: {}, items: [
      { id: 'd-1', status: 'link_sent', inspection_protocol: 'PROT-2026/0409', expires_at: '2026-12-20T12:00:00Z' },
      { id: 'd-2', status: 'pending', inspection_protocol: 'PROT-2026/0384' },
      { id: 'd-3', status: 'acknowledged', inspection_protocol: 'PROT-2026/0300' },
    ] } };
    const { container } = render(<MemoryRouter><PortalDashboardPage /></MemoryRouter>);

    const today = screen.getByRole('link', { name: /Vistorias hoje/ });
    expect(today).toHaveTextContent('2');
    expect(today).toHaveTextContent('1 a mais que ontem');
    expect(screen.getByRole('link', { name: /R3 e R4 em 7 dias/ })).toHaveTextContent('1 em Risco muito alto');
    expect(screen.getByText('Na fila de QE').closest('div')).toHaveTextContent('Mais antiga há 2 dias');
    expect(screen.getByRole('link', { name: /Ciências pendentes/ })).toHaveTextContent('1 com link enviado');
    expect(screen.queryByText('Vistorias no escopo')).not.toBeInTheDocument();

    const highRisk = screen.getByRole('region', { name: 'Vistorias R3 e R4 recentes' });
    expect(within(highRisk).getByText('Av. Astolfo Dutra, 845')).toBeVisible();
    expect(within(highRisk).getByText('Vila Nova · Marcos Lima · Alagamento e inundação')).toBeVisible();
    expect(within(highRisk).getByText('Em revisão')).toBeVisible();
    expect(within(highRisk).getByText('Devolvida')).toBeVisible();
    expect(within(highRisk).queryByText(/v-r4/)).not.toBeInTheDocument();

    const qe = screen.getByRole('region', { name: 'Fila de qualidade (QE)' });
    expect(within(qe).getByText('2 aguardando revisão')).toBeVisible();
    expect(within(qe).getByText('Ciclo 2')).toBeVisible();
    expect(within(qe).getByText('Ana Souza · reenviada após devolução')).toBeVisible();
    // R4 vem antes do R1, mesmo sendo mais recente.
    const qeRows = within(qe).getAllByRole('link');
    expect(qeRows[0]).toHaveTextContent('R4');

    const acknowledgements = screen.getByRole('region', { name: 'Ciências pendentes' });
    expect(within(acknowledgements).getByText('2 aguardando o morador')).toBeVisible();
    expect(within(acknowledgements).getByText('Documento PROT-2026/0409')).toBeVisible();
    expect(within(acknowledgements).queryByText('Documento PROT-2026/0300')).not.toBeInTheDocument();

    const result = await axe(container);
    expect(result.violations).toEqual([]);
  });

  it('oculta os blocos sem dado e volta aos números do portal quando as leituras falham', () => {
    authState.access = municipalAccess();
    queryState.data = { ...dashboardData, metrics: [{ key: 'inspections', label: 'Vistorias no escopo', value: 99 }] };
    extraStates.inspections = { isError: true };
    extraStates.qe = { isError: true };
    extraStates.acknowledgements = { isError: true };
    render(<MemoryRouter><PortalDashboardPage /></MemoryRouter>);

    expect(screen.getByText('Vistorias no escopo')).toBeVisible();
    expect(screen.getByText('99')).toBeVisible();
    expect(screen.queryByText('Vistorias hoje')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Fila de qualidade (QE)' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Ciências pendentes' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Vistorias recentes' })).toHaveTextContent('VIS-1042');
  });

  it('não consulta nem mostra a fila de QE para agente', () => {
    authState.access = municipalAccess({ role: 'agent' });
    queryState.data = dashboardData;
    extraStates.qe = { data: { truncated: false, items: [] } };
    render(<MemoryRouter><PortalDashboardPage /></MemoryRouter>);

    expect(screen.queryByText('Na fila de QE')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Fila de qualidade (QE)' })).not.toBeInTheDocument();
  });

  it('marca contagem parcial quando a leitura atinge o limite', () => {
    authState.access = municipalAccess({ permissions: ['dashboard.read', 'inspection.read'] });
    queryState.data = dashboardData;
    extraStates.inspections = { data: { window: { items: [homeInspection({ occurredAt: atToday() })], truncated: true }, display: [] } };
    render(<MemoryRouter><PortalDashboardPage /></MemoryRouter>);

    const today = screen.getByRole('link', { name: /Vistorias hoje/ });
    expect(today).toHaveTextContent('1+');
    expect(today).toHaveTextContent('Contagem parcial');
    expect(screen.getByText('Nenhuma vistoria R3 ou R4 nos últimos 7 dias')).toBeVisible();
  });

  it('mostra as vistorias do mês com endereço e protocolo oficial no uso individual', () => {
    authState.access = individualAccess({ permissions: ['dashboard.read', 'inspection.read', 'appointment.read'] });
    queryState.data = dashboardData;
    const own = homeInspection({ id: '5f2a0c1e-1111-4222-8333-444455556666', protocol: 'PROT-2026/0408-P', risk: 'R4', address: 'Estrada do Glória, km 3', formularioId: null });
    extraStates.inspections = { data: { window: { items: [own], truncated: false }, display: [own] } };
    render(<MemoryRouter><PortalDashboardPage /></MemoryRouter>);

    expect(screen.getByRole('link', { name: /Minhas vistorias/ })).toHaveTextContent('no mês · 1 em Risco muito alto');
    const recent = screen.getByRole('region', { name: 'Minhas vistorias recentes' });
    expect(within(recent).getByText('Estrada do Glória, km 3')).toBeVisible();
    expect(within(recent).getByText('PROT-2026/0408-P')).toBeVisible();
    expect(within(recent).queryByText(/5f2a0c1e/)).not.toBeInTheDocument();
    expect(extraStates.keys.some((key) => key[1] === 'home-qe')).toBe(true);
    expect(screen.queryByRole('region', { name: 'Fila de qualidade (QE)' })).not.toBeInTheDocument();
  });
});

function contrastRatio(foreground: Hsl, background: Hsl) {
  const foregroundLuminance = relativeLuminance(hslToRgb(foreground));
  const backgroundLuminance = relativeLuminance(hslToRgb(background));
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

function hslToRgb([hue, saturationPercent, lightnessPercent]: Hsl): [number, number, number] {
  const saturation = saturationPercent / 100;
  const lightness = lightnessPercent / 100;
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const segment = hue / 60;
  const secondary = chroma * (1 - Math.abs((segment % 2) - 1));
  let rgb: [number, number, number];

  if (segment < 1) rgb = [chroma, secondary, 0];
  else if (segment < 2) rgb = [secondary, chroma, 0];
  else if (segment < 3) rgb = [0, chroma, secondary];
  else if (segment < 4) rgb = [0, secondary, chroma];
  else if (segment < 5) rgb = [secondary, 0, chroma];
  else rgb = [chroma, 0, secondary];

  const match = lightness - chroma / 2;
  return rgb.map((channel) => channel + match) as [number, number, number];
}

function relativeLuminance(rgb: [number, number, number]) {
  const [red, green, blue] = rgb.map((channel) => (
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  ));
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}
