/**
 * Chamada do agendamento (pg_cron com a chave do Vault). Só vale em função com
 * `verify_jwt = true`: o gateway já conferiu a assinatura, aqui só se lê o papel.
 * Comparar o texto da chave recusava outra chave de serviço também válida.
 */
export function isServiceRoleRequest(authorization: string | null, serviceRoleKey: string): boolean {
  if (!authorization?.startsWith('Bearer ')) return false;
  const token = authorization.slice('Bearer '.length);
  if (serviceRoleKey && token === serviceRoleKey) return true;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))).role === 'service_role';
  } catch {
    return false;
  }
}
