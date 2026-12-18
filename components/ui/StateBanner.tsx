import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { FontSize, FontWeight } from '../../constants/Typography';
import { ProgressBar } from './ProgressBar';
import { HitSlop, Spacing, SpacingAlias } from '../../constants/Spacing';

export type StateBannerVariant = 'info' | 'success' | 'warning' | 'danger' | 'neutral';

export interface StateBannerProps {
  title: string;
  description?: string;
  variant?: StateBannerVariant;
  actionLabel?: string;
  onAction?: () => void;
  /** Troca o ícone padrão da variante. */
  icon?: React.ComponentProps<typeof Feather>['name'];
  /** Mostra o X para dispensar o aviso. */
  onDismiss?: () => void;
  /** Barra de progresso, de 0 a 1. */
  progress?: number;
}

export function StateBanner({ title, description, variant = 'info', actionLabel, onAction, icon, onDismiss, progress }: StateBannerProps) {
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
    <View style={[styles.container, onDismiss && styles.dismissible, { backgroundColor: config.background }]} accessibilityRole="alert">
      <Feather name={icon ?? config.icon} size={20} color={config.color} />
      <View style={styles.copy}>
        <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
        {description ? <Text style={[styles.description, { color: theme.textSecondary }]}>{description}</Text> : null}
        {progress !== undefined ? <ProgressBar value={progress} style={styles.progress} /> : null}
      </View>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} accessibilityRole="button" hitSlop={HitSlop} style={styles.actionHit}>
          <Text style={[styles.action, { color: config.ink }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
      {onDismiss ? (
        <Pressable onPress={onDismiss} accessibilityRole="button" accessibilityLabel="Dispensar aviso" style={styles.dismiss}>
          <Feather name="x" size={18} color={theme.textSecondary} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing[3], borderRadius: SpacingAlias.radiusMd, padding: Spacing[3] },
  dismissible: { alignItems: 'center', paddingRight: Spacing[1] },
  dismiss: { width: 44, height: 44, marginVertical: -6, alignItems: 'center', justifyContent: 'center' },
  progress: { marginTop: Spacing[2] },
  copy: { flex: 1 },
  title: { fontSize: FontSize.base, lineHeight: 20, fontWeight: FontWeight.semibold },
  description: { marginTop: 2, fontSize: 13, lineHeight: 18 },
  actionHit: { minHeight: 32, justifyContent: 'center' },
  action: { fontSize: FontSize.base, fontWeight: FontWeight.bold },
});
