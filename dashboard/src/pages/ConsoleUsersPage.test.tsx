// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), role: 'owner' }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock('@/lib/sensitiveAction', () => ({ confirmSensitiveAction: vi.fn(async () => undefined) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ can: () => true, profile: { role: mocks.role }, user: { id: 'eu' } }) }));

import { ConsoleUsersPage } from './ConsoleUsersPage';

const account = (user_id: string, name: string, extra: object = {}) => ({
  user_id, name, email: `${user_id}@exemplo.invalid`, has_profile: true, situation: 'unlinked', organization_name: null, plan_name: null,
  last_sign_in_at: null, inspection_count: 3, test_inspection_count: 0, duplicate_ids: [], cities: [], ...extra,
});

let deletion: { data: unknown; error: unknown };
beforeEach(() => {
  mocks.role = 'owner';
  deletion = { data: { ok: true }, error: null };
  mocks.rpc.mockReset().mockImplementation(async (name: string) => (name === 'internal_account_links_overview'
    ? { data: { accounts: [account('eu', 'Dona Exemplo', { situation: 'internal' }), account('a1', 'Ana Exemplo', { situation: 'member', organization_name: 'Prefeitura Exemplo' }), account('b1', 'Beto Exemplo')], member_orphans: [], organizations: [{ id: 'o1', name: 'Prefeitura Exemplo', municipality: null }] }, error: null }
    : deletion));
});
afterEach(cleanup);

async function openMenu(name: string) {
  render(<QueryClientProvider client={new QueryClient()}><ConsoleUsersPage /></QueryClientProvider>);
  await userEvent.click(await screen.findByRole('button', { name: `Ações de ${name}` }));
}

describe('ConsoleUsersPage', () => {
  it('mostra trocar senha, bloquear e excluir, e protege a equipe interna', async () => {
    await openMenu('Ana Exemplo');
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Trocar senha', 'Bloquear acesso', 'Excluir usuário']);
    expect(screen.queryByRole('button', { name: 'Ações de Dona Exemplo', hidden: true })).toBeNull();
  });

  it('só o dono vê Excluir usuário', async () => {
    mocks.role = 'developer';
    await openMenu('Beto Exemplo');
    expect(screen.queryByRole('menuitem', { name: 'Excluir usuário' })).toBeNull();
  });

  async function confirmDeletion() {
    await openMenu('Beto Exemplo');
    await userEvent.click(screen.getByRole('menuitem', { name: 'Excluir usuário' }));
    expect(await screen.findByText('3 — continuam salvas')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Justificativa'), { target: { value: 'Conta criada por engano' } });
    fireEvent.change(screen.getByLabelText('Sua senha'), { target: { value: 'qualquer' } });
    fireEvent.click(screen.getByRole('button', { name: 'Excluir conta para sempre' }));
  }

  it('exclui com justificativa', async () => {
    await confirmDeletion();
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('internal_delete_account', { p_user_id: 'b1', p_reason: 'Conta criada por engano' }));
  });

  it('explica quando a conta tem documentos no nome dela', async () => {
    deletion = { data: null, error: { message: 'account_has_linked_records', code: '23503' } };
    await confirmDeletion();
    expect(await screen.findByText(/não pode ser apagada. Use Bloquear acesso/)).toBeTruthy();
  });
});
