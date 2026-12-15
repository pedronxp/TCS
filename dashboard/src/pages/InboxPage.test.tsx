// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import type { InboxItem } from '@/lib/inbox';
import { InboxPage } from './InboxPage';

const mocks = vi.hoisted(() => ({
  getInbox: vi.fn(),
  markInboxMessageRead: vi.fn(),
  markAllInboxMessagesRead: vi.fn(),
}));

vi.mock('@/lib/inbox', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/inbox')>()),
  getInbox: mocks.getInbox,
  markInboxMessageRead: mocks.markInboxMessageRead,
  markAllInboxMessagesRead: mocks.markAllInboxMessagesRead,
}));

function item(partial: Partial<InboxItem> & Pick<InboxItem, 'id' | 'title'>): InboxItem {
  return {
    eventType: 'system.event',
    moduleKey: 'system',
    severity: 'info',
    body: 'Detalhe da mensagem.',
    routeKey: null,
    organizationId: null,
    entityType: null,
    entityId: null,
    payload: {},
    threadKey: null,
    createdAt: '2026-12-15T12:00:00Z',
    readAt: null,
    ...partial,
  };
}

const items = [
  item({ id: 'm1', title: 'Cliente com cadastro incompleto', severity: 'warning', moduleKey: 'customers', routeKey: 'customer.updated', entityId: 'org-9', createdAt: '2026-12-15T13:00:00Z' }),
  item({ id: 'm2', title: 'Aviso push concluído', moduleKey: 'notifications', readAt: '2026-12-14T10:00:00Z', createdAt: '2026-12-14T09:00:00Z' }),
];

function renderPage(workspace: 'internal' | 'organization' = 'internal') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const home = workspace === 'internal' ? '/app/mensagens' : '/portal/municipal/mensagens';
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[home]}>
        <Routes>
          <Route path={home} element={<InboxPage workspace={workspace} />} />
          <Route path="/app/clientes/:id" element={<p>Página do cliente</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('InboxPage', () => {
  beforeEach(() => {
    mocks.getInbox.mockResolvedValue({ unreadCount: 1, items });
    mocks.markInboxMessageRead.mockResolvedValue(undefined);
    mocks.markAllInboxMessagesRead.mockResolvedValue(undefined);
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('mostra lista de conversas e a mensagem aberta, como na prancha', async () => {
    const { container } = renderPage();
    expect(screen.getByRole('heading', { level: 1, name: 'Mensagens' })).toBeVisible();
    const list = screen.getByRole('region', { name: 'Lista de mensagens' });
    expect(await within(list).findByText('Cliente com cadastro incompleto')).toBeVisible();
    expect(within(list).getByText('1 não lida')).toBeVisible();
    const opened = screen.getByRole('region', { name: 'Mensagem aberta' });
    expect(within(opened).getByRole('heading', { name: 'Clientes' })).toBeVisible();
    expect(within(opened).getByText('Atenção')).toBeVisible();
    expect(within(opened).getByText('Mensagens do sistema não aceitam resposta. Use o botão de cada aviso para agir.')).toBeVisible();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('filtra por não lidas e busca, com estado vazio', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findAllByText('Aviso push concluído');
    await user.click(screen.getByRole('radio', { name: 'Não lidas' }));
    expect(screen.getByRole('radio', { name: 'Não lidas' })).toHaveAttribute('aria-checked', 'true');
    const list = screen.getByRole('region', { name: 'Lista de mensagens' });
    expect(within(list).queryByText('Aviso push concluído')).not.toBeInTheDocument();
    await user.type(screen.getByRole('searchbox', { name: 'Buscar mensagens' }), 'inexistente');
    expect(screen.getByText('Nenhuma mensagem neste filtro')).toBeVisible();
  });

  it('abrir a conversa marca como lida e a ação leva à rota da mensagem', async () => {
    const user = userEvent.setup();
    renderPage();
    const list = screen.getByRole('region', { name: 'Lista de mensagens' });
    await user.click(await within(list).findByRole('button', { name: /Cliente com cadastro incompleto/ }));
    await waitFor(() => expect(mocks.markInboxMessageRead).toHaveBeenCalledWith('m1', 'internal'));
    await user.click(screen.getByRole('button', { name: 'Abrir cliente' }));
    expect(await screen.findByText('Página do cliente')).toBeVisible();
  });

  it('marca todas como lidas', async () => {
    const user = userEvent.setup();
    renderPage('organization');
    await screen.findAllByText('Cliente com cadastro incompleto');
    await user.click(screen.getByRole('button', { name: 'Marcar todas como lidas' }));
    await waitFor(() => expect(mocks.markAllInboxMessagesRead).toHaveBeenCalledWith('organization'));
    expect(screen.getByText(/Mensagem do sistema/)).toBeVisible();
  });
});
