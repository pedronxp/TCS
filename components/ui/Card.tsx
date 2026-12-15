import React from 'react';
import { Pressable, StyleSheet, View, ViewStyle } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { Motion, SpacingAlias } from '../../constants/Spacing';
import { useReducedMotion } from './useReducedMotion';

export type CardVariant = 'default' | 'variant' | 'flat' | 'outlined';
// `default` e `variant`: cartão sem contorno sobre o fundo cinza (prancha). `outlined` mantém o contorno de 1 px.

export interface CardProps {
  children: React.ReactNode;
  style?: ViewStyle;
  onPress?: () => void;
  noPadding?: boolean;
  variant?: CardVariant;
  testID?: string;
  accessibilityLabel?: string;
}

export const Card = React.memo(function Card({
  children,
  style,
  onPress,
  noPadding = false,
  variant = 'default',
  testID,
  accessibilityLabel,
}: CardProps) {
  const { theme } = useTheme();
  const reduceMotion = useReducedMotion();

  const backgroundColor =
    variant === 'variant' ? theme.surfaceVariant :
    variant === 'flat' ? 'transparent' :
    theme.surface;

  const containerStyle: ViewStyle[] = [
    styles.base,
    {
      backgroundColor,
      borderColor: theme.border,
      borderWidth: variant === 'outlined' ? 1 : 0,
    },
    !noPadding ? styles.padding : {},
    style ?? {},
  ];

  if (onPress) {
    return (
      <Pressable
        style={({ pressed }) => [containerStyle, pressed && (reduceMotion ? styles.pressedStatic : styles.pressed)]}
        onPress={onPress}
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        android_ripple={{ color: theme.pressedOverlay, borderless: false }}
      >
        {children}
      </Pressable>
    );
  }

  return <View style={containerStyle} testID={testID}>{children}</View>;
});

const styles = StyleSheet.create({
  base: {
    borderRadius: SpacingAlias.radiusLg,
    overflow: 'hidden',
  },
  padding: {
    padding: SpacingAlias.cardPaddingHorizontal,
  },
  // Sem sombra: a separação vem do contraste do cartão com o fundo (#F2F2F7 / preto).
  pressed: {
    opacity: 0.92,
    transform: [{ scale: Motion.pressScale }],
  },
  pressedStatic: {
    opacity: 0.85,
  },
});
