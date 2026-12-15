import React from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { AuthHeaderBackdrop } from '../brand/AuthBackdrop';
import { IconTile } from '../ui';
import { useTheme } from '../../context/ThemeContext';
import { TabularNums, TextStyles } from '../../constants/Typography';
import { HitSlop, Spacing } from '../../constants/Spacing';
import type { TcTileColor } from '../../constants/tokens';

type FeatherName = React.ComponentProps<typeof Feather>['name'];

export interface AuthScreenProps {
  /** Rótulo do "‹" no topo, com o nome de para onde volta ("Início", "Entrar", "Cancelar"). */
  backLabel?: string;
  onBack?: () => void;
  /** "1 de 3" à direita da barra. */
  step?: string;
  tile?: { icon: FeatherName; color: TcTileColor };
  /** Logo ou outro elemento no lugar do quadrado colorido (Login). */
  hero?: React.ReactNode;
  title: string;
  subtitle?: string;
  /** Centraliza título e subtítulo (Login). */
  centered?: boolean;
  children?: React.ReactNode;
  /** Botões fixos no rodapé, acima do teclado. */
  footer?: React.ReactNode;
  /** Rolagem do conteúdo (Termos: libera o aceite ao chegar ao fim). */
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /** Desabilita o "‹" durante um envio. */
  backDisabled?: boolean;
  testID?: string;
}

/**
 * Moldura das telas de entrada (pranchas Login e Entrada-*): fundo com curvas de nível, "‹ Rótulo",
 * quadrado colorido de 64 pt, título grande, conteúdo rolável e botão fixo no rodapé.
 */
export function AuthScreen({
  backLabel, onBack, step, tile, hero, title, subtitle, centered, children, footer, onScroll, backDisabled, testID,
}: AuthScreenProps) {
  const { theme, isDark } = useTheme();
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]} edges={['top', 'bottom']} testID={testID}>
      <AuthHeaderBackdrop tint={theme.primary} isDark={isDark} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <View style={styles.bar}>
          {onBack ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={backLabel ? (backLabel === 'Cancelar' ? 'Cancelar' : `Voltar para ${backLabel}`) : 'Voltar'}
              hitSlop={HitSlop}
              onPress={onBack}
              disabled={backDisabled}
              accessibilityState={{ disabled: Boolean(backDisabled) }}
              style={({ pressed }) => [styles.back, (pressed || backDisabled) && { opacity: 0.6 }]}
            >
              <Feather name="chevron-left" size={26} color={theme.primaryText} />
              <Text style={[TextStyles.body, { color: theme.primaryText }]} maxFontSizeMultiplier={1.3}>{backLabel ?? 'Voltar'}</Text>
            </Pressable>
          ) : <View />}
          {step ? <Text style={[TextStyles.subhead, TabularNums, { color: theme.textSecondary }]}>{step}</Text> : null}
        </View>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={onScroll ? 16 : undefined}
        >
          <View style={[styles.head, centered && styles.headCentered]}>
            {hero ?? (tile ? <IconTile icon={tile.icon} color={tile.color} size={64} style={styles.tile} /> : null)}
            <Text
              accessibilityRole="header"
              style={[TextStyles.largeTitle, { color: theme.text }, centered && styles.centerText]}
            >
              {title}
            </Text>
            {subtitle ? (
              <Text style={[TextStyles.body, { color: theme.textSecondary }, centered && styles.centerText]}>{subtitle}</Text>
            ) : null}
          </View>
          {children}
        </ScrollView>
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  bar: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: Spacing[2], paddingRight: Spacing[5] },
  back: { minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingRight: Spacing[2] },
  content: { flexGrow: 1, width: '100%', maxWidth: 560, alignSelf: 'center', paddingBottom: Spacing[6], gap: Spacing[5] },
  head: { paddingHorizontal: Spacing[5], paddingTop: Spacing[2], gap: Spacing[2] },
  headCentered: { alignItems: 'center' },
  tile: { marginBottom: Spacing[2], shadowColor: '#000000', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
  centerText: { textAlign: 'center' },
  footer: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: Spacing[4], paddingTop: Spacing[2], paddingBottom: Spacing[3], gap: Spacing[3] },
});
