// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement, ReactNode } from 'react';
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

const signOut = vi.fn(async () => ({ error: null as string | null }));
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

function renderChrome(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(ui, { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
}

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
    ['/app/planos', 'Planos'],
    ['/app/negocio/indicadores', 'Indicadores'],
    ['/app/assinaturas', 'Assinaturas'],
    ['/app/sessoes', 'Sessões e dispositivos'],
    ['/app/suporte', 'Suporte'],
    ['/app/staff', 'Pessoas e acessos'],
    ['/app/auditoria', 'Auditoria'],
    ['/app/desenvolvimento/versoes', 'Versões e builds'],
    ['/app/desenvolvimento/builds', 'Builds'],
    ['/app/desenvolvimento/formularios', 'Formulários'],
    ['/app/desenvolvimento/regras-risco', 'Regras de risco'],
    ['/app/desenvolvimento/sincronizacao', 'Saúde técnica'],
    ['/app/desenvolvimento/armazenamento', 'Armazenamento'],
    ['/app/desenvolvimento/logs', 'Logs e erros'],
    ['/app/referencia-ui', 'Interface do produto'],
  ])('mantém contexto visível na rota %s', (path, title) => {
    renderChrome(
      <MemoryRouter initialEntries={[path]}>
        <AppHeader onOpenMobile={vi.fn()} density="comfortable" onDensityChange={vi.fn()}
          theme="dark"
          onThemeChange={() => {}} />
      </MemoryRouter>,
    );

    expect(screen.getByText(title)).toBeInTheDocument();
  });

  it('mantém sidebar de 248 px e ações aprovadas no header', () => {
    renderChrome(
      <MemoryRouter initialEntries={['/app/clientes']}>
        <AppSidebar collapsed={false} onCollapsedChange={vi.fn()} />
        <AppHeader onOpenMobile={vi.fn()} density="comfortable" onDensityChange={vi.fn()}
          theme="dark"
          onThemeChange={() => {}} />
      </MemoryRouter>,
    );

    expect(screen.getByLabelText('Navegação do console')).toHaveClass('w-[248px]');
    expect(screen.getAllByRole('link', { name: /Visão geral/ }).some((link) => link.getAttribute('href') === '/app')).toBe(true);
    expect(screen.queryByPlaceholderText('Buscar cliente…')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Novo cliente/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abrir notificações' })).toBeVisible();
  });

  it('mantém navegação recolhida com área de toque confortável', () => {
    renderChrome(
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
    const { unmount } = renderChrome(<MemoryRouter initialEntries={['/app']}><AppSidebar collapsed={false} onCollapsedChange={vi.fn()} /></MemoryRouter>);
    expect(screen.queryByRole('link', { name: 'Faturas' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Assinaturas' })).toBeVisible();
    unmount();
    billing.active = true;
    renderChrome(<MemoryRouter initialEntries={['/app']}><AppSidebar collapsed={false} onCollapsedChange={vi.fn()} /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Faturas' })).toHaveAttribute('href', '/app/faturas');
    billing.active = false;
  });

  it('filtra os módulos diretamente no menu lateral', async () => {
    const user = userEvent.setup();
    renderChrome(
      <MemoryRouter initialEntries={['/app']}>
        <AppSidebar collapsed={false} onCollapsedChange={vi.fn()} />
      </MemoryRouter>,
    );

    await user.type(screen.getByRole('textbox', { name: 'Pesquisar no menu' }), 'auditoria');

    expect(screen.getByRole('link', { name: 'Auditoria' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Clientes' })).not.toBeInTheDocument();
  });

  it('não apresenta violações automatizadas de acessibilidade', async () => {
    const { container } = renderChrome(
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
    renderChrome(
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

  it('mostra a pessoa no rodapé do menu, sem repetir a saída do topo', () => {
    renderChrome(
      <MemoryRouter initialEntries={['/app']}>
        <AppSidebar collapsed={false} onCollapsedChange={vi.fn()} />
      </MemoryRouter>,
    );

    expect(screen.queryByRole('button', { name: 'Sair' })).not.toBeInTheDocument();
    expect(screen.getByText('Pedro Paulo')).toBeVisible();
  });

  it('abre o menu da conta pelo rodapé com o nome da pessoa e sai', async () => {
    const user = userEvent.setup();
    renderChrome(
      <MemoryRouter initialEntries={['/app']}>
        <AppSidebar collapsed={false} onCollapsedChange={vi.fn()} />
      </MemoryRouter>,
    );

    const account = screen.getByRole('button', { name: 'Conta e sair' });
    expect(account).toHaveTextContent('Pedro Paulo');
    await user.click(account);
    await user.click(await screen.findByRole('menuitem', { name: 'Sair' }));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('avisa quando a saída falha e mantém o menu aberto', async () => {
    const user = userEvent.setup();
    signOut.mockResolvedValueOnce({ error: 'Não foi possível sair. Sua sessão continua aberta; tente novamente.' });
    renderChrome(
      <MemoryRouter initialEntries={['/app']}>
        <AppSidebar collapsed={false} onCollapsedChange={vi.fn()} />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: 'Conta e sair' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Sair' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('sessão continua aberta');
    expect(screen.getByRole('menuitem', { name: 'Sair' })).not.toHaveAttribute('data-disabled');
  });

  it('mostra Produto › Formulários › nome quando a página abre um item', async () => {
    const { ToolbarProvider, useToolbarCrumb } = await import('./Toolbar');
    function Item() { useToolbarCrumb('Vistoria de árvores'); return null; }
    renderChrome(
      <MemoryRouter initialEntries={['/app/desenvolvimento/formularios']}>
        <ToolbarProvider><AppHeader onOpenMobile={vi.fn()} /><Item /></ToolbarProvider>
      </MemoryRouter>,
    );
    const nav = screen.getByRole('navigation', { name: 'Caminho' });
    expect(nav).toHaveTextContent(/Produto.*Formulários.*Vistoria de árvores/);
    expect(screen.getByRole('link', { name: 'Formulários' })).toHaveAttribute('href', '/app/desenvolvimento/formularios');
  });
});
