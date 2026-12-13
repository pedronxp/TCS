// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HighRiskDialog } from './HighRiskDialog';

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: mocks.rpc } }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

function setup(onConfirm = vi.fn().mockResolvedValue(undefined)) {
  const onClose = vi.fn();
  render(<HighRiskDialog open title="Confirmar bloqueio" description="Ação administrativa" confirmLabel="Bloquear" onClose={onClose} onConfirm={onConfirm} />);
  return { onClose, onConfirm, user: userEvent.setup() };
}

// O diálogo move o foco ao abrir; digitar antes disso perde caracteres.
const ready = () => waitFor(() => expect(screen.getByLabelText('Justificativa')).toHaveFocus());

describe('HighRiskDialog', { timeout: 30_000 }, () => {
  it('confirma a senha no servidor antes de executar a ação', async () => {
    mocks.rpc.mockResolvedValue({ data: { ok: true }, error: null });
    const { user, onConfirm, onClose } = setup();

    expect(screen.getByRole('dialog', { name: 'Confirmar bloqueio' })).toBeVisible();
    await ready();
    await user.type(screen.getByLabelText('Justificativa'), 'Incidente confirmado pela coordenação');
    await user.type(screen.getByLabelText('Sua senha'), 'senha-de-teste');
    await user.click(screen.getByRole('button', { name: 'Bloquear' }));

    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith('Incidente confirmado pela coordenação'));
    expect(mocks.rpc).toHaveBeenCalledWith('confirm_sensitive_action', { p_password: 'senha-de-teste' });
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it('não executa a ação com senha recusada', async () => {
    mocks.rpc.mockResolvedValue({ data: { ok: false, error: 'invalid_password' }, error: null });
    const { user, onConfirm } = setup();

    await ready();
    await user.type(screen.getByLabelText('Justificativa'), 'Incidente confirmado');
    await user.type(screen.getByLabelText('Sua senha'), 'errada');
    await user.click(screen.getByRole('button', { name: 'Bloquear' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Senha incorreta');
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('não reduz a exigência mínima de justificativa', async () => {
    const { user, onConfirm } = setup(vi.fn());

    await ready();
    await user.type(screen.getByLabelText('Justificativa'), 'curta');
    await user.type(screen.getByLabelText('Sua senha'), 'senha-de-teste');
    await user.click(screen.getByRole('button', { name: 'Bloquear' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('pelo menos 8 caracteres');
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
