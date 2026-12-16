import React from 'react';
import { Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { TextStyles } from '../../constants/Typography';
import { ComponentSize, Spacing } from '../../constants/Spacing';

type FeatherName = React.ComponentProps<typeof Feather>['name'];

export interface AppHeaderProps {
  title: string;
  subtitle?: string;
  /** Com `onBack` a barra é a de detalhe (voltar + título central de 17); sem ele, é o título grande de 34 das listas. */
  onBack?: () => void;
  /** Nome da tela anterior ao lado da seta ("‹ Vistorias"). Sem ele, só a seta. */
  backLabel?: string;
  /** Texto anunciado pelo leitor de tela no botão de voltar, quando não é "Voltar para <rótulo>" (ex.: "Cancelar"). */
  backAccessibilityLabel?: string;
  /** `x`: o voltar vira um X (fluxos que saem da tela, como a coleta). */
  backIcon?: 'x';
  /** `success`: ícone da ação em verde (indicador de "salvo"). */
  actionTone?: 'success';
  actionIcon?: FeatherName;
  actionLabel?: string;
  /** Texto no lugar do ícone da ação ("Salvar", "Editar"). */
  actionText?: string;
  onAction?: () => void;
  /** Segunda ação à esquerda da primeira (Agenda, Filtro). */
  secondaryIcon?: FeatherName;
  secondaryLabel?: string;
  onSecondary?: () => void;
  /** X para sair de um fluxo (vistoria, assinatura); aparece à direita quando não há ação. */
  onClose?: () => void;
  /** Força o título grande mesmo com `onBack` (raiz aberta a partir de Mais). */
  large?: boolean;
  style?: ViewStyle;
}

/**
 * Cabeçalho das telas, no padrão da prancha: barra de 44 pt com "‹ Rótulo" e título de 17/600 centralizado
 * nos detalhes; título grande de 34/41 nas listas. As props antigas continuam valendo.
 */
export function AppHeader({
  title,
  subtitle,
  onBack,
  backLabel,
  backIcon,
  actionTone,
  actionIcon,
  actionLabel,
  actionText,
  onAction,
  secondaryIcon,
  secondaryLabel,
  onSecondary,
  onClose,
  large,
  style,
  backAccessibilityLabel,
}: AppHeaderProps) {
  const { theme } = useTheme();
  const showLarge = large ?? !onBack;
  const hasAction = Boolean(onAction && (actionIcon || actionText));
  const hasSecondary = Boolean(onSecondary && secondaryIcon);
  const pressedStyle = ({ pressed }: { pressed: boolean }) => [styles.touch, pressed && { backgroundColor: theme.secondary }];

  const back = onBack ? (
    <Pressable
      onPress={onBack}
      style={({ pressed }) => [styles.back, pressed && { opacity: 0.6 }]}
      accessibilityRole="button"
      accessibilityLabel={backAccessibilityLabel ?? (backLabel ? `Voltar para ${backLabel}` : 'Voltar')}
    >
      <Feather name={backIcon === 'x' ? 'x' : 'chevron-left'} size={backIcon === 'x' ? 24 : 28} color={theme.primary} style={backIcon === 'x' ? { marginHorizontal: 10 } : undefined} />
      {backLabel ? (
        <Text style={[styles.backLabel, { color: theme.primary }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>{backLabel}</Text>
      ) : null}
    </Pressable>
  ) : null;

  const primaryAction = hasAction ? (
    <Pressable
      onPress={onAction}
      style={actionText ? ({ pressed }: { pressed: boolean }) => [styles.textAction, pressed && { opacity: 0.6 }] : pressedStyle}
      accessibilityRole="button"
      accessibilityLabel={actionLabel ?? actionText ?? 'Ação'}
    >
      {actionText
        ? <Text style={[styles.textActionLabel, { color: theme.primary }]} maxFontSizeMultiplier={1.3}>{actionText}</Text>
        : <Feather name={actionIcon as FeatherName} size={22} color={actionTone === 'success' ? theme.successText : theme.primary} />}
    </Pressable>
  ) : null;
  const secondaryAction = hasSecondary ? (
    <Pressable onPress={onSecondary} style={pressedStyle} accessibilityRole="button" accessibilityLabel={secondaryLabel ?? 'Ação'}>
      <Feather name={secondaryIcon as FeatherName} size={22} color={theme.primary} />
    </Pressable>
  ) : null;

  const trailing = hasAction || hasSecondary ? (
    <View style={styles.actions}>{secondaryAction}{primaryAction}</View>
  ) : onClose ? (
    <Pressable onPress={onClose} style={pressedStyle} accessibilityRole="button" accessibilityLabel="Fechar">
      <Feather name="x" size={22} color={theme.primary} />
    </Pressable>
  ) : null;

  if (showLarge) {
    return (
      <View style={[styles.largeContainer, style]}>
        {onBack ? (
          <View style={styles.bar}>
            <View style={styles.side}>{back}</View>
            <View style={[styles.side, styles.sideEnd]}>{trailing}</View>
          </View>
        ) : null}
        <View style={styles.largeRow}>
          <View style={styles.copy}>
            <Text style={[TextStyles.largeTitle, { paddingBottom: 3, color: theme.text }]} accessibilityRole="header" numberOfLines={2}>{title}</Text>
            {subtitle ? <Text style={[TextStyles.subhead, styles.largeSubtitle, { color: theme.textSecondary }]}>{subtitle}</Text> : null}
          </View>
          {!onBack && trailing ? <View style={styles.largeAction}>{trailing}</View> : null}
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, style]}>
      <View style={styles.bar}>
        <View style={styles.side}>{back}</View>
        <View style={[styles.center, backLabel ? styles.centerWithLabel : null, backLabel ? { left: 44 + Math.min(backLabel.length, 14) * 8, right: trailing ? 44 + Math.min(backLabel.length, 14) * 8 : Spacing[3] } : null]} pointerEvents="none">
          <Text style={[TextStyles.headline, styles.centerTitle, { color: theme.text }]} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{title}</Text>
          {subtitle ? <Text style={[TextStyles.footnote, styles.centerTitle, { color: theme.textSecondary }]} numberOfLines={1}>{subtitle}</Text> : null}
        </View>
        <View style={[styles.side, styles.sideEnd]}>{trailing}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: Spacing[1] },
  largeContainer: { paddingHorizontal: Spacing[1], paddingBottom: Spacing[2] },
  bar: { minHeight: ComponentSize.buttonSm, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  side: { minWidth: ComponentSize.buttonSm, flexDirection: 'row', alignItems: 'center' },
  sideEnd: { justifyContent: 'flex-end' },
  // Toque mínimo de 44 pt; o rótulo longo corta com reticências antes de empurrar o título.
  back: { minHeight: ComponentSize.buttonSm, minWidth: ComponentSize.buttonSm, flexDirection: 'row', alignItems: 'center', maxWidth: 140 },
  backLabel: { ...TextStyles.body, flexShrink: 1 },
  actions: { flexDirection: 'row', alignItems: 'center' },
  textAction: { minHeight: ComponentSize.buttonSm, paddingHorizontal: Spacing[2], justifyContent: 'center' },
  textActionLabel: { ...TextStyles.body, fontWeight: '600' },
  touch: { width: ComponentSize.buttonSm, height: ComponentSize.buttonSm, borderRadius: ComponentSize.buttonSm / 2, alignItems: 'center', justifyContent: 'center' },
  center: { position: 'absolute', left: 64, right: 64, alignItems: 'center' },
  centerWithLabel: { left: 112, right: 112 },
  centerTitle: { textAlign: 'center' },
  copy: { flex: 1, minWidth: 0 },
  largeRow: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: Spacing[4], gap: Spacing[3] },
  largeSubtitle: { marginTop: Spacing[1] },
  largeAction: { paddingTop: Spacing[1] },
});
