// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProtocolInspectionPage } from './ProtocolInspectionPage';

globalThis.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const inspection = {
  id: 'insp-1',
  protocol: 'PROT-2026/0412',
  status: 'concluida',
  risk_level: 'R4',
  score: 82,
  occurred_at: '2026-12-13T08:31:00Z',
  organization: 'Prefeitura de Cataguases',
  agent_name: 'Ana Souza',
  can_view_sensitive: false,
  photo_count: 2,
  documents: { laudo: true, report: true, term: false },
  timeline: [{ kind: 'laudo_emitido', label: 'Laudo versão 2 emitido', occurred_at: '2026-12-13T10:02:00Z' }],
};

vi.mock('@/lib/supabase', () => {
  const empty = { select: () => empty, eq: () => empty, in: () => empty, order: () => Promise.resolve({ data: [], error: null }) };
  return {
    supabase: {
      rpc: () => Promise.resolve({ data: inspection, error: null }),
      from: () => empty,
      functions: { invoke: vi.fn().mockResolvedValue({ data: null, error: null }) },
    },
  };
});

// A lixeira só aparece para o dono; aqui quem consulta é o suporte.
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ profile: { role: 'support' } }) }));

afterEach(cleanup);

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/app/protocolos/insp-1']}>
        <Routes>
          <Route path="/app/protocolos/:inspectionId" element={<ProtocolInspectionPage />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Vistoria do protocolo', () => {
  it('mantém todas as ações de evidência: Ver, Baixar, Área do laudo, Gerar ou editar e Gerar Termo', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByRole('heading', { level: 1, name: 'PROT-2026/0412' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Ver' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Gerar Termo' })).toHaveAttribute('href', '/app/protocolos/insp-1/termo');
    expect(screen.getByRole('link', { name: 'Abrir relatório' })).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Mais ações do laudo' }));
    expect(await screen.findByRole('menuitem', { name: 'Baixar' })).toBeVisible();
    expect(screen.getByRole('menuitem', { name: 'Área do laudo' })).toBeVisible();
    await user.click(screen.getByRole('menuitem', { name: 'Área do laudo' }));
    expect(await screen.findByTestId('where')).toHaveTextContent('/app/protocolos/insp-1/laudo');
  });

  it('expõe Gerar ou editar no menu do relatório e protege dados pessoais sem acesso sensível', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'PROT-2026/0412' });

    expect(screen.getByText('Dados pessoais protegidos')).toBeVisible();
    expect(screen.queryByRole('button', { name: /justificativa/i })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Mais ações do relatório' }));
    expect(await screen.findByRole('menuitem', { name: 'Gerar ou editar' })).toBeVisible();
  });
});
