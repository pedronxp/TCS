// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { IaNav } from './ia/IaNav';
import { ConsoleWhatsAppPage } from './ConsoleWhatsAppPage';

vi.mock('@/config/modules', () => ({ WHATSAPP_ENABLED: true, AI_ENABLED: true }));
vi.mock('@/lib/comunicados', () => ({
  fetchOrgsComunicadosConsole: vi.fn().mockResolvedValue([
    { organizationId: 'org-1', organizationName: 'Prefeitura Exemplo', municipality: 'Cidade Exemplo', comunicadosPublicados: 1, comunidadesAtivas: 2, numerosVinculados: 1, enviosPendentes: 0, enviosFalhas: 0, runtime: { state: 'online', sessionsOnline: 1, sessionsTotal: 1 } },
  ]),
}));

afterEach(cleanup);

describe('WhatsApp e IA no console (módulos ligados)', () => {
  it('segue o cabeçalho e os indicadores da prancha', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={client}><MemoryRouter><ConsoleWhatsAppPage /></MemoryRouter></QueryClientProvider>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'WhatsApp e IA' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'IA e automação' })).toHaveAttribute('href', '/app/ia');
    expect(await screen.findByText('Prefeitura Exemplo')).toBeVisible();
    expect(screen.getByText('Bot respondendo normalmente')).toBeVisible();
    expect(screen.getByText('Com chat vinculado')).toBeVisible();
    expect((await axe(container)).violations.map((violation) => violation.id)).toEqual([]);
  });

  it('navegação da IA usa os rótulos da prancha', () => {
    render(<MemoryRouter initialEntries={['/app/ia/rollout']}><IaNav /></MemoryRouter>);
    const nav = screen.getByRole('navigation', { name: 'Módulo IA' });
    expect(nav).toHaveTextContent('Visão geralChaves de APIAgente WhatsAppLiberaçãoAcessosUso e sessões');
    expect(screen.getByRole('link', { name: 'Liberação' })).toHaveAttribute('aria-current', 'page');
  });
});
