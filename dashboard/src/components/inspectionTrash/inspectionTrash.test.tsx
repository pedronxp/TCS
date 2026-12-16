// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TrashInspectionButton } from './TrashInspectionButton';
import { TrashPanel } from './TrashPanel';
import { settle } from '@/test/settle';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), role: { value: 'owner' }, confirm: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => mocks.rpc(...args) } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ profile: { role: mocks.role.value } }) }));
vi.mock('@/lib/sensitiveAction', () => ({ confirmSensitiveAction: (password: string) => mocks.confirm(password) }));

const item = (extra: object = {}) => ({
  id: 'i1', protocol: 'TCS-CAT-2026-000009', address: 'Rua 2', municipality: 'Cidade', agent_name: 'Agente',
  deleted_at: '2026-12-01T12:00:00Z', deleted_by_name: 'Dona', reason: 'duplicada', has_documents: false, ...extra,
});
let trashed: unknown[] = [];

const wrap = (node: ReactNode) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
  return client;
};
const fill = (reason: string, password: string) => {
  fireEvent.change(screen.getByLabelText('Justificativa'), { target: { value: reason } });
  fireEvent.change(screen.getByLabelText('Sua senha'), { target: { value: password } });
};
const calls = () => mocks.rpc.mock.calls.map(([name]) => name);

beforeEach(() => {
  trashed = [];
  mocks.role.value = 'owner';
  mocks.confirm.mockReset().mockResolvedValue(undefined);
  mocks.rpc.mockReset().mockImplementation(async (name: string) => (
    name === 'list_trashed_inspections' ? { data: trashed, error: null } : { data: { ok: true }, error: null }
  ));
});
afterEach(cleanup);

describe('Excluir vistoria', () => {
  const button = () => <TrashInspectionButton inspectionId="i1" protocol="TCS-CAT-2026-000009" onTrashed={vi.fn()} />;

  it('não aparece para quem não é o dono', () => {
    mocks.role.value = 'support';
    wrap(button());
    expect(screen.queryByRole('button', { name: /Excluir/ })).toBeNull();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('exige motivo e senha, e manda para a lixeira', async () => {
    const client = wrap(button());
    await settle(client);
    expect((screen.getByRole('button', { name: /Excluir/ }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: /Excluir/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Mover para a lixeira' }));
    expect(screen.getByText(/justificativa com pelo menos/)).toBeTruthy();
    expect(calls()).not.toContain('trash_inspection');

    fill('duplicada em campo', 'errada');
    mocks.confirm.mockRejectedValueOnce(new Error('Senha incorreta.'));
    fireEvent.click(screen.getByRole('button', { name: 'Mover para a lixeira' }));
    await settle(client);
    expect(screen.getByText('Senha incorreta.')).toBeTruthy();
    expect(calls()).not.toContain('trash_inspection');

    fill('duplicada em campo', 'certa');
    fireEvent.click(screen.getByRole('button', { name: 'Mover para a lixeira' }));
    await settle(client);
    expect(mocks.rpc).toHaveBeenCalledWith('trash_inspection', { p_inspection_id: 'i1', p_reason: 'duplicada em campo' });
  });

  it('mostra a recusa de permissão do servidor sem erro cru', async () => {
    mocks.rpc.mockImplementation(async (name: string) => name === 'list_trashed_inspections'
      ? { data: [], error: null }
      : { data: null, error: { code: '42501', message: 'inspection_trash_forbidden' } });
    const client = wrap(button());
    await settle(client);
    expect((screen.getByRole('button', { name: /Excluir/ }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: /Excluir/ }));
    fill('duplicada em campo', 'certa');
    fireEvent.click(screen.getByRole('button', { name: 'Mover para a lixeira' }));
    await settle(client);
    expect(screen.getByText('Só o Master ou o dono podem usar a lixeira.')).toBeTruthy();
  });

  it('sem a função no servidor avisa e não usa a exclusão antiga', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
    wrap(button());
    expect(await screen.findByText(/ainda não está disponível neste servidor/)).toBeTruthy();
    expect((screen.getByRole('button', { name: /Excluir/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(calls()).not.toContain('delete_operational_inspection');
  });
});

describe('Lixeira', () => {
  it('restaura com motivo e senha', async () => {
    trashed = [item()];
    wrap(<TrashPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Restaurar' }));
    fill('excluída por engano', 'certa');
    fireEvent.click(screen.getAllByRole('button', { name: 'Restaurar' }).at(-1)!);
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('restore_inspection', { p_inspection_id: 'i1', p_reason: 'excluída por engano' }));
  });

  it('com documento emitido não oferece exclusão definitiva e explica por quê', async () => {
    trashed = [item({ has_documents: true })];
    wrap(<TrashPanel />);
    expect(await screen.findByText(/Tem documento emitido/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Excluir definitivamente' })).toBeNull();
  });

  it('exclusão definitiva pede segunda confirmação mostrando o protocolo', async () => {
    trashed = [item()];
    wrap(<TrashPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir definitivamente' }));
    expect(screen.getByRole('dialog').textContent).toContain('TCS-CAT-2026-000009');
    expect(calls()).not.toContain('purge_inspection');
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    fill('registro criado por engano', 'certa');
    fireEvent.click(screen.getByRole('button', { name: 'Excluir definitivamente' }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('purge_inspection', {
      p_inspection_id: 'i1', p_reason: 'registro criado por engano', p_protocol: 'TCS-CAT-2026-000009',
    }));
  });

  it('avisa quando a função não existe no servidor', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
    wrap(<TrashPanel />);
    expect((await screen.findByRole('alert')).textContent).toMatch(/ainda não está disponível/);
  });
});
