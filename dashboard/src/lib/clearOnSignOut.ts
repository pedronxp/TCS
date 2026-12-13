import type { QueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

/** O cache de um usuário não pode aparecer para o próximo no mesmo navegador. */
export function clearOnSignOut(client: QueryClient) {
  supabase.auth.onAuthStateChange?.((event) => {
    if (event === 'SIGNED_OUT') client.clear();
  });
}
