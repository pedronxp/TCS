// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { axe } from 'vitest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppHeader } from './AppHeader';
import { AppSidebar } from './AppSidebar';
import type { InternalPermission } from '@/types/internal';

globalThis.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const signOut = vi.fn();
const authState = vi.hoisted(() => ({
  profile: {
    displayName: 'Pedro Paulo',
    role: 'owner' as 'owner' | 'developer',
    permissions: [
      'dashboard.executive.read',
      'customer.read',
      'customer.write',
      'support.read',
      'commercial.read',
      'session.read',
      'staff.read',
      'audit.read',
      'configuration.publish',
    ] as InternalPermission[],
  },
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    profile: authState.profile,
    can: (permission: InternalPermission) => authState.profile.permissions.includes(permission),
    signOut,
  }),
}));

const billing = vi.hoisted(() => ({ active: false }));
vi.mock('@/hooks/useBillingActive', () => ({ useBillingActive: () => billing.active }));

vi.mock('@/hooks/useCustomers', () => ({
  useCustomers: () => ({ isLoading: false, data: { items: [] } }),
}));

afterEach(() => {
  cleanup();
  signOut.mockClear();
  authState.profile = {
    displayName: 'Pedro Paulo',
    role: 'owner',
    permissions: [
      'dashboard.executive.read', 'customer.read', 'customer.write', 'support.read',
      'commercial.read', 'session.read', 'staff.read', 'audit.read', 'configuration.publish',
    ],
  };
});

describe('Chrome do console', () => {
  it.each([
    ['/app', 'Visão geral'],
    ['/app/clientes', 'Carteira e implantação'],
    ['/app/clientes/organizacoes/aurora/resumo', 'Visão da organização'],
    ['/app/clientes/organizacoes/aurora/equipe?membro=user-1', 'Visão da organização'],
    ['/app/clientes/contas/maria/resumo', 'Visão da pessoa'],
    ['/app/planos', 'Planos e limites'],
    ['/app/negocio/indicadores', 'Indicadores comerciais'],
    ['/app/assinaturas', 'Assinaturas e ciclos'],
    ['/app/sessoes', 'Sessões e dispositivos'],
    ['/app/suporte', 'Central de atendimento'],
    ['/app/staff', 'Equipe e permissões'],
    ['/app/auditoria', 'Auditoria e eventos'],
    ['/app/desenvolvimento/versoes', 'Versões e canais'],
    ['/app/desenvolvimento/builds', 'Builds e pipelines'],
    ['/app/desenvolvimento/formularios', 'Formulários e versões'],
    ['/app/desenvolvimento/regras-risco', 'Regras e simulação'],
    ['/app/desenvolvimento/sincronizacao', 'Sincronização'],
    ['/app/desenvolvimento/armazenamento', 'Armazenamento'],
    ['/app/desenvolvimento/logs', 'Logs e erros'],
    ['/app/referencia-ui', 'Interface do produto'],
  ])('mantém contexto visível na rota %s', (path, title) => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <AppHeader onOpenMobile={vi.fn()} density="comfortable" onDensityChange={vi.fn()}
          theme="dark"
          onThemeChange={() => {}} />
      </MemoryRouter>,
    );

    expect(screen.getByText(title)).toBeInTheDocument();
  });

  it('mantém sidebar de 248 px e ações aprovadas no header', () => {
    render(
      <MemoryRouter initialEntries={['/app/clientes']}>
        <AppSidebar collapsed={false} onCollapsedChange={vi.fn()} />
        <AppHeader onOpenMobile={vi.fn()} density="comfortable" onDensityChange={vi.fn()}
          theme="dark"
          onThemeChange={() => {}} />
      </MemoryRouter>,
    );

    expect(screen.getByLabelText('Navegação do console')).toHaveClass('w-[248px]');
    expect(screen.getAllByRole('link', { name: /Visão geral/ }).some((link) => link.getAttribute('href') === '/app')).toBe(true);
    expect(screen.getByPlaceholderText('Buscar cliente…')).toBeVisible();
    expect(screen.queryByRole('button', { name: /Novo cliente/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abrir notificações' })).toBeVisible();
  });

  it('mantém navegação recolhida com área de toque confortável', () => {
    render(
      <MemoryRouter initialEntries={['/app']}>
        <AppSidebar collapsed onCollapsedChange={vi.fn()} />
      </MemoryRouter>,
    );

    expect(screen.getByLabelText('Navegação do console')).toHaveClass('w-[72px]');
    expect(screen.getByRole('button', { name: 'Expandir navegação' })).toHaveClass('h-7', 'w-7');
    expect(screen.getByRole('link', { name: 'Visão geral' })).toHaveClass('h-10', 'w-10');
  });

  it('esconde Faturas do menu com a cobrança desligada e mostra ao religar', () => {
    authState.profile.permissions = [...authState.profile.permissions, 'commercial.read'];
    billing.active = false;
    const { unmount } = render(<MemoryRouter initialEntries={['/app']}><AppSidebar collapsed={false} onCollapsedChange={vi.fn()} /></MemoryRouter>);
    expect(screen.queryByRole('link', { name: 'Faturas' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Assinaturas' })).toBeVisible();
    unmount();
    billing.active = true;
    render(<MemoryRouter initialEntries={['/app']}><AppSidebar collapsed={false} onCollapsedChange={vi.fn()} /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Faturas' })).toHaveAttribute('href', '/app/faturas');
    billing.active = false;
  });

  it('filtra os módulos diretamente no menu lateral', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/app']}>
        <AppSidebar collapsed={false} onCollapsedChange={vi.fn()} />
      </MemoryRouter>,
    );

    await user.type(screen.getByRole('textbox', { name: 'Pesquisar no menu' }), 'auditoria');

    expect(screen.getByRole('link', { name: 'Auditoria' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Clientes' })).not.toBeInTheDocument();
  });

  it('não apresenta violações automatizadas de acessibilidade', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/app/clientes']}>
        <AppSidebar collapsed={false} onCollapsedChange={vi.fn()} />
        <AppHeader onOpenMobile={vi.fn()} density="comfortable" onDensityChange={vi.fn()}
          theme="dark"
          onThemeChange={() => {}} />
      </MemoryRouter>,
    );
    const result = await axe(container);
    expect(result.violations).toEqual([]);
  });

  it('expõe composição técnica e destino real de alertas para developer', () => {
    authState.profile = {
      displayName: 'Daniel Developer',
      role: 'developer',
      permissions: ['dashboard.technical.read', 'technical.read', 'build.request'],
    };
    render(
      <MemoryRouter initialEntries={['/app']}>
        <AppSidebar collapsed={false} onCollapsedChange={vi.fn()} />
        <AppHeader onOpenMobile={vi.fn()} density="comfortable" onDensityChange={vi.fn()}
          theme="dark"
          onThemeChange={() => {}} />
      </MemoryRouter>,
    );

    expect(screen.getAllByText('Saúde técnica').length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /Saúde técnica/ }).some((link) => link.getAttribute('href') === '/app')).toBe(true);
    expect(screen.getByRole('button', { name: 'Abrir notificações' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Visão geral' })).not.toBeInTheDocument();
  });

  it('não repete no menu lateral a identidade/saída já disponíveis no topo', () => {
    render(
      <MemoryRouter initialEntries={['/app']}>
        <AppSidebar collapsed={false} onCollapsedChange={vi.fn()} />
      </MemoryRouter>,
    );

    expect(screen.queryByRole('button', { name: 'Sair' })).not.toBeInTheDocument();
    expect(screen.queryByText('Pedro Paulo')).not.toBeInTheDocument();
  });
});
