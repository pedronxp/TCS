// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ASSETS } from '../../../utils/formulariosAssets';
import { FormsPage } from './FormsPage';

// Como o banco guarda os modelos do aplicativo (migrações de seed): o que é proposta entra como rascunho e desativado.
const rows = vi.hoisted(() => ({ value: [] as unknown[] }));
vi.mock('@tanstack/react-query', () => ({ useQuery: () => ({ data: rows.value, isLoading: false, error: null, refetch: vi.fn() }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ can: () => true, user: { id: 'staff-1' }, profile: { role: 'developer' } }) }));
vi.mock('@/hooks/useAdministrativeMutation', () => ({ useAdministrativeMutation: () => ({ mutateAsync: vi.fn(), isPending: false }) }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), storage: { from: vi.fn() } } }));

type AssetForm = { titulo: string; descricao?: string; versao: number; classificacao?: unknown; aguardandoValidacaoTecnica?: boolean } & Record<string, unknown>;

afterEach(cleanup);

describe('Formulários com os modelos reais do aplicativo', () => {
  function renderWithAssets() {
    rows.value = Object.entries(ASSETS).map(([code, f]: [string, AssetForm]) => ({
      id: code, systemCode: code, title: f.titulo, description: f.descricao, status: f.aguardandoValidacaoTecnica ? 'rascunho' : 'publicado',
      active: !f.aguardandoValidacaoTecnica, municipality: null, version: f.versao, questions: [], classification: f.classificacao,
      phases: f.fases, calculationType: f.tipoCalculo, updatedAt: '2026-12-20T00:00:00Z', versions: [],
    }));
    render(<MemoryRouter><FormsPage /></MemoryRouter>);
    return within(screen.getByLabelText('Catálogo de formulários'));
  }

  it('lista todos os modelos e informa a contagem', () => {
    const lista = renderWithAssets();
    const total = Object.keys(ASSETS).length;
    expect(lista.getAllByRole('listitem')).toHaveLength(total);
    expect(lista.getByText(`${total} formulários`)).toBeVisible();
  });

  it('mostra propostas ainda não validadas como Rascunho, não como Desativado', () => {
    const lista = renderWithAssets();
    const propostas = Object.values(ASSETS).filter((f: AssetForm) => f.aguardandoValidacaoTecnica).length;
    expect(propostas).toBeGreaterThan(0);
    expect(lista.getAllByText('Rascunho')).toHaveLength(propostas);
    expect(lista.queryByText('Desativado')).not.toBeInTheDocument();
  });

  it('a busca encontra o formulário pelo código do sistema', () => {
    const lista = renderWithAssets();
    fireEvent.change(screen.getByLabelText('Buscar formulários'), { target: { value: 'queda_blocos' } });
    expect(lista.getAllByRole('listitem')).toHaveLength(1);
    expect(lista.getByText(/Queda ou Rolamento de Blocos/)).toBeVisible();
    expect(lista.getByText('1 de 15 formulários')).toBeVisible();
  });
});
