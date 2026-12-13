// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TokensConsolePage } from './TokensConsolePage';

const rpc = vi.hoisted(() => vi.fn());

vi.mock('@/lib/supabase', () => ({ supabase: { rpc } }));
vi.mock('@/hooks/useBrazilianMunicipalities', () => ({ useBrazilianMunicipalities: () => ({ data: [], isLoading: false }) }));
vi.mock('@/hooks/useTokenAnalytics', () => ({
  useTokenAnalytics: () => ({
    data: {
      items: [{
        managementId: 'token-1', role: 'agent', municipio: 'Cataguases', createdAt: '2026-12-01T00:00:00Z',
        expiresAt: '2099-01-01T00:00:00Z', used: false, revokedAt: null, status: 'active', createdByName: 'Admin',
      }],
      summary: { active: 1, used: 0, expired: 0, revoked: 0, createdLast7Days: 1 },
    },
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));
vi.mock('@/hooks/useAdministrativeMutation', () => ({
  useAdministrativeMutation: ({ mutationFn }: { mutationFn: (variables: unknown, operationId: string) => Promise<unknown> }) => ({
    isPending: false,
    mutateAsync: async (variables: unknown) => ({ ok: true, data: await mutationFn(variables, 'op') }),
  }),
}));

beforeEach(() => {
  rpc.mockReset().mockImplementation(async () => ({ data: { ok: true }, error: null }));
});
afterEach(cleanup);

describe('Tokens de convite', () => {
  it('confirma a senha da própria conta antes de revogar', async () => {
    render(<MemoryRouter><TokensConsolePage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /Revogar/ }));
    fireEvent.change(screen.getByLabelText('Justificativa'), { target: { value: 'convite enviado errado' } });
    fireEvent.click(screen.getByRole('button', { name: 'Revogar token' }));
    expect(await screen.findByText('Informe sua senha.')).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Sua senha'), { target: { value: 'senha' } });
    fireEvent.click(screen.getByRole('button', { name: 'Revogar token' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(['confirm_sensitive_action', 'web_revoke_console_invite_token']);
  });
});
