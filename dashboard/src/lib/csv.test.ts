import { describe, expect, it } from 'vitest';
import { csvCell, safeHttpUrl } from './csv';

describe('csvCell', () => {
  it('neutraliza fórmulas sem estragar texto e números', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell('@cmd')).toBe('"\'@cmd"');
    expect(csvCell(-3)).toBe('"-3"');
    expect(csvCell('-12,5')).toBe('"-12,5"');
    expect(csvCell('Rua A')).toBe('"Rua A"');
  });

  it('só libera links http(s)', () => {
    expect(safeHttpUrl('javascript:alert(1)')).toBeUndefined();
    expect(safeHttpUrl('https://chat.whatsapp.com/x')).toBe('https://chat.whatsapp.com/x');
  });
});
