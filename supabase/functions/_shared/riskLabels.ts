/**
 * Nomes dos níveis de risco no PDF do servidor. O texto gravado na vistoria pode ser
 * de uma escala antiga, em que "Risco alto" era R4: o nome sai sempre do código ou da
 * opção gravada. Mesma regra de utils/riscoUtils.ts (parseCalculoRiscoSnapshot).
 */
const RISK_NAMES = { r1: 'Risco baixo', r2: 'Risco médio', r3: 'Risco alto', r4: 'Risco muito alto' } as const;
type RiskCode = keyof typeof RISK_NAMES;

/** Opções da classificação do agente quando o elemento estrutural é "Inexistente". */
const CLASSIFICATION_OPTIONS = new Map<string, RiskCode>([['baixo', 'r1'], ['medio', 'r2'], ['alto', 'r3'], ['critico', 'r4']]);
const CLASSIFICATION_RULES = ['fundacao_inexistente', 'estrutura_pilares_vigas_inexistente', 'cobertura_inexistente'];
const isClassificationQuestion = (id: unknown) => /^est_q\d+_inexistente_classificacao_risco$/.test(String(id ?? ''));

const LEGACY_LEVELS: Record<string, RiskCode> = {
  sem_risco: 'r1', baixo: 'r1', muito_baixo: 'r1', baixo_risco: 'r1', nao_iminente: 'r1',
  medio: 'r2', medio_baixo: 'r2', risco_medio: 'r2',
  alto: 'r3', medio_alto: 'r3', risco_alto: 'r3',
  iminente: 'r4', critico: 'r4', muito_alto: 'r4', risco_critico: 'r4', risco_muito_alto: 'r4', risco_iminente: 'r4',
};

/** Código do nível gravado na vistoria, também quando é um nome antigo; null se não reconhecer. */
export function riskCode(value: unknown): RiskCode | null {
  const key = String(value ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[-\s]+/g, '_');
  const code = key.match(/^r[1-4](?![a-z0-9])/)?.[0] as RiskCode | undefined;
  return code ?? (Object.hasOwn(LEGACY_LEVELS, key) ? LEGACY_LEVELS[key] : null);
}

/** "R4 — Risco alto" (Vistoria Geral): o código manda, o nome é o atual. Outros textos não mudam. */
function currentCodedName(answer: unknown): unknown {
  if (typeof answer !== 'string') return answer;
  const match = answer.trim().match(/^(R[1-4])\s*[—–-]\s*(?:sem risco|risco (?:baixo|médio|alto|muito alto|crítico))$/i);
  return match ? `${match[1].toUpperCase()} — ${RISK_NAMES[match[1].toLowerCase() as RiskCode]}` : answer;
}

/** Resposta de uma pergunta (item do cálculo ou resposta solta do formulário). */
export function currentItemAnswer(item: { perguntaId?: unknown; respostaId?: unknown; resposta?: unknown }): unknown {
  const code = isClassificationQuestion(item.perguntaId) ? CLASSIFICATION_OPTIONS.get(String(item.respostaId)) : undefined;
  return code ? RISK_NAMES[code] : currentCodedName(item.resposta);
}

export function currentRuleAnswer(rule: Record<string, unknown>): unknown {
  const code = CLASSIFICATION_RULES.includes(String(rule.id)) ? CLASSIFICATION_OPTIONS.get(String(rule.respostaId)) : undefined;
  return code ? RISK_NAMES[code] : currentCodedName(rule.resposta || rule.respostaId);
}

export function currentRuleDescription(description: unknown): string {
  return String(description ?? '').replace(
    /como risco baixo, médio, alto ou (?:crítico|muito alto)|em um dos quatro níveis: sem risco, risco baixo, médio ou alto/gi,
    'em um dos quatro níveis: risco baixo, médio, alto ou muito alto',
  );
}
