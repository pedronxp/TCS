// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useMapaDados } from './useMapaDados';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ profile: { role: 'master_admin' } }) }));

const TOTAL = 2350;
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (tabela: string) => {
      const q: Record<string, unknown> = {};
      ['select', 'not', 'eq', 'is', 'order'].forEach((m) => { q[m] = () => q; });
      // Simula um servidor que devolve no máximo 500 linhas por resposta.
      q.range = (de: number) => Promise.resolve({
        data: tabela === 'vistorias'
          ? Array.from({ length: Math.min(500, TOTAL - de) }, (_, i) => ({ id: String(de + i), latitude: 1, longitude: 2, nivelRisco: i === 0 ? null : 'R3' }))
          : [],
        error: null,
        count: tabela === 'vistorias' ? TOTAL : 0,
      });
      return q;
    },
  },
}));

describe('useMapaDados', () => {
  it('lê todas as linhas, mesmo acima do limite por resposta, e marca as sem classificação', async () => {
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useMapaDados(), { wrapper });
    await waitFor(() => expect(result.current.vistorias.data).toHaveLength(TOTAL));
    expect(result.current.vistorias.data![0].riscoClassificado).toBe(false);
    expect(result.current.vistorias.data![1].riscoClassificado).toBe(true);
  });
});
