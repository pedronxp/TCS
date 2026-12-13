/**
 * A tabela `formularios_cache` não tem coluna para o código de sistema, e sem ele
 * o modelo nativo publicado no servidor perde a metodologia de cálculo offline.
 * O código viaja dentro de `classificacao_json`.
 */
export function serializarClassificacaoCache(
  classificacao: unknown,
  codigoSistema: string | null | undefined,
): string | null {
  const base = classificacao && typeof classificacao === 'object' && !Array.isArray(classificacao)
    ? classificacao as Record<string, unknown>
    : null;
  if (!codigoSistema) return base ? JSON.stringify(base) : null;
  return JSON.stringify({ ...(base ?? {}), codigoSistema });
}

export function lerCodigoSistemaCache(classificacaoJson: string | null | undefined): string | null {
  if (!classificacaoJson) return null;
  try {
    const codigo = JSON.parse(classificacaoJson)?.codigoSistema;
    return typeof codigo === 'string' && codigo ? codigo : null;
  } catch {
    return null;
  }
}
