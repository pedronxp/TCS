// Regras dos modelos de termo aplicadas no servidor. Sem a função no banco vale
// o padrão seguro (modelo ligado). O relatório nunca leva CPF.

const CPF = /(^|[^a-z])cpf|cpf($|[^a-z])|cpfnotificado/i;

export function isModelDisabled(rows: unknown, termKey: string): boolean {
  return Array.isArray(rows) && rows.some((row) => row?.term_key === termKey && row?.enabled === false);
}

/** Erro que só significa "a função ainda não existe no banco". */
export function isMissingFunction(error: { code?: string } | null): boolean {
  return error?.code === 'PGRST202' || error?.code === '42883';
}

/** Remove campos e respostas de CPF, inclusive dentro de JSON guardado como texto. */
export function stripCpf<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.filter((item) => !(item && typeof item === 'object' && CPF.test(String((item as { pergunta?: unknown }).pergunta ?? ''))))
      .map(stripCpf) as T;
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([key]) => !CPF.test(key))
      .map(([key, item]) => [key, stripCpf(item)])) as T;
  }
  if (typeof value === 'string' && /^\s*[[{]/.test(value) && /cpf/i.test(value)) {
    try { return JSON.stringify(stripCpf(JSON.parse(value))) as T; } catch { return value; }
  }
  return value;
}
