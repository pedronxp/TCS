// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { axe } from 'vitest-axe';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OWNER_NAVIGATION, DEVELOPER_NAVIGATION } from '@/config/navigation';
import { ModelosTermosPage } from './ModelosTermosPage';

const state = vi.hoisted(() => ({ role: 'owner', rpc: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: state.rpc } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ profile: { role: state.role } }) }));

const term = (term_key: string, title: string) => ({ term_key, title, enabled: true, require_cpf: false, settings: {}, updated_at: '2026-12-13T12:00:00Z', version: 1, updated_by_name: null });
const terms = [term('interdiction_term', 'Termo de Interdição'), term('technical_report', 'Laudo Técnico')];

beforeEach(() => {
  state.role = 'owner';
  state.rpc.mockImplementation(async (fn: string) => {
    if (fn === 'get_document_term_settings') return { data: terms, error: null };
    if (fn === 'confirm_sensitive_action') return { data: { ok: true }, error: null };
    return { data: {}, error: null };
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ModelosTermosPage /></QueryClientProvider>,
);

describe('ModelosTermosPage', () => {
  it('lista os modelos com o CPF desligado e sem barra de alterações', async () => {
    const { container } = renderPage();
    const detail = await screen.findByRole('region', { name: 'Termo de interdição' });
    expect(screen.getByText('2 modelos · 2 ativos')).toBeInTheDocument();
    expect(within(detail).getByRole('switch', { name: 'Exigir CPF do notificado' })).not.toBeChecked();
    expect(screen.queryByRole('button', { name: 'Revisar e salvar' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Laudo técnico/ }));
    expect(screen.queryByRole('switch', { name: /CPF/ })).not.toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('mostra o efeito e salva com justificativa e senha', async () => {
    renderPage();
    const detail = await screen.findByRole('region', { name: 'Termo de interdição' });
    fireEvent.click(within(detail).getByRole('switch', { name: 'Exigir CPF do notificado' }));
    fireEvent.change(within(detail).getByLabelText(/^Título/), { target: { value: 'Termo de Interdição Preventiva' } });
    expect(screen.getByText('2 alterações não salvas')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Revisar e salvar' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/O CPF aparece no PDF/)).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText(/Justificativa/), { target: { value: 'Pedido da prefeitura' } });
    fireEvent.change(within(dialog).getByLabelText('Sua senha'), { target: { value: 'senha-de-teste' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar versão 2' }));
    await waitFor(() => expect(state.rpc).toHaveBeenCalledWith('update_document_term_setting', {
      p_term_key: 'interdiction_term', p_enabled: true, p_require_cpf: true,
      p_settings: { title: 'Termo de Interdição Preventiva' }, p_reason: 'Pedido da prefeitura',
    }));
    const calls = state.rpc.mock.calls.map(([fn]) => fn);
    expect(calls.indexOf('confirm_sensitive_action')).toBeLessThan(calls.indexOf('update_document_term_setting'));
  });

  it('descarta o rascunho', async () => {
    renderPage();
    const detail = await screen.findByRole('region', { name: 'Termo de interdição' });
    fireEvent.click(within(detail).getByRole('switch', { name: 'Ativo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(within(detail).getByRole('switch', { name: 'Ativo' })).toBeChecked();
    expect(screen.queryByRole('button', { name: 'Revisar e salvar' })).not.toBeInTheDocument();
  });

  it('não consulta nada para quem não é owner nem developer', () => {
    state.role = 'support';
    renderPage();
    expect(screen.getByText('Acesso negado')).toBeInTheDocument();
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it('aparece no menu do proprietário e do desenvolvedor', () => {
    for (const navigation of [OWNER_NAVIGATION, DEVELOPER_NAVIGATION]) {
      expect(navigation.flatMap((group) => group.items.map((item) => item.to))).toContain('/app/modelos-de-termos');
    }
  });
});
