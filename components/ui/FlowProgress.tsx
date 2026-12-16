import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { TextStyles } from '../../constants/Typography';
import { Spacing } from '../../constants/Spacing';

export interface FlowProgressProps {
  currentStep: number;
  totalSteps: number;
  label?: string;
}

/** Progresso do fluxo: barra fina única colada no cabeçalho e, embaixo dela, "Etapa N de M" à esquerda e o rótulo à direita (prancha Wizard). */
export function FlowProgress({ currentStep, totalSteps, label }: FlowProgressProps) {
  const { theme } = useTheme();
  const safeTotal = Math.max(1, totalSteps);
  const safeCurrent = Math.min(Math.max(1, currentStep), safeTotal);

  return (
    <View
      style={styles.container}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Etapa ${safeCurrent} de ${safeTotal}${label ? `, ${label}` : ''}`}
      accessibilityValue={{ min: 1, max: safeTotal, now: safeCurrent }}
    >
      <View style={[styles.track, { backgroundColor: theme.divider }]}>
        <View style={[styles.fill, { backgroundColor: theme.primary, width: `${(safeCurrent / safeTotal) * 100}%` }]} />
      </View>
      <View style={styles.copy}>
        <Text style={[TextStyles.footnote, styles.step, { color: theme.primaryText }]}>Etapa {safeCurrent} de {safeTotal}</Text>
        {label ? <Text style={[TextStyles.footnote, styles.label, { color: theme.textSecondary }]}>{label}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing[2] },
  copy: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing[3] },
  step: { fontWeight: '600' },
  label: { flex: 1, textAlign: 'right' },
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2 },
});
