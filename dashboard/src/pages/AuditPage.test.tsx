// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuditPage } from './AuditPage';

globalThis.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const auditEvent = {
  source: 'internal',
  id: 'event-123456789',
  type: 'configuration.published',
  entity: 'configuration',
  entityId: 'configuration-18',
  actor: 'Pedro Paulo',
  result: 'allowed',
  reason: 'Publicação aprovada após revisão.',
  createdAt: new Date().toISOString(),
};

const technicalEvent = {
  source: 'technical',
  id: 'technical-123456789',
  type: 'telemetry.sync.error',
  entity: 'technical_event',
  entityId: 'sync-123',
  actor: 'Sistema',
  result: 'failed',
  reason: 'Falha de sincronização.',
  createdAt: new Date().toISOString(),
};

vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({
    data: [auditEvent, technicalEvent],
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: { rpc: vi.fn() },
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'staff-1' }, profile: { role: 'auditor' } }),
}));

afterEach(cleanup);

describe('Auditoria', () => {
  it('segue a prancha: período, indicadores, tabela e inspetor ao clicar', async () => {
    const user = userEvent.setup();
    render(<AuditPage />);

    expect(screen.getByRole('heading', { level: 1, name: 'Auditoria' })).toBeVisible();
    expect(screen.getByRole('radiogroup', { name: 'Período' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'Resumo da auditoria' })).toBeVisible();
    expect(screen.queryByRole('complementary', { name: /Evento selecionado/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Configuração publicada' }));

    expect(screen.getByRole('complementary', { name: /Evento selecionado/ })).toBeVisible();
    expect(screen.getByText('Contexto sanitizado')).toBeVisible();
    expect(screen.getByText('Publicação aprovada após revisão.')).toBeVisible();
  });

  it('mantém falhas técnicas fora da auditoria de negócio até serem solicitadas', async () => {
    const user = userEvent.setup();
    render(<AuditPage />);

    expect(screen.queryByText('Telemetria de sincronização: erro')).not.toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Eventos técnicos' }));

    expect(screen.getByText('Telemetria de sincronização: erro')).toBeVisible();
  });

  it('mostra o estado vazio do recorte com atalho para 7 dias', async () => {
    const user = userEvent.setup();
    render(<AuditPage />);
    await user.click(screen.getByRole('radio', { name: 'Hoje' }));
    await user.click(screen.getByRole('radio', { name: 'Exigem revisão' }));
    expect(screen.getByText('Nenhum registro neste recorte')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Ver 7 dias' })).toBeVisible();
  });

  it('não apresenta violações automatizadas de acessibilidade', async () => {
    const { container } = render(<AuditPage />);
    const result = await axe(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(result.violations).toEqual([]);
  });
});
