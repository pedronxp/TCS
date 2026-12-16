import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { FontSize, FontWeight } from '../../constants/Typography';
import { HitSlop, Spacing, SpacingAlias } from '../../constants/Spacing';

export type StateBannerVariant = 'info' | 'success' | 'warning' | 'danger' | 'neutral';

export interface StateBannerProps {
  title: string;
  description?: string;
  variant?: StateBannerVariant;
  actionLabel?: string;
  onAction?: () => void;
}

export function StateBanner({ title, description, variant = 'info', actionLabel, onAction }: StateBannerProps) {
  const { theme } = useTheme();
  const config = {
    // icon = preenchimento forte (não-texto, 3:1) · ink = texto/ação AA sobre o fundo suave
    info: { icon: 'info' as const, color: theme.primary, ink: theme.primaryInk, background: theme.primarySubtle },
    success: { icon: 'check-circle' as const, color: theme.success, ink: theme.successText, background: theme.successLight },
    warning: { icon: 'alert-triangle' as const, color: theme.warningText, ink: theme.warningText, background: theme.warningLight },
    danger: { icon: 'alert-circle' as const, color: theme.error, ink: theme.errorText, background: theme.errorLight },
    // Aviso discreto (estado normal, sem urgência): cinza do tema.
    neutral: { icon: 'info' as const, color: theme.textSecondary, ink: theme.textSecondary, background: theme.sunken },
  }[variant];

  return (
    <View style={[styles.container, { backgroundColor: config.background }]} accessibilityRole="alert">
      <Feather name={config.icon} size={20} color={config.color} />
      <View style={styles.copy}>
        <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
        {description ? <Text style={[styles.description, { color: theme.textSecondary }]}>{description}</Text> : null}
      </View>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} accessibilityRole="button" hitSlop={HitSlop} style={styles.actionHit}>
          <Text style={[styles.action, { color: config.ink }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing[3], borderRadius: SpacingAlias.radiusMd, padding: Spacing[3] },
  copy: { flex: 1 },
  title: { fontSize: FontSize.base, lineHeight: 20, fontWeight: FontWeight.semibold },
  description: { marginTop: 2, fontSize: 13, lineHeight: 18 },
  actionHit: { minHeight: 32, justifyContent: 'center' },
  action: { fontSize: FontSize.base, fontWeight: FontWeight.bold },
});
