import React from 'react';
import { Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { TabularNums, TextStyles } from '../../constants/Typography';
import { Spacing, SpacingAlias } from '../../constants/Spacing';

type FeatherName = React.ComponentProps<typeof Feather>['name'];

export interface MetricCardProps {
  value: string | number;
  label: string;
  detail?: string;
  /** `r1`–`r4` usam o nome e a tinta oficial de cada nível de risco (R3 é laranja, não vermelho). */
  tone?: 'primary' | 'success' | 'warning' | 'danger' | 'r1' | 'r2' | 'r3' | 'r4' | 'indigo' | 'purple' | 'teal' | 'neutral';
  /** `neutral`: rótulo cinza, para métrica sem significado de cor. */
  /** Ícone ao lado do rótulo (prancha: rótulo colorido com ícone). */
  icon?: FeatherName;
  /** Unidade pequena ao lado do número ("de 30", "min"). */
  unit?: string;
  /** Torna o cartão tocável (abre a lista do número). */
  onPress?: () => void;
  style?: ViewStyle;
  testID?: string;
}

/**
 * Cartão de métrica da prancha: sem borda, raio 12, rótulo colorido com ícone em cima,
 * número de 30 arredondado e nota embaixo. A cor do texto usa a tinta AA do tema, nunca a cor cheia.
 */
export function MetricCard({ value, label, detail, tone = 'primary', icon, unit, onPress, style, testID }: MetricCardProps) {
  const { theme } = useTheme();
  const color =
    tone === 'success' ? theme.successText
    : tone === 'warning' ? theme.warningText
    : tone === 'danger' ? theme.errorText
    : tone === 'r1' ? theme.riscoR1Text
    : tone === 'r2' ? theme.riscoR2Text
    : tone === 'r3' ? theme.riscoR3Text
    : tone === 'r4' ? theme.riscoR4Text
    : tone === 'indigo' || tone === 'purple' ? theme.indigoText
    : tone === 'teal' ? theme.tealText
    : tone === 'neutral' ? theme.textSecondary
    : theme.primaryText;

  const body = (
    <>
      <View style={styles.labelRow}>
        {icon ? <Feather name={icon} size={16} color={color} /> : null}
        <Text style={[TextStyles.subhead, styles.label, { color }]} numberOfLines={2} maxFontSizeMultiplier={1.3}>{label}</Text>
        {onPress ? <Feather name="chevron-right" size={16} color={theme.textTertiary} style={styles.chevron} /> : null}
      </View>
      <View style={styles.valueRow}>
        <Text style={[styles.value, TabularNums, { color: theme.text }]} maxFontSizeMultiplier={1.2}>{value}</Text>
        {unit ? <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>{unit}</Text> : null}
      </View>
      {detail ? <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>{detail}</Text> : null}
    </>
  );

  const container = [styles.container, { backgroundColor: theme.surface }, style];
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        testID={testID}
        style={({ pressed }) => [container, pressed && { opacity: 0.85 }]}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}${unit ? ` ${unit}` : ''}${detail ? `. ${detail}` : ''}`}
      >
        {body}
      </Pressable>
    );
  }
  return <View style={container} testID={testID}>{body}</View>;
}

const styles = StyleSheet.create({
  container: { minWidth: 104, borderRadius: SpacingAlias.radiusLg, paddingVertical: Spacing[3], paddingHorizontal: Spacing[3] + 2, gap: Spacing[1] },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing[1] + 2 },
  label: { fontWeight: '600', flexShrink: 1 },
  chevron: { marginLeft: 'auto' },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing[1] },
  // Número grande da prancha (30); algarismos tabulares vêm de TabularNums.
  value: { fontSize: 30, lineHeight: 36, fontWeight: '700' },
});
