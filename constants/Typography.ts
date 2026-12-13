// constants/Typography.ts
// Tipografia — TCS Design System 5.1 (escala do iOS: corpo 17, título grande 34). Fonte do sistema (SF no iOS, Roboto no Android);
// dados (protocolo, hora, GPS) em mono com algarismos tabulares.
// Valores vêm de design-tokens/tokens.json (via constants/tokens.ts).
import { Platform, TextStyle } from 'react-native';
import { tcFont, tcFontScale, tcFontSize, tcType } from './tokens';

export const FontSize = tcFontSize;

export const FontWeight = {
  regular: '400' as const,
  medium: '500' as const,
  semibold: '600' as const,
  bold: '700' as const,
  extrabold: '800' as const,
} as const;

export const FontFamily = {
  /** Fonte do sistema: San Francisco no iOS, Roboto no Android. */
  sans: undefined,
  /** Dados: protocolo, coordenadas, horários. */
  mono: Platform.select({ ios: tcFont.mono.ios, android: tcFont.mono.android, default: tcFont.mono.default }),
} as const;

export const LineHeight = {
  tight: 1.2,
  snug: 1.35,
  normal: 1.5,
  relaxed: 1.65,
} as const;

export const LetterSpacing = {
  tight: -0.2,
  normal: 0,
  label: 0.1,
  eyebrow: 0.6,
} as const;

/** Limites de escala de fonte do aparelho (Dynamic Type / fonte do Android). */
export const FontScale = {
  /** Chips, badges, botões. */
  control: tcFontScale.control,
  /** CTA fixo no rodapé. */
  fixedCta: tcFontScale.fixedCta,
} as const;

/** Algarismos de largura fixa para números que mudam (contadores, horários). */
export const TabularNums: TextStyle = { fontVariant: ['tabular-nums'] };

type Role = keyof typeof tcType;

function role(name: Role): TextStyle {
  const t = tcType[name];
  return {
    fontSize: t.size,
    lineHeight: t.lineHeight,
    fontWeight: t.weight as TextStyle['fontWeight'],
    letterSpacing: t.tracking,
  };
}

/** Estilos de texto prontos por papel (use em StyleSheet: `...TextStyles.headline`). */
export const TextStyles = {
  /** Título grande da barra de navegação (34/41). */
  largeTitle: role('largeTitle'),
  title1: role('title1'),
  title2: role('title2'),
  title3: role('title3'),
  headline: role('headline'),
  body: role('body'),
  callout: role('callout'),
  subhead: role('subhead'),
  footnote: role('footnote'),
  label: { ...role('label'), textTransform: 'uppercase' } as TextStyle,
  caption: role('caption'),
  caption2: role('caption2'),
  data: { ...role('data'), ...TabularNums } as TextStyle,
  mono: { fontFamily: FontFamily.mono, ...TabularNums } as TextStyle,
} as const;

// Estilos legados (referência numérica; preferir TextStyles em código novo)
export const Typography = {
  display: { size: FontSize['4xl'], weight: FontWeight.bold, lineHeight: LineHeight.tight },
  h1: { size: tcType.title1.size, weight: FontWeight.bold, lineHeight: LineHeight.tight },
  h2: { size: FontSize['2xl'], weight: FontWeight.bold, lineHeight: LineHeight.snug },
  h3: { size: FontSize.xl, weight: FontWeight.semibold, lineHeight: LineHeight.snug },
  subtitle: { size: FontSize.lg, weight: FontWeight.semibold, lineHeight: LineHeight.snug },
  bodyLarge: { size: FontSize.md, weight: FontWeight.regular, lineHeight: LineHeight.normal },
  body: { size: FontSize.base, weight: FontWeight.regular, lineHeight: LineHeight.normal },
  bodySmall: { size: FontSize.sm, weight: FontWeight.regular, lineHeight: LineHeight.normal },
  label: { size: FontSize.sm, weight: FontWeight.semibold, lineHeight: LineHeight.snug },
  caption: { size: FontSize.xs, weight: FontWeight.regular, lineHeight: LineHeight.normal },
  captionBold: { size: FontSize.xs, weight: FontWeight.semibold, lineHeight: LineHeight.normal },
} as const;
