/**
 * Chamada do agendamento (pg_cron com a chave do Vault).
 *
 * A assinatura é conferida aqui, sem depender de `verify_jwt` no deploy: o token é
 * apresentado ao servidor de autenticação numa rota que só aceita `service_role`
 * assinado de verdade. O segredo de assinatura não é entregue às funções, e outra
 * chave de serviço válida (diferente da do ambiente) também passa. Qualquer falha
 * na conferência recusa.
 */
export async function isServiceRoleRequest(
  authorization: string | null,
  serviceRoleKey: string,
  supabaseUrl: string,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  if (!authorization?.startsWith('Bearer ')) return false;
  const token = authorization.slice('Bearer '.length);
  if (serviceRoleKey && token === serviceRoleKey) return true;
  // O papel declarado só serve para não consultar o servidor à toa; quem decide é a resposta.
  if (declaredRole(token) !== 'service_role' || !supabaseUrl || !serviceRoleKey) return false;
  try {
    const response = await fetcher(`${supabaseUrl}/auth/v1/admin/users?page=1&per_page=1`, {
      headers: { apikey: serviceRoleKey, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    await response.body?.cancel();
    return response.status === 200;
  } catch {
    return false;
  }
}

function declaredRole(token: string): unknown {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))).role;
  } catch {
    return null;
  }
}
