// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isStrongPassword } from '@/lib/clientPassword';
import { useCanChangeClientPassword } from '@/hooks/useCanChangeClientPassword';
import { ChangeClientPasswordDialog } from './ChangeClientPasswordDialog';

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
  auth: { can: (permission: string) => permission.length > 0, user: { id: 'staff-1' } } as { can: (permission: string) => boolean; user: { id: string } | null },
}));

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock('sonner', () => ({ toast: mocks.toast }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => mocks.auth }));

const person = { userId: 'user-9', name: 'Pessoa Exemplo', email: 'pessoa@exemplo.invalid' };
let clipboard: ReturnType<typeof vi.fn>;

function rpcOk(result: unknown = { ok: true }) {
  mocks.rpc.mockImplementation(async (name: string) => {
    if (name === 'confirm_sensitive_action') return { data: { ok: true }, error: null };
    return { data: result, error: null };
  });
}

function Harness({ customerId = 'organization:org-1' }: { customerId?: string }) {
  const [open, setOpen] = useState(true);
  return (
    <QueryClientProvider client={new QueryClient()}>
      <button type="button" onClick={() => setOpen(true)}>Reabrir</button>
      <ChangeClientPasswordDialog open={open} customerId={customerId} person={person} onClose={() => setOpen(false)} />
    </QueryClientProvider>
  );
}

async function generateAndSubmit(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Gerar senha segura' }));
  const generated = (screen.getByLabelText('Nova senha') as HTMLInputElement).value;
  await user.click(screen.getByRole('button', { name: 'Trocar senha' }));
  await waitFor(() => expect(screen.getByLabelText('Justificativa')).toHaveFocus());
  await user.type(screen.getByLabelText('Justificativa'), 'Pedido do cliente por telefone');
  await user.type(screen.getByLabelText('Sua senha'), 'senha-de-quem-faz');
  await user.click(screen.getAllByRole('button', { name: 'Trocar senha' }).at(-1)!);
  return generated;
}

beforeEach(() => {
  mocks.auth.can = () => true;
  mocks.auth.user = { id: 'staff-1' };
  clipboard = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: clipboard }, configurable: true });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('Trocar senha do cliente', { timeout: 30_000 }, () => {
  it('gera uma senha segura, mostra/oculta e marca os requisitos', async () => {
    rpcOk();
    const user = userEvent.setup();
    render(<Harness />);
    expect(screen.getByText('Pessoa Exemplo', { exact: false })).toBeVisible();
    expect(screen.getByText(/pessoa@exemplo.invalid/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Trocar senha' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Gerar senha segura' }));
    const input = screen.getByLabelText('Nova senha') as HTMLInputElement;
    expect(isStrongPassword(input.value)).toBe(true);
    expect(input).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: 'Ocultar senha' }));
    expect(input).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: 'Trocar senha' })).toBeEnabled();
    expect(screen.getAllByText(/atendido/)).toHaveLength(4);
  });

  it('envia o customer_id de organização como veio da lista', async () => {
    rpcOk();
    const user = userEvent.setup();
    render(<Harness customerId="organization:org-1" />);
    const generated = await generateAndSubmit(user);

    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('mutate_internal_agent_access', expect.objectContaining({
      p_customer_id: 'organization:org-1',
      p_user_id: 'user-9',
      p_action: 'reset_password',
      p_new_password: generated,
      p_reason: 'Pedido do cliente por telefone',
    })));
  });

  it('envia user:<id> para conta individual (sem organização)', async () => {
    rpcOk();
    const user = userEvent.setup();
    render(<Harness customerId="user:user-9" />);
    await generateAndSubmit(user);
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('mutate_internal_agent_access', expect.objectContaining({ p_customer_id: 'user:user-9' })));
  });

  it('mostra a senha uma vez, com o aviso, e a apaga ao fechar; nada vaza para toast ou justificativa', async () => {
    rpcOk();
    const user = userEvent.setup();
    render(<Harness />);
    const generated = await generateAndSubmit(user);

    const result = await screen.findByLabelText('Nova senha');
    expect(result).toHaveValue(generated);
    expect(result).toHaveAttribute('readonly');
    expect(screen.getByText('Envie por um canal seguro e peça para a pessoa trocar no primeiro acesso.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Copiar' }));
    await expect(navigator.clipboard.readText()).resolves.toBe(generated);

    const rpcCall = mocks.rpc.mock.calls.find(([name]) => name === 'mutate_internal_agent_access')![1] as Record<string, unknown>;
    expect(String(rpcCall.p_reason)).not.toContain(generated);
    expect(JSON.stringify(mocks.toast.success.mock.calls)).not.toContain(generated);

    await user.keyboard('{Escape}');
    expect(screen.getByLabelText('Nova senha')).toHaveValue(generated);

    await user.click(screen.getByRole('button', { name: 'Concluir' }));
    expect(screen.queryByLabelText('Nova senha')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain(generated);

    await user.click(screen.getByRole('button', { name: 'Reabrir' }));
    expect(screen.getByLabelText('Nova senha')).toHaveValue('');
    expect(document.body.textContent).not.toContain(generated);
  });

  it.each([
    ['strong_password_required', /12 ou mais caracteres/],
    ['reason_required', /justificativa/],
    ['aal2_required', /confirmação da sua senha/],
    ['agent_access_management_not_allowed', /permissão/],
    ['agent_not_found_or_not_allowed', /não foi encontrada/],
  ])('traduz o erro %s sem expor a senha', async (code, expected) => {
    mocks.rpc.mockImplementation(async (name: string) => {
      if (name === 'confirm_sensitive_action') return { data: { ok: true }, error: null };
      return { data: null, error: { message: code } };
    });
    const user = userEvent.setup();
    render(<Harness />);
    const generated = await generateAndSubmit(user);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(expected);
    expect(alert.textContent).not.toContain(code);
    expect(alert.textContent).not.toContain(generated);
    expect(mocks.toast.success).not.toHaveBeenCalled();
  });

  it('não oferece a troca sem customer.write nem para a própria conta', () => {
    mocks.auth.can = () => false;
    const { rerender } = render(<Harness />);
    expect(screen.queryByText('Trocar senha do cliente')).not.toBeInTheDocument();

    mocks.auth.can = () => true;
    mocks.auth.user = { id: 'user-9' };
    rerender(<Harness />);
    expect(screen.queryByText('Trocar senha do cliente')).not.toBeInTheDocument();
  });

  it('useCanChangeClientPassword respeita permissão e conta própria', () => {
    function Probe({ id }: { id: string }) {
      return <span>{useCanChangeClientPassword(id) ? 'sim' : 'nao'}</span>;
    }
    const { rerender } = render(<Probe id="user-9" />);
    expect(screen.getByText('sim')).toBeVisible();
    rerender(<Probe id="staff-1" />);
    expect(screen.getByText('nao')).toBeVisible();
    mocks.auth.can = () => false;
    rerender(<Probe id="user-9" />);
    expect(screen.getByText('nao')).toBeVisible();
  });
});
