// components/ui/LargeTitle.tsx
// Título grande do iOS (34/41) com subtítulo e botões à direita (sino, filtro, avatar).
import React from 'react';
import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { TextStyles } from '../../constants/Typography';

export interface LargeTitleProps {
  title: string;
  subtitle?: string;
  /** Botões de 44 pt alinhados à direita, acima do título (padrão iOS). Sem botões, a linha de 44 pt fica como espaço, como na prancha. */
  trailing?: React.ReactNode;
  style?: ViewStyle;
  testID?: string;
}

export function LargeTitle({ title, subtitle, trailing, style, testID }: LargeTitleProps) {
  const { theme } = useTheme();
  return (
    <View style={[styles.wrap, style]} testID={testID}>
      <View style={styles.bar}>{trailing}</View>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]} numberOfLines={2}>{title}</Text>
      {subtitle ? <Text style={[styles.subtitle, { color: theme.textSecondary }]}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 20, paddingBottom: 8 },
  bar: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', minHeight: 44, marginRight: -12 },
  // paddingBottom: o descendente do "g" é cortado em alguns Androids quando a linha é justa.
  title: { ...TextStyles.largeTitle, paddingBottom: 3 },
  subtitle: { ...TextStyles.subhead, marginTop: 2 },
});
