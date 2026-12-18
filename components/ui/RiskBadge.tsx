// components/ui/RiskBadge.tsx
// Risco R1–R4 no padrão aprovado: quadrado com o código (listas, cabeçalhos) e pílula com o rótulo oficial.
// Rótulos e cores vêm de design-tokens/tokens.json (tcRisk). Nunca "Crítico".
import React from 'react';
import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { tcRisk } from '../../constants/tokens';
import { FontScale, FontWeight, TabularNums } from '../../constants/Typography';

export type RiskCode = 'R1' | 'R2' | 'R3' | 'R4';

/** Rótulos oficiais: Risco baixo · Risco médio · Risco alto · Risco muito alto. */
export const RISK_LABELS: Record<RiskCode, string> = {
  R1: tcRisk.r1.label,
  R2: tcRisk.r2.label,
  R3: tcRisk.r3.label,
  R4: tcRisk.r4.label,
};

type Theme = ReturnType<typeof useTheme>['theme'];

function solid(code: RiskCode, theme: Theme, isDark: boolean) {
  switch (code) {
    case 'R1': return { bg: theme.riscoR1, fg: theme.riscoR1On, border: undefined };
    // Amarelo precisa de contorno para passar 3:1 sobre fundo claro.
    case 'R2': return { bg: theme.riscoR2, fg: theme.riscoR2On, border: isDark ? undefined : theme.riscoR2Outline };
    case 'R3': return { bg: theme.riscoR3, fg: theme.riscoR3On, border: undefined };
    default: return { bg: theme.riscoR4, fg: theme.riscoR4On, border: undefined };
  }
}

function subtle(code: RiskCode, theme: Theme) {
  switch (code) {
    case 'R1': return { bg: theme.riscoR1Light, fg: theme.riscoR1Text };
    case 'R2': return { bg: theme.riscoR2Light, fg: theme.riscoR2Text };
    case 'R3': return { bg: theme.riscoR3Light, fg: theme.riscoR3Text };
    default: return { bg: theme.riscoR4Light, fg: theme.riscoR4Text };
  }
}

export interface RiskBadgeProps {
  code: RiskCode;
  /** Lado do quadrado em pt. 36 nas listas, 24 em linhas compactas, 56 no resultado. */
  size?: number;
  style?: ViewStyle;
  testID?: string;
}

/** Quadrado preenchido com o código (R1–R4). Lido como "R3, Risco alto". */
export const RiskBadge = React.memo(function RiskBadge({ code, size = 36, style, testID }: RiskBadgeProps) {
  const { theme, isDark } = useTheme();
  const c = solid(code, theme, isDark);
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${code}, ${RISK_LABELS[code]}`}
      style={[
        styles.square,
        { width: size, height: size, borderRadius: Math.round(size * 0.24), backgroundColor: c.bg },
        c.border ? { borderWidth: 1, borderColor: c.border } : null,
        style,
      ]}
    >
      <Text
        style={[styles.code, TabularNums, { color: c.fg, fontSize: Math.round(size * 0.4) }]}
        maxFontSizeMultiplier={FontScale.control}
      >
        {code}
      </Text>
    </View>
  );
});

export interface RiskPillProps {
  code: RiskCode;
  /** Mostra "R3 · Risco alto" em vez de só o rótulo. */
  withCode?: boolean;
  size?: 'sm' | 'md';
  style?: ViewStyle;
  testID?: string;
}

/** Pílula suave com o rótulo oficial; cor sempre acompanhada de texto. */
export const RiskPill = React.memo(function RiskPill({ code, withCode = false, size = 'md', style, testID }: RiskPillProps) {
  const { theme } = useTheme();
  const c = subtle(code, theme);
  const label = withCode ? `${code} · ${RISK_LABELS[code]}` : RISK_LABELS[code];
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={`${code}, ${RISK_LABELS[code]}`}
      style={[styles.pill, size === 'sm' ? styles.pillSm : styles.pillMd, { backgroundColor: c.bg }, style]}
    >
      <Text
        style={[styles.pillText, { color: c.fg, fontSize: size === 'sm' ? 12 : 13 }]}
        maxFontSizeMultiplier={FontScale.control}
      >
        {label}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  square: { alignItems: 'center', justifyContent: 'center' },
  code: { fontWeight: FontWeight.bold },
  pill: { alignSelf: 'flex-start', justifyContent: 'center', borderRadius: 999 },
  pillSm: { minHeight: 22, paddingHorizontal: 8 },
  pillMd: { minHeight: 24, paddingHorizontal: 10 },
  pillText: { fontWeight: FontWeight.semibold },
});
