import { supabase } from '../utils/supabase';

const messages: Record<string, string> = {
  invalid_password: 'Senha incorreta.',
  password_not_set: 'Sua conta ainda não tem senha (entrou com Google). Defina uma senha e tente de novo.',
  too_many_attempts: 'Muitas tentativas. Aguarde 15 minutos.',
};

/** Um pouco menos que os 5 minutos do servidor, que continua sendo quem decide. */
const VALIDADE_MS = 4.5 * 60_000;
let confirmadaEm = 0;

/** A senha foi confirmada há pouco nesta abertura do app: não precisa pedir de novo. */
export function senhaConfirmadaHaPouco(): boolean {
  const passado = Date.now() - confirmadaEm;
  return passado >= 0 && passado < VALIDADE_MS;
}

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
  confirmadaEm = Date.now();
}
