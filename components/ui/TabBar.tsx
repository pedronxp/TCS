// components/ui/TabBar.tsx
// Barra de abas no padrão iOS: 49 pt + área segura, material translúcido, aba ativa em azul, selo vermelho.
// Só o visual: quais abas cada perfil vê fica em components/BottomNavBar.tsx (navegação aprovada em 00-fonte-de-verdade §6b).
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { TabIcon, isTabIconName, type TabIconName } from './TabIcon';
import { FontScale, FontWeight, TabularNums } from '../../constants/Typography';

type FeatherName = React.ComponentProps<typeof Feather>['name'];

export interface TabBarItem {
  key: string;
  label: string;
  icon: FeatherName | TabIconName;
  /** Contador no selo vermelho; 0 ou vazio esconde. Acima de 99 mostra "99+". */
  badge?: number;
}

export interface TabBarProps {
  items: TabBarItem[];
  activeKey: string;
  onSelect: (key: string) => void;
  testID?: string;
}

/** No máximo 5 abas (regra Apple). Mais que isso vai para "Mais". */
export const TAB_BAR_MAX = 5;
export const TAB_BAR_HEIGHT = 49;

export function badgeText(n?: number): string {
  if (!n || n <= 0) return '';
  return n > 99 ? '99+' : String(n);
}

export const TabBar = React.memo(function TabBar({ items, activeKey, onSelect, testID }: TabBarProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const visible = items.slice(0, TAB_BAR_MAX);
  return (
    <View
      testID={testID}
      accessibilityRole="tablist"
      style={[
        styles.bar,
        {
          paddingBottom: insets.bottom,
          // Material translúcido sem depender de blur: superfície com 94% de opacidade + linha fina.
          backgroundColor: `${theme.surface}F0`,
          borderTopColor: theme.border,
        },
      ]}
    >
      {visible.map((t) => {
        const on = t.key === activeKey;
        const color = on ? theme.primary : theme.textTertiary;
        const b = badgeText(t.badge);
        return (
          <Pressable
            key={t.key}
            onPress={() => onSelect(t.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={b ? `${t.label}, ${b} não lidos` : t.label}
            style={styles.tab}
          >
            <View>
              {isTabIconName(t.icon)
                ? <TabIcon name={t.icon} size={25} color={color} active={on} />
                : <Feather name={t.icon} size={25} color={color} />}
              {b ? (
                <View style={[styles.badge, { backgroundColor: theme.error }]}>
                  <Text style={[styles.badgeText, TabularNums, { color: theme.onError }]} maxFontSizeMultiplier={1}>{b}</Text>
                </View>
              ) : null}
            </View>
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={FontScale.control}
              style={[styles.label, { color, fontWeight: on ? FontWeight.semibold : FontWeight.medium }]}
            >
              {t.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, height: TAB_BAR_HEIGHT, alignItems: 'center', justifyContent: 'center', gap: 2, paddingTop: 4 },
  label: { fontSize: 10.5, letterSpacing: 0.1 },
  badge: {
    position: 'absolute', top: -4, left: 15, minWidth: 18, height: 18, paddingHorizontal: 5,
    borderRadius: 9, alignItems: 'center', justifyContent: 'center',
  },
  badgeText: { fontSize: 12, fontWeight: FontWeight.semibold },
});
