import { useAuth } from '@/contexts/AuthContext';

/**
 * Quem pode ver "Trocar senha do cliente": precisa de `customer.write` e não pode ser a própria
 * conta (para a própria senha existe "Alterar minha senha").
 */
export function useCanChangeClientPassword(targetUserId: string | null | undefined): boolean {
  const { can, user } = useAuth();
  return Boolean(targetUserId) && can('customer.write') && user?.id !== targetUserId;
}
