// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useToggleAprovacao } from './useUsuarios';

const calls: string[] = [];
vi.mock('@/lib/supabase', () => {
  // Como o cliente real, o rpc depende de `this`.
  const client = {
    rest: { send: (name: string) => { calls.push(name); return Promise.resolve({ data: null, error: null }); } },
    rpc(name: string) { return this.rest.send(name); },
  };
  return { supabase: client };
});
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ profile: null }) }));

describe('useToggleAprovacao', () => {
  it('chama o rpc sem perder o cliente Supabase', async () => {
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useToggleAprovacao(), { wrapper });
    await result.current.mutateAsync({ uid: 'u1', action: 'release', reason: 'Cadastro conferido' });
    await result.current.mutateAsync({ uid: 'u1', action: 'block', reason: 'Acesso encerrado' });
    expect(calls).toEqual(['set_user_approval', 'set_account_lock_state']);
  });
});
