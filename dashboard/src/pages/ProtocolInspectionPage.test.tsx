// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProtocolInspectionPage } from './ProtocolInspectionPage';
import { settle } from '@/test/settle';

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

const state = vi.hoisted(() => ({ inspection: null as unknown, docs: [] as unknown[] }));
vi.mock('@/lib/supabase', () => {
  const table = (rows: () => unknown[]) => { const query = { select: () => query, eq: () => query, in: () => query, order: () => Promise.resolve({ data: rows(), error: null }) }; return query; };
  return {
    supabase: {
      rpc: () => Promise.resolve({ data: state.inspection ?? inspection, error: null }),
      from: (name: string) => table(() => name === 'generated_documents' ? state.docs : []),
      functions: { invoke: vi.fn().mockResolvedValue({ data: null, error: null }) },
    },
  };
});

// A lixeira só aparece para o dono; aqui quem consulta é o suporte.
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ profile: { role: 'support' } }) }));

afterEach(() => { cleanup(); state.inspection = null; state.docs = []; });

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/app/protocolos/insp-1']}>
        <Routes>
          <Route path="/app/protocolos/:inspectionId" element={<ProtocolInspectionPage />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

describe('Vistoria do protocolo', () => {
  it('mantém todas as ações de evidência: Ver, Baixar, Área do laudo, Abrir relatório e Gerar Termo', async () => {
    const user = userEvent.setup();
    await settle(renderPage());

    expect(screen.getByRole('heading', { level: 1, name: 'PROT-2026/0412' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Ver' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Gerar Termo' })).toHaveAttribute('href', '/app/protocolos/insp-1/termo');
    expect(screen.getByRole('link', { name: 'Abrir relatório' })).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Mais ações do laudo' }));
    expect(screen.getByRole('menuitem', { name: 'Baixar' })).toBeVisible();
    expect(screen.getByRole('menuitem', { name: 'Área do laudo' })).toBeVisible();
    await user.click(screen.getByRole('menuitem', { name: 'Área do laudo' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/app/protocolos/insp-1/laudo');
  });

  it('leva ao relatório pela barra e protege dados pessoais sem acesso sensível', async () => {
    await settle(renderPage());

    expect(screen.getByText('Dados pessoais protegidos')).toBeVisible();
    expect(screen.queryByRole('button', { name: /justificativa/i })).toBeNull();
  });
  it('separa técnico, quem registrou e solicitante, e mostra o nome do formulário e o técnico de cada versão', async () => {
    state.inspection = { ...inspection, can_view_sensitive: true, responsible_name: 'Moradora Exemplo', form_id: 'risco_inundacao_v1', form_version: 2,
      technician: { name: 'Técnica Exemplo', role: 'Coordenadora', changed_at: '2026-12-14T10:00:00Z', changed_by_name: 'Ana Souza' },
      risk_snapshot: { itens: [{ grupo: 'Estrutura', pergunta: 'Laje', resposta: 'Bom' }] } };
    state.docs = [{ id: 'd1', document_type: 'report', document_version: 3, status: 'available', training_mode: false, created_at: '2026-12-13T10:02:00Z', storage_path: 'x.pdf', technician: 'Ana Souza' }];
    await settle(renderPage());

    expect(screen.getByText('Técnica Exemplo · Coordenadora')).toBeVisible();
    expect(screen.getByText('Registrada por').nextElementSibling).toHaveTextContent('Ana Souza');
    expect(screen.getByText('Solicitante').nextElementSibling).toHaveTextContent('Moradora Exemplo');
    expect(await screen.findByText('Alagamento e inundação · versão 2')).toBeVisible();
    expect(screen.getByText('Relatório v3')).toBeVisible();
    expect(screen.getByText(/O técnico da vistoria agora é Técnica Exemplo/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Abrir PDF' })).toBeVisible();
    expect(screen.getByText('Respostas do formulário (1)')).toBeVisible();
    expect(screen.getByText('Técnico dos documentos alterado')).toBeVisible();
  });
  it('não oferece o Termo para risco baixo', async () => {
    state.inspection = { ...inspection, risk_level: 'R1' };
    await settle(renderPage());
    expect(screen.getByText(/só para risco R3 ou R4/)).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Gerar Termo' })).toBeNull();
  });
});
