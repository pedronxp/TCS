import { describe, expect, it } from 'vitest';
import { asRiskCode, riskLabel, RISK_NAME } from './riskLevels';

describe('nomes de risco do painel', () => {
  it('segue a tabela da fonte de verdade', () => {
    expect(RISK_NAME).toEqual({ R1: 'Risco baixo', R2: 'Risco médio', R3: 'Risco alto', R4: 'Risco muito alto' });
  });
  it('aceita minúsculas e devolve o valor original para o que não é nível', () => {
    expect(asRiskCode('r3')).toBe('R3');
    expect(riskLabel('r4')).toBe('R4 — Risco muito alto');
    expect(riskLabel('x')).toBe('x');
    expect(riskLabel(null)).toBe('Sem classificação');
  });
});
