import { describe, expect, it } from 'vitest';
import { BYTES_PER_GB, formatLimitValue, isValidLimitInput, limitFromInput, limitToInput } from './planLimits';

describe('limite de armazenamento em GB', () => {
  it('abrir e salvar um plano mantém os bytes gravados', () => {
    expect(limitToInput('storage_bytes', 21474836480)).toBe('20');
    expect(limitFromInput('storage_bytes', '20')).toBe(20 * BYTES_PER_GB);
  });

  it('aceita fração de GB, e os demais recursos continuam inteiros', () => {
    expect(isValidLimitInput('storage_bytes', '0,5')).toBe(true);
    expect(isValidLimitInput('users', '0,5')).toBe(false);
    expect(isValidLimitInput('users', '')).toBe(false);
  });

  it('mostra GB nas listas', () => {
    expect(formatLimitValue('storage_bytes', 5 * BYTES_PER_GB)).toBe('5 GB');
    expect(formatLimitValue('users', 1000)).toBe('1.000');
  });
});
