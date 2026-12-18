import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../../context/ThemeContext';

/** Barra fina de progresso, de 0 a 1. */
export function ProgressBar({ value, height = 4, style }: { value: number; height?: number; style?: StyleProp<ViewStyle> }) {
  const { theme } = useTheme();
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Download"
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      style={[styles.track, { height, borderRadius: height / 2, backgroundColor: theme.border }, style]}
    >
      <View style={{ width: `${percent}%`, height, borderRadius: height / 2, backgroundColor: theme.primary }} />
    </View>
  );
}

const styles = StyleSheet.create({ track: { overflow: 'hidden' } });
