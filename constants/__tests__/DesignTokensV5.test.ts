import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import { Colors, FieldTheme, RiskFill, TCSDarkPalette, TCSPalette, riskSwatch } from '../Colors';
import { ComponentSize, HitSlop, Motion, Spacing, TouchTarget } from '../Spacing';
import { FontScale } from '../Typography';
import { TOKENS_SOURCE_SHA256, tcRisk } from '../tokens';

function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('TCS Design System 5 — "TCS Campo"', () => {
  it('constants/tokens.ts está em dia com design-tokens/tokens.json (fonte única)', () => {
    const json = readFileSync(join(__dirname, '../../design-tokens/tokens.json'));
    expect(createHash('sha256').update(json).digest('hex')).toBe(TOKENS_SOURCE_SHA256);
  });

  it('usa a paleta clara aprovada: azul = ação, vermelho = erro', () => {
    expect(TCSPalette).toMatchObject({
      canvas: '#F2F2F7',
      surface: '#FFFFFF',
      text: '#111114',
      primary: '#0B5CD5',
      onPrimary: '#FFFFFF',
      danger: '#C62A21',
    });
    expect(TCSDarkPalette).toMatchObject({ canvas: '#000000', surface: '#1C1C1E', primary: '#5AAEFF' });
    expect(Colors.dark.background).not.toBe(Colors.dark.surface);
  });

  it('não reintroduz a antiga paleta azul Tailwind', () => {
    expect(JSON.stringify(Colors)).not.toMatch(/3B82F6|1D4ED8|EFF6FF|BFDBFE/i);
  });

  it('tem uma única escala R1–R4 idêntica em todos os temas', () => {
    expect(RiskFill).toEqual({ R1: '#1E7A4A', R2: '#F2C230', R3: '#DF6510', R4: '#C62A21' });
    for (const theme of Object.values(Colors)) {
      expect([theme.riscoR1, theme.riscoR2, theme.riscoR3, theme.riscoR4]).toEqual(Object.values(RiskFill));
    }
    expect(riskSwatch('R2').outline).toBe(tcRisk.r2.outline);
  });

  it('mantém os modos legados que o ThemeContext ainda usa', () => {
    for (const mode of ['light', 'dark', 'orca', 'dracula', 'nord', 'gruvbox'] as const) {
      expect(Colors[mode]).toBeDefined();
    }
  });

  it('mantém cores de tema em hex de 6 dígitos (telas concatenam alfa)', () => {
    for (const theme of Object.values(Colors)) {
      for (const key of ['primary', 'onPrimary', 'error', 'border', 'success', 'warning'] as const) {
        expect(theme[key]).toMatch(/^#[0-9A-F]{6}$/i);
      }
    }
  });

  describe.each(Object.entries(Colors))('contraste AA — tema %s', (_name, t) => {
    it.each([
      ['text / background', t.text, t.background, 4.5],
      ['text / surface', t.text, t.surface, 4.5],
      ['textSecondary / background', t.textSecondary, t.background, 4.5],
      ['textSecondary / surface', t.textSecondary, t.surface, 4.5],
      ['textTertiary / surface', t.textTertiary, t.surface, 4.5],
      ['onPrimary / primary', t.onPrimary, t.primary, 4.5],
      ['primaryInk / surface', t.primaryInk, t.surface, 4.5],
      ['onError / error', t.onError, t.error, 4.5],
      ['successText / successLight', t.successText, t.successLight, 4.5],
      ['warningText / warningLight', t.warningText, t.warningLight, 4.5],
      ['errorText / errorLight', t.errorText, t.errorLight, 4.5],
      ['riscoR1On / riscoR1', t.riscoR1On, t.riscoR1, 4.5],
      ['riscoR2On / riscoR2', t.riscoR2On, t.riscoR2, 4.5],
      ['riscoR3On / riscoR3', t.riscoR3On, t.riscoR3, 4.5],
      ['riscoR4On / riscoR4', t.riscoR4On, t.riscoR4, 4.5],
      ['riscoR2Text / riscoR2Light', t.riscoR2Text, t.riscoR2Light, 4.5],
      ['borderStrong / surface (não-texto)', t.borderStrong, t.surface, 3],
    ])('%s', (_label, fg, bg, min) => {
      expect(contrast(fg as string, bg as string)).toBeGreaterThanOrEqual(min as number);
    });
  });

  it('campo usa sempre o tema claro', () => {
    expect(FieldTheme).toBe(Colors.light);
  });

  it('define toque nativo, grade de 4 px, movimento e limite de escala de fonte', () => {
    expect(TouchTarget.ios).toBe(44);
    expect(TouchTarget.android).toBe(48);
    expect(ComponentSize.buttonMd).toBe(48);
    expect(HitSlop).toBe(12);
    expect(Motion.pressScale).toBe(0.98);
    expect(FontScale.control).toBe(1.3);
    expect(Spacing[1]).toBe(4);
    expect(Spacing[4]).toBe(16);
  });
});
