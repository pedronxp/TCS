import { describe, expect, it } from 'vitest';
import { PROTOCOL_CODE_PATTERN, activeProtocolCode, sanitizeProtocolCode } from './protocolCode';

describe('código do protocolo', () => {
  it('aceita só 3 a 5 letras e reserva IND', () => {
    expect(['CAT', 'UBA', 'CATAG'].every((code) => PROTOCOL_CODE_PATTERN.test(code))).toBe(true);
    expect(['CA', 'CATAGU', 'IND', 'CT1', 'ORG-A1B'].some((code) => PROTOCOL_CODE_PATTERN.test(code))).toBe(false);
    expect(sanitizeProtocolCode('ubá-2027x')).toBe('UBAX');
  });

  it('lê o código ativo da organização', () => {
    const series = [
      { organization_id: 'o1', code: 'CATAGUASES', active: false },
      { organization_id: 'o1', code: 'CAT', active: true },
    ];
    expect(activeProtocolCode(series, 'o1')).toBe('CAT');
    expect(activeProtocolCode(series, 'o2')).toBe('');
  });
});
