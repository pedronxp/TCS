/**
 * Única origem dos nomes de risco no painel (tabela de risco de `00-fonte-de-verdade.md`).
 * Só exibição: faixas de pontos, regras e valores gravados não passam por aqui.
 */
export type RiskCode = 'R1' | 'R2' | 'R3' | 'R4';

export const RISK_NAME: Record<RiskCode, string> = {
  R1: 'Risco baixo',
  R2: 'Risco médio',
  R3: 'Risco alto',
  R4: 'Risco muito alto',
};

export function asRiskCode(value: string | null | undefined): RiskCode | null {
  const upper = value?.trim().toUpperCase();
  return upper === 'R1' || upper === 'R2' || upper === 'R3' || upper === 'R4' ? upper : null;
}

/** "R3 — Risco alto"; cai no valor original quando não é um nível conhecido. */
export function riskLabel(value: string | null | undefined, fallback = 'Sem classificação') {
  const code = asRiskCode(value);
  return code ? `${code} — ${RISK_NAME[code]}` : value || fallback;
}
