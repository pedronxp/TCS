import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { FontScale, TextStyles } from '../../constants/Typography';
import { ComponentSize, Spacing, SpacingAlias } from '../../constants/Spacing';
import { useReducedMotion } from './useReducedMotion';

export interface FormSheetProps {
  visible: boolean;
  title: string;
  /** Fecha sem salvar (botão Cancelar, voltar do Android, toque na área escura). */
  onCancel: () => void;
  /** Sem `onSubmit` a folha é só de leitura: a barra mostra um único botão à direita, com o texto de `cancelLabel` (ex.: "Fechar"). */
  onSubmit?: () => void;
  submitLabel?: string;
  cancelLabel?: string;
  /** Mantém o botão de confirmar desligado até o formulário ser válido. */
  submitDisabled?: boolean;
  /** Mostra "…" no confirmar e bloqueia os dois botões enquanto grava. */
  submitting?: boolean;
  /** Erro geral do envio, no rodapé da folha. Erro de campo fica no próprio campo. */
  error?: string;
  /** Texto de apoio cinza abaixo dos campos. */
  footer?: string;
  /** Botões fixos abaixo da rolagem, sempre visíveis. */
  actions?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Folha de formulário da prancha: barra "Cancelar · Título · Salvar", campos em grupo e rodapé cinza.
 * Substitui o `Modal` com X e botão grande no fim da rolagem (criar tarefa, grupo, chamado).
 */
export function FormSheet({
  visible,
  title,
  onCancel,
  onSubmit,
  submitLabel = 'Salvar',
  cancelLabel = 'Cancelar',
  submitDisabled = false,
  submitting = false,
  error,
  footer,
  actions,
  children,
}: FormSheetProps) {
  const { theme } = useTheme();
  const reduceMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const blocked = submitDisabled || submitting;

  return (
    <Modal visible={visible} transparent animationType={reduceMotion ? 'fade' : 'slide'} onRequestClose={onCancel}>
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable
          style={[styles.backdrop, { backgroundColor: theme.overlay }]}
          onPress={submitting ? undefined : onCancel}
          accessibilityLabel="Fechar formulário"
        />
        <View
          accessibilityViewIsModal
          style={[styles.sheet, { backgroundColor: theme.background, paddingBottom: Math.max(insets.bottom, Spacing[4]) }]}
        >
          <View style={[styles.handle, { backgroundColor: theme.border }]} />
          <View style={styles.bar}>
            {onSubmit ? (
              <Pressable
                onPress={onCancel}
                disabled={submitting}
                style={styles.barButton}
                accessibilityRole="button"
                accessibilityLabel={cancelLabel}
                accessibilityState={{ disabled: submitting }}
              >
                <Text style={[TextStyles.body, { color: theme.primaryText, opacity: submitting ? 0.5 : 1 }]} maxFontSizeMultiplier={FontScale.control}>{cancelLabel}</Text>
              </Pressable>
            ) : <View style={styles.barButton} />}
            <Text style={[TextStyles.headline, styles.title, { color: theme.text }]} accessibilityRole="header" numberOfLines={1}>{title}</Text>
            {onSubmit ? (
              <Pressable
                onPress={() => { if (!blocked) onSubmit(); }}
                disabled={blocked}
                style={[styles.barButton, styles.barButtonEnd]}
                accessibilityRole="button"
                accessibilityLabel={submitLabel}
                accessibilityState={{ disabled: blocked, busy: submitting }}
              >
                <Text
                  style={[TextStyles.headline, { color: blocked ? theme.textTertiary : theme.primaryText }]}
                  maxFontSizeMultiplier={FontScale.control}
                >
                  {submitting ? '…' : submitLabel}
                </Text>
              </Pressable>
            ) : (
              <Pressable
                onPress={onCancel}
                style={[styles.barButton, styles.barButtonEnd]}
                accessibilityRole="button"
                accessibilityLabel={cancelLabel}
              >
                <Text style={[TextStyles.headline, { color: theme.primaryText }]} maxFontSizeMultiplier={FontScale.control}>{cancelLabel}</Text>
              </Pressable>
            )}
          </View>
          <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content} bounces={false}>
            {children}
            {footer ? <Text style={[TextStyles.footnote, styles.footer, { color: theme.textSecondary }]}>{footer}</Text> : null}
            {error ? <Text style={[TextStyles.footnote, styles.error, { color: theme.errorText }]} accessibilityRole="alert">{error}</Text> : null}
          </ScrollView>
          {actions ? <View style={[styles.actions, { borderTopColor: theme.border }]}>{actions}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill },
  sheet: {
    borderTopLeftRadius: SpacingAlias.radiusXl,
    borderTopRightRadius: SpacingAlias.radiusXl,
    paddingTop: Spacing[2],
    maxHeight: '92%',
  },
  handle: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginBottom: Spacing[1] },
  bar: { minHeight: ComponentSize.buttonSm, flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing[2] },
  barButton: { minWidth: 72, minHeight: ComponentSize.buttonSm, justifyContent: 'center', paddingHorizontal: Spacing[2] },
  barButtonEnd: { alignItems: 'flex-end' },
  title: { flex: 1, textAlign: 'center' },
  content: { paddingHorizontal: Spacing[4], paddingTop: Spacing[3], paddingBottom: Spacing[2], gap: Spacing[3] },
  scroll: { flexShrink: 1 },
  actions: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: Spacing[4], paddingTop: Spacing[3], gap: Spacing[3] },
  footer: { paddingHorizontal: Spacing[1] },
  error: { paddingHorizontal: Spacing[1] },
});
