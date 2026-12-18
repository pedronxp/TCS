// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConsoleShell } from './ConsoleShell';

globalThis.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

vi.mock('./AppHeader', () => ({
  AppHeader: ({ onOpenMobile, mobileTriggerRef, sidebarCollapsed, onSidebarCollapsedChange, density, onDensityChange }: {
    onOpenMobile: () => void;
    mobileTriggerRef: React.RefObject<HTMLButtonElement>;
    sidebarCollapsed: boolean;
    onSidebarCollapsedChange: (collapsed: boolean) => void;
    density: 'comfortable' | 'compact';
    onDensityChange: (density: 'comfortable' | 'compact') => void;
  }) => (
    <header>
      <span>Densidade: {density}</span>
      <button type="button" onClick={() => onSidebarCollapsedChange(!sidebarCollapsed)}>Menu lateral</button>
      <button type="button" ref={mobileTriggerRef} onClick={onOpenMobile}>Abrir navegação</button>
      <button type="button" onClick={() => onDensityChange('compact')}>Usar densidade compacta</button>
    </header>
  ),
}));

vi.mock('./AppSidebar', () => ({
  AppSidebar: ({ onNavigate }: { onNavigate?: () => void }) => (
    <nav aria-label={onNavigate ? 'Navegação móvel simulada' : 'Navegação desktop simulada'}>
      <Link to="/app/clientes" onClick={onNavigate}>{onNavigate ? 'Clientes na gaveta' : 'Clientes no menu'}</Link>
    </nav>
  ),
}));

vi.mock('./CommandPalette', () => ({
  CommandPalette: () => <div data-testid="command-palette-simulado" />,
}));

function renderShell(path = '/app') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/app" element={<ConsoleShell />}>
          <Route index element={<h1>Painel interno</h1>} />
          <Route path="clientes" element={<h1>Clientes internos</h1>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  document.body.style.overflow = '';
});

describe('estrutura do novo console', () => {
  it('oferece salto de teclado e região principal focável', () => {
    renderShell();

    expect(screen.getByRole('link', { name: 'Pular para o conteúdo' })).toHaveAttribute('href', '#console-content');
    expect(screen.getByRole('main', { name: 'Conteúdo do console' })).toHaveAttribute('id', 'console-content');
    expect(screen.getByRole('heading', { name: 'Painel interno' })).toBeVisible();
    expect(document.title).toBe('Visão geral — TCS Console');
  });

  it('preserva preferência de densidade e abre a navegação móvel como sheet', async () => {
    const user = userEvent.setup();
    renderShell('/app/clientes');

    await user.click(screen.getByRole('button', { name: 'Usar densidade compacta' }));
    expect(screen.getByText('Densidade: compact')).toBeVisible();
    await waitFor(() => expect(localStorage.getItem('tcs.console.density')).toBe('compact'));

    await user.click(screen.getByRole('button', { name: 'Abrir navegação' }));
    expect(screen.getByRole('dialog', { name: 'Navegação do console' })).toBeVisible();
    expect(screen.getByRole('navigation', { name: 'Navegação móvel simulada' })).toBeVisible();
  });

  it('esconde o menu lateral e lembra a escolha ao recarregar', async () => {
    const user = userEvent.setup();
    const { unmount } = renderShell();
    const sidebar = () => document.getElementById('console-sidebar');
    expect(sidebar()).not.toHaveClass('invisible');

    await user.click(screen.getByRole('button', { name: 'Menu lateral' }));
    expect(sidebar()).toHaveClass('invisible', 'w-0');
    unmount();

    renderShell();
    expect(sidebar()).toHaveClass('invisible');
    await user.click(screen.getByRole('button', { name: 'Menu lateral' }));
    expect(sidebar()).not.toHaveClass('invisible');
  });

  it('fecha a gaveta ao escolher um item, devolve o foco e abre a página do topo', async () => {
    const user = userEvent.setup();
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    renderShell();
    expect(scrollTo).not.toHaveBeenCalled();

    const trigger = screen.getByRole('button', { name: 'Abrir navegação' });
    await user.click(trigger);
    await user.click(screen.getByRole('link', { name: 'Clientes na gaveta' }));

    expect(screen.getByRole('heading', { name: 'Clientes internos' })).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  });
});
