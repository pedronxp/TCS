import React from 'react';
import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { FontScale, FontWeight, TextStyles } from '../../constants/Typography';
import { Spacing, SpacingAlias } from '../../constants/Spacing';

export type RiscoLevel = 'R1' | 'R2' | 'R3' | 'R4';
export type UserRole =
  | 'individual'
  | 'agent'
  | 'agente'
  | 'owner'
  | 'coordinator'
  | 'supervisor'
  | 'admin'
  | 'master_admin'
  | 'developer';
export type BadgeVariant = RiscoLevel | UserRole | 'success' | 'warning' | 'error' | 'info' | 'neutral';

export interface BadgeProps {
  label: string;
  variant?: BadgeVariant;
  size?: 'sm' | 'md';
  style?: ViewStyle;
  showDot?: boolean;
  /** `subtle` (padrão): fundo suave + tinta AA. `solid`: preenchimento único de risco/estado + texto onFill. */
  tone?: 'subtle' | 'solid';
}

export const RISCO_LABELS: Record<RiscoLevel, string> = {
  R1: 'Risco baixo',
  R2: 'Risco médio',
  R3: 'Risco alto',
  R4: 'Risco muito alto',
};

export const Badge = React.memo(function Badge({
  label,
  variant = 'neutral',
  size = 'md',
  style,
  showDot = false,
  tone = 'subtle',
}: BadgeProps) {
  const { theme } = useTheme();
  const colors = tone === 'solid' ? getSolidColors(variant, theme) : getBadgeColors(variant, theme);

  return (
    <View
      style={[
        styles.base,
        size === 'sm' ? styles.sm : styles.md,
        { backgroundColor: colors.bg },
        colors.border ? { borderWidth: 1, borderColor: colors.border } : null,
        style,
      ]}
      accessibilityLabel={`${label}, ${variant}`}
    >
      {showDot ? <View style={[styles.dot, { backgroundColor: colors.text }]} /> : null}
      <Text
        style={[
          styles.label,
          size === 'sm' ? styles.labelSm : styles.labelMd,
          { color: colors.text },
        ]}
        maxFontSizeMultiplier={FontScale.control}
      >
        {label}
      </Text>
    </View>
  );
});

type BadgeColors = { bg: string; text: string; border?: string };

function getSolidColors(
  variant: BadgeVariant,
  theme: ReturnType<typeof useTheme>['theme'],
): BadgeColors {
  switch (variant) {
    case 'R1': return { bg: theme.riscoR1, text: theme.riscoR1On };
    // R2 (amarelo) precisa de contorno para passar 3:1 sobre fundo claro.
    case 'R2': return { bg: theme.riscoR2, text: theme.riscoR2On, border: theme.isDark ? undefined : theme.riscoR2Outline };
    case 'R3': return { bg: theme.riscoR3, text: theme.riscoR3On };
    case 'R4': return { bg: theme.riscoR4, text: theme.riscoR4On };
    case 'error': return { bg: theme.error, text: theme.onError };
    case 'info': return { bg: theme.primary, text: theme.onPrimary };
    default: return getBadgeColors(variant, theme);
  }
}

function getBadgeColors(
  variant: BadgeVariant,
  theme: ReturnType<typeof useTheme>['theme'],
): BadgeColors {
  switch (variant) {
    case 'R1': return { bg: theme.riscoR1Light, text: theme.riscoR1Text };
    case 'R2': return { bg: theme.riscoR2Light, text: theme.riscoR2Text };
    case 'R3': return { bg: theme.riscoR3Light, text: theme.riscoR3Text };
    case 'R4': return { bg: theme.riscoR4Light, text: theme.riscoR4Text };
    case 'success': return { bg: theme.successLight, text: theme.successText };
    case 'warning': return { bg: theme.warningLight, text: theme.warningText };
    case 'error': return { bg: theme.errorLight, text: theme.errorText };
    case 'info': return { bg: theme.primaryLight, text: theme.primaryText };
    case 'admin': return { bg: theme.warningLight, text: theme.warningText };
    case 'master_admin':
    case 'developer': return { bg: theme.errorLight, text: theme.errorText };
    case 'individual':
    case 'agent':
    case 'agente':
    case 'owner':
    case 'coordinator':
    case 'supervisor': return { bg: theme.primaryLight, text: theme.primaryText };
    default: return { bg: theme.surfaceVariant, text: theme.textSecondary };
  }
}

const styles = StyleSheet.create({
  base: {
    borderRadius: SpacingAlias.radiusSm,
    alignSelf: 'flex-start',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: Spacing[1],
  },
  // Selo da prancha: 22 pt, raio 6, texto 13/600, sem ícone (o ponto é opcional e só para estado).
  md: {
    paddingHorizontal: Spacing[2],
    paddingVertical: 2,
    minHeight: 22,
  },
  sm: {
    paddingHorizontal: Spacing[2],
    paddingVertical: 1,
    minHeight: 20,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  label: {
    fontWeight: FontWeight.semibold,
  },
  labelMd: {
    fontSize: TextStyles.footnote.fontSize,
    lineHeight: TextStyles.footnote.lineHeight,
  },
  labelSm: {
    fontSize: 12,
    lineHeight: 16,
  },
});
