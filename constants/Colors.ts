/**
 * TCS Design System 5 — "TCS Campo" (ficha técnica).
 *
 * Fonte única: design-tokens/tokens.json → constants/tokens.ts (gerado).
 * Este arquivo só monta os temas a partir dos tokens; não declare hex aqui
 * (exceção: os temas legados de terceiros no fim do arquivo).
 *
 * Regra de cor: azul = ação; R1–R4 = risco; âmbar = pendência; vermelho = erro/destrutivo.
 * Documentação: docs/design-system/00-fonte-de-verdade.md
 */
import { tcDark, tcLight, tcRisk, tcTile, TcRiskLevel } from './tokens';

type SemanticPalette = { [K in keyof typeof tcLight]: string };

export const TCSLightPalette: SemanticPalette = tcLight;
export const TCSDarkPalette: SemanticPalette = tcDark;

/** Alias legado (assets de marca estáticos e imports antigos). */
export const TCSPalette = TCSLightPalette;

export type RiskLevel = 'R1' | 'R2' | 'R3' | 'R4';
export const RISK_LEVELS: RiskLevel[] = ['R1', 'R2', 'R3', 'R4'];

export interface RiskSwatch {
  /** Preenchimento único do nível — igual no app (claro/escuro), web, mapa e PDF. */
  fill: string;
  /** Texto/ícone sobre o preenchimento (AA). */
  onFill: string;
  /** Contorno obrigatório quando o bloco fica sobre fundo claro (R2). */
  outline: string;
  /** Fundo suave do tema (chips, linhas destacadas). */
  subtle: string;
  /** Texto colorido do nível sobre `subtle` ou superfície (AA). */
  ink: string;
  label: string;
}

/** Cores de um nível de risco. Aceita 'R1'…'R4' ou 'r1'…'r4'. */
export function riskSwatch(level: string, isDark = false): RiskSwatch {
  const key = String(level).toLowerCase() as TcRiskLevel;
  const r = tcRisk[key] ?? tcRisk.r1;
  const t = isDark ? r.dark : r.light;
  return { fill: r.fill, onFill: r.onFill, outline: r.outline, subtle: t.subtle, ink: t.ink, label: r.label };
}

/** Preenchimento único por nível, para quem não depende de tema (mapa, PDF, web). */
export const RiskFill: Record<RiskLevel, string> = {
  R1: tcRisk.r1.fill,
  R2: tcRisk.r2.fill,
  R3: tcRisk.r3.fill,
  R4: tcRisk.r4.fill,
};

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

function createTheme(p: SemanticPalette, isDark: boolean) {
  const risk = (level: TcRiskLevel) => {
    const r = tcRisk[level];
    return { fill: r.fill, onFill: r.onFill, outline: r.outline, ...(isDark ? r.dark : r.light) };
  };
  const r1 = risk('r1');
  const r2 = risk('r2');
  const r3 = risk('r3');
  const r4 = risk('r4');

  return {
    isDark,
    // Superfícies
    background: p.canvas,
    canvas: p.canvas,
    surface: p.surface,
    surfaceVariant: p.sunken,
    surfaceHighlight: p.sunken,
    sunken: p.sunken,
    field: p.field,
    mutedBackground: p.canvas,
    iconBackground: p.sunken,

    // Texto
    text: p.text,
    foreground: p.text,
    onSurface: p.text,
    textSecondary: p.textSecondary,
    muted: p.textSecondary,
    textTertiary: p.textTertiary,

    // Linhas
    border: p.border,
    cardBorder: p.border,
    borderStrong: p.borderStrong,
    divider: p.divider,

    // Ação (azul)
    primary: p.primary,
    primaryDark: p.primaryPressed,
    primaryPressed: p.primaryPressed,
    primaryLight: p.primarySubtle,
    primarySubtle: p.primarySubtle,
    primaryText: p.primaryInk,
    primaryInk: p.primaryInk,
    onPrimary: p.onPrimary,
    secondary: p.sunken,
    accent: p.border,
    focusRing: p.focus,
    pressedOverlay: hexToRgba(p.primary, isDark ? 0.16 : 0.1),
    overlay: p.overlay,
    disabledOpacity: isDark ? 0.5 : 0.48,

    // Estados (fill = ícone/fundo forte · Light = fundo suave · Text = texto AA)
    success: p.success,
    successLight: p.successSubtle,
    successText: p.successInk,
    // `warning` é usado como cor de texto em várias telas: aponta para a tinta AA.
    warning: p.warningInk,
    warningFill: p.warning,
    warningLight: p.warningSubtle,
    warningText: p.warningInk,
    error: p.danger,
    errorPressed: p.dangerPressed,
    errorLight: p.dangerSubtle,
    errorText: p.dangerInk,
    onError: p.onDanger,

    // Risco: riscoRx = preenchimento único · riscoRxOn = texto sobre ele ·
    // riscoRxLight = fundo suave · riscoRxText = texto AA · riscoRxOutline = contorno
    riscoR1: r1.fill,
    riscoR1On: r1.onFill,
    riscoR1Outline: r1.outline,
    riscoR1Light: r1.subtle,
    riscoR1Text: r1.ink,
    riscoR2: r2.fill,
    riscoR2On: r2.onFill,
    riscoR2Outline: r2.outline,
    riscoR2Light: r2.subtle,
    riscoR2Text: r2.ink,
    riscoR3: r3.fill,
    riscoR3On: r3.onFill,
    riscoR3Outline: r3.outline,
    riscoR3Light: r3.subtle,
    riscoR3Text: r3.ink,
    riscoR4: r4.fill,
    riscoR4On: r4.onFill,
    riscoR4Outline: r4.outline,
    riscoR4Light: r4.subtle,
    riscoR4Text: r4.ink,

    // Roxo (índigo) para cartões que somam níveis de risco: não usa a cor de nenhum nível.
    // Claro: tile índigo (7,6:1 sobre branco). Escuro: tom claro do mesmo matiz (≈8:1 sobre #1C1C1E).
    indigoText: isDark ? '#A9A7FF' : tcTile.indigo,
    // Teal (≈5,5:1 sobre branco no claro; ≈9:1 sobre #1C1C1E no escuro).
    tealText: isDark ? '#5FD3C8' : tcTile.teal,
  };
}

export type TCSTheme = ReturnType<typeof createTheme>;

/**
 * Temas legados de terceiros (Orca, Dracula, Nord, Gruvbox).
 * Ficam por compatibilidade com o ThemeContext (Frente C). Só trocam superfícies,
 * texto e cor de ação; estados e risco são os do tema escuro oficial.
 * Proposta pendente de decisão: reduzir as opções a Sistema / Claro / Escuro.
 */
function legacyDark(overrides: Partial<SemanticPalette>): TCSTheme {
  return createTheme({ ...TCSDarkPalette, ...overrides }, true);
}

const legacy = {
  orca: legacyDark({
    canvas: '#0F1411', surface: '#171D19', sunken: '#273229', field: '#0F1411', border: '#2E3A32', divider: '#232C26',
    text: '#FAFAFA', textSecondary: '#A8B2AB', textTertiary: '#94A099',
    primary: '#3FBF73', primaryPressed: '#2FA862', primarySubtle: '#1A2E21', primaryInk: '#6FD39A', onPrimary: '#06140B',
  }),
  dracula: legacyDark({
    canvas: '#282A36', surface: '#343746', sunken: '#44475A', field: '#282A36', border: '#4C4F66', borderStrong: '#8589A8', divider: '#3E4154',
    text: '#F8F8F2', textSecondary: '#C3C7E6', textTertiary: '#B4B8DA',
    primary: '#BD93F9', primaryPressed: '#A77BEF', primarySubtle: '#3B3456', primaryInk: '#D2B5FF', onPrimary: '#1E1530',
  }),
  nord: legacyDark({
    canvas: '#2E3440', surface: '#3B4252', sunken: '#434C5E', field: '#2E3440', border: '#4C566A', borderStrong: '#8E97AC', divider: '#434C5E',
    text: '#ECEFF4', textSecondary: '#C9D0DC', textTertiary: '#BAC2D0',
    primary: '#88C0D0', primaryPressed: '#6FA8B7', primarySubtle: '#384A58', primaryInk: '#A3D2DF', onPrimary: '#1D2530',
  }),
  gruvbox: legacyDark({
    canvas: '#282828', surface: '#3C3836', sunken: '#504945', field: '#282828', border: '#665C54', borderStrong: '#968A7C', divider: '#504945',
    text: '#FBF1C7', textSecondary: '#D5C4A1', textTertiary: '#C9B897',
    primary: '#FABD2F', primaryPressed: '#D79921', primarySubtle: '#4A4028', primaryInk: '#FBCB5C', onPrimary: '#282828',
  }),
};

export const Colors = {
  light: createTheme(TCSLightPalette, false),
  dark: createTheme(TCSDarkPalette, true),
  ...legacy,
} as const;

/**
 * Tema de campo: wizard, foto e mapa usam sempre o claro, mesmo com o app no escuro
 * (legibilidade sob sol). Ver components/ui/useFieldTheme.ts.
 */
export const FieldTheme = Colors.light;
