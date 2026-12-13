// components/ui/Segmented.tsx
// Controle segmentado do iOS (7/30/90 dias, Profissional/Prefeitura). Até 5 opções curtas.
import React from 'react';
import { Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { FontScale, FontWeight } from '../../constants/Typography';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export interface SegmentedProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Nome do grupo para o leitor de tela, ex.: "Período". */
  accessibilityLabel: string;
  style?: ViewStyle;
  testID?: string;
}

export function Segmented<T extends string>({ options, value, onChange, accessibilityLabel, style, testID }: SegmentedProps<T>) {
  const { theme, isDark } = useTheme();
  return (
    <View
      testID={testID}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      style={[styles.track, { backgroundColor: theme.sunken }, style]}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => { if (!on) onChange(o.value); }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.label}
            style={[
              styles.seg,
              on && [styles.segOn, { backgroundColor: isDark ? theme.surfaceHighlight : theme.surface }],
            ]}
          >
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={FontScale.control}
              style={[styles.label, { color: theme.text, fontWeight: on ? FontWeight.semibold : FontWeight.medium }]}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', borderRadius: 9, padding: 2, minHeight: 32 },
  seg: { flex: 1, minHeight: 28, borderRadius: 7, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  segOn: {
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  label: { fontSize: 13 },
});
