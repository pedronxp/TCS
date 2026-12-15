// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { NotificationCampaignsPage } from './NotificationCampaignsPage';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), invoke: vi.fn() }));

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: mocks.rpc, functions: { invoke: mocks.invoke } } }));
vi.mock('@/hooks/useAdministrativeMutation', () => ({
  useAdministrativeMutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

const campaigns = [
  { id: 'c1', title: 'Atualize o app', category: 'operational', priority: 'normal', municipio: null, target_platforms: ['android'], target_roles: [], status: 'completed', recipient_count: 418, sent_count: 412, failed_count: 6, skipped_count: 0, failure_reason: null, created_at: new Date().toISOString(), completed_at: new Date().toISOString(), scheduled_at: null },
  { id: 'c2', title: 'Lembrete de sincronização', category: 'operational', priority: 'normal', municipio: 'Cidade Exemplo', target_platforms: ['android'], target_roles: ['agent'], status: 'failed', recipient_count: 11, sent_count: 0, failed_count: 11, skipped_count: 0, failure_reason: null, created_at: new Date().toISOString(), completed_at: new Date().toISOString(), scheduled_at: null },
];

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><NotificationCampaignsPage /></QueryClientProvider>);
}

describe('NotificationCampaignsPage', () => {
  beforeEach(() => {
    mocks.rpc.mockImplementation(async (name: string) => {
      if (name === 'list_notification_campaigns') return { data: campaigns, error: null };
      if (name === 'get_notification_delivery_readiness') return { data: { total_active_endpoints: 3, eligible_users: 2, platforms: { android: 3 } }, error: null };
      return { data: null, error: null };
    });
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('mostra cabeçalho, indicadores calculados da lista e inspetor da campanha', async () => {
    const { container } = renderPage();
    expect(screen.getByRole('heading', { level: 1, name: 'Avisos push' })).toBeVisible();
    expect(await screen.findByText('Taxa de entrega')).toBeVisible();
    expect(screen.getByText('412 de 429 destinatários')).toBeVisible();
    expect(screen.getByText('96%')).toBeVisible();
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Atualize o app' }));
    const inspector = screen.getByRole('complementary', { name: 'Detalhe: Atualize o app' });
    expect(within(inspector).getByText('Todas as tentativas elegíveis foram concluídas.')).toBeVisible();
    expect(within(inspector).getByText('Linha do tempo')).toBeVisible();
    expect((await axe(container)).violations.map((violation) => violation.id)).toEqual([]);
  });

  it('troca a campanha no inspetor, busca e fecha o detalhe', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Lembrete de sincronização' }));
    expect(screen.getByRole('complementary', { name: 'Detalhe: Lembrete de sincronização' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Fechar detalhe' }));
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    await user.type(screen.getByRole('searchbox', { name: 'Buscar aviso' }), 'inexistente');
    expect(screen.getByText('Nenhuma campanha encontrada.')).toBeVisible();
  });

  it('novo aviso mostra prévia e segmentados, sem enviar nada', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole('button', { name: 'Novo aviso' }));
    const dialog = await screen.findByRole('dialog', { name: 'Novo aviso push' });
    await user.type(within(dialog).getByLabelText('Título'), 'Chuva forte');
    expect(within(within(dialog).getByRole('complementary', { name: 'Prévia da notificação' })).getByText('Chuva forte')).toBeVisible();
    await user.click(within(dialog).getByRole('radio', { name: 'Agendar' }));
    expect(within(dialog).getByLabelText('Data e hora')).toBeVisible();
    expect(within(dialog).getByRole('button', { name: 'Revisar envio' })).toBeDisabled();
    expect(mocks.rpc).not.toHaveBeenCalledWith('create_notification_campaign', expect.anything());
  });
});
