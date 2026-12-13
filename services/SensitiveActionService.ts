import { supabase } from '../utils/supabase';

const messages: Record<string, string> = {
  invalid_password: 'Senha incorreta.',
  not_allowed: 'Somente o owner ou o programador podem executar esta ação.',
  password_not_set: 'Sua conta ainda não tem senha (entrou com Google). Defina uma senha e tente de novo.',
  too_many_attempts: 'Muitas tentativas. Aguarde 15 minutos.',
};

/**
 * Confirma a senha da própria conta no servidor antes de uma ação sensível.
 * A liberação vale 5 minutos, só para esta sessão, e é conferida pelas RPCs.
 * A senha não é guardada no aparelho.
 */
export async function confirmSensitiveAction(password: string): Promise<void> {
  const { data, error } = await supabase.rpc('confirm_sensitive_action', { p_password: password });
  const result = data as { ok?: boolean; error?: string } | null;
  if (error || !result) throw new Error('Não foi possível confirmar a senha. Verifique a conexão e tente novamente.');
  if (!result.ok) throw new Error(messages[result.error ?? ''] ?? 'Não foi possível confirmar a senha.');
}
