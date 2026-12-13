import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

/**
 * Interruptor único de cobrança (`billing_settings.cobranca_ativa`).
 * Enquanto carrega, em erro ou sem a migration aplicada: DESLIGADO.
 * Religar: docs/roteiro/COBRANCA-DESATIVADA.md
 */
export function useBillingActive() {
  const { data } = useQuery({
    queryKey: ['billing-active'],
    queryFn: async () => {
      const { data: active, error } = await supabase.rpc('billing_is_active');
      return !error && active === true;
    },
    staleTime: 60_000,
  });
  return data === true;
}
