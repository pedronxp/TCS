// constants/Spacing.ts
// Escala de espaço, raio, toque e movimento — TCS Design System 5.
// Valores vêm de design-tokens/tokens.json (via constants/tokens.ts). Não declare números soltos aqui.
import { tcElevation, tcMotion, tcRadius, tcSize, tcSpace } from './tokens';

export const Spacing = {
  0: tcSpace['0'],
  1: tcSpace['1'],
  2: tcSpace['2'],
  3: tcSpace['3'],
  4: tcSpace['4'],
  5: tcSpace['5'],
  6: tcSpace['6'],
  8: tcSpace['8'],
  10: tcSpace['10'],
  12: tcSpace['12'],
  16: tcSpace['16'],
} as const;

export const Radius = tcRadius;

// Aliases semânticos (API usada pelas telas)
export const SpacingAlias = {
  cardPaddingHorizontal: Spacing[4],
  cardPaddingVertical: Spacing[4],
  screenPadding: Spacing[5],
  inputPadding: Spacing[3],
  buttonPaddingH: Spacing[4],
  buttonPaddingV: Spacing[3],

  // Raio — linguagem "ficha técnica": pequeno e consistente
  radiusXs: tcRadius.xs, // 4
  radiusSm: tcRadius.sm, // 6  · bloco de risco
  radiusMd: tcRadius.md, // 10 · botão, campo, cartão
  radiusLg: tcRadius.lg, // 12 · grupo de lista
  radiusXl: tcRadius.xl, // 16 · folha (bottom sheet)
  radiusFull: tcRadius.full,

  gapXs: Spacing[1],
  gapSm: Spacing[2],
  gapMd: Spacing[3],
  gapLg: Spacing[4],
  gapXl: Spacing[6],
  sectionGap: tcSize.sectionGap,
} as const;

export const TouchTarget = {
  ios: tcSize.touchMin, // 44
  android: tcSize.touch, // 48
  compact: tcSize.touchMin,
  default: tcSize.touch,
  large: tcSize.touchField, // 50 · CTA de campo (prancha: 50 pt, raio 12)
  wizardOption: tcSize.wizardOption, // 64
} as const;

/** Área extra de toque para ícones pequenos (mínimo 12 pt). */
export const HitSlop = tcSize.hitSlop;
export const HitSlopRect = { top: HitSlop, bottom: HitSlop, left: HitSlop, right: HitSlop } as const;

export const ComponentSize = {
  input: tcSize.input,
  buttonSm: TouchTarget.compact,
  buttonMd: TouchTarget.default,
  buttonLg: TouchTarget.large,
  iconSm: tcSize.iconSm,
  iconMd: tcSize.iconMd,
  iconLg: tcSize.iconLg,
  riskBlock: tcSize.riskBlock,
} as const;

/** Elevação: só folhas e diálogos têm sombra. Conteúdo usa linhas. */
export const Elevation = {
  none: tcElevation.none,
  card: tcElevation.none,
  floating: tcElevation.sheet,
  overlay: tcElevation.sheet,
  sheet: tcElevation.sheet,
} as const;

export const Motion = {
  press: tcMotion.press,
  select: tcMotion.select,
  step: tcMotion.step,
  sheet: tcMotion.sheet,
  banner: tcMotion.banner,
  progress: tcMotion.progress,
  pressScale: tcMotion.pressScale,
} as const;

export type SpacingKey = keyof typeof Spacing;
