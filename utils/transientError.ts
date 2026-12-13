/**
 * Diz se uma falha é passageira (sem rede, servidor fora, tempo esgotado),
 * em oposição a uma resposta de negação do servidor. O supabase-js não lança
 * em falha de rede: devolve `error` com `status` 0.
 */
export function isTransientError(error: unknown, status?: number): boolean {
  if (status !== undefined && (status === 0 || status === 408 || status === 429 || status >= 500)) return true;
  const value = error as { message?: string; name?: string } | null | undefined;
  const text = `${value?.name ?? ''} ${value?.message ?? (typeof error === 'string' ? error : '')}`;
  return /network|fetch|timeout|timed out|abort|AuthRetryableFetchError|ECONN|ENOTFOUND/i.test(text);
}
