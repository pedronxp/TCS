import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { FontSize, FontWeight } from '../../constants/Typography';
import { ComponentSize, Motion, Spacing, SpacingAlias } from '../../constants/Spacing';
import { useReducedMotion } from './useReducedMotion';
import { Badge, BadgeVariant } from './Badge';

type FeatherName = React.ComponentProps<typeof Feather>['name'];

export interface ModuleCardProps {
  title: string;
  description: string;
  icon: FeatherName;
  onPress: () => void;
  badge?: string;
  badgeVariant?: BadgeVariant;
  testID?: string;
}

export function ModuleCard({ title, description, icon, onPress, badge, badgeVariant = 'info', testID }: ModuleCardProps) {
  const { theme } = useTheme();
  const reduceMotion = useReducedMotion();

  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${description}`}
      style={({ pressed }) => [
        styles.container,
        { backgroundColor: theme.surface, borderColor: pressed ? theme.borderStrong : theme.border },
        pressed && (reduceMotion ? styles.pressedStatic : styles.pressed),
      ]}
    >
      <View style={styles.top}>
        <View style={[styles.icon, { backgroundColor: theme.primarySubtle }]}>
          <Feather name={icon} size={22} color={theme.primaryInk} />
        </View>
        {badge ? <Badge label={badge} variant={badgeVariant} size="sm" /> : null}
      </View>
      <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
      <Text style={[styles.description, { color: theme.textSecondary }]} numberOfLines={2}>{description}</Text>
      <Feather name="chevron-right" size={18} color={theme.textTertiary} style={styles.arrow} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { minHeight: 152, borderWidth: 1, borderRadius: SpacingAlias.radiusLg, padding: Spacing[4] },
  pressed: { opacity: 0.92, transform: [{ scale: Motion.pressScale }] },
  pressedStatic: { opacity: 0.85 },
  top: { minHeight: ComponentSize.buttonSm, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  icon: { width: ComponentSize.buttonSm, height: ComponentSize.buttonSm, borderRadius: SpacingAlias.radiusMd, alignItems: 'center', justifyContent: 'center' },
  title: { marginTop: Spacing[3], fontSize: FontSize.md, fontWeight: FontWeight.semibold },
  description: { marginTop: Spacing[1], paddingRight: Spacing[5], fontSize: FontSize.sm, lineHeight: 17 },
  arrow: { position: 'absolute', right: Spacing[4], bottom: Spacing[4] },
});
