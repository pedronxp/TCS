import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { FontScale, TextStyles } from '../../constants/Typography';
import { ComponentSize, Spacing, SpacingAlias } from '../../constants/Spacing';
import { useReducedMotion } from './useReducedMotion';

export interface OptionSheetOption {
  key: string;
  title: string;
  subtitle?: string;
  icon?: React.ComponentProps<typeof Feather>['name'];
  selected?: boolean;
  disabled?: boolean;
  /** Texto curto à direita, antes do ✓ (contagem de itens, código R1–R4). */
  meta?: string;
}

export interface OptionSheetProps {
  visible: boolean;
  title: string;
  description?: string;
  options: OptionSheetOption[];
  onSelect: (key: string) => void;
  onDismiss: () => void;
  /** Texto cinza de uma linha abaixo da lista (o que o filtro faz). */
  footer?: string;
  cancelLabel?: string;
  /**
   * Com `onConfirm`, a escolha só vale ao tocar em OK (filtros): tocar numa opção apenas marca o ✓.
   * Sem ele (padrão), tocar numa opção já chama `onSelect`, como antes.
   */
  onConfirm?: (key: string) => void;
  confirmLabel?: string;
}

/**
 * Folha de seleção da prancha: barra "Cancelar · Título · OK" e lista agrupada com ✓ à direita.
 * Usada quando um campo tem muitas opções (tema, ações de documento, filtros, nota de QE...).
 */
export function OptionSheet({
  visible,
  title,
  description,
  options,
  onSelect,
  onDismiss,
  footer,
  cancelLabel = 'Cancelar',
  onConfirm,
  confirmLabel = 'OK',
}: OptionSheetProps) {
  const { theme } = useTheme();
  const reduzirMovimento = useReducedMotion();
  const insets = useSafeAreaInsets();
  const initial = options.find(option => option.selected)?.key ?? null;
  const [pending, setPending] = useState<string | null>(initial);
  useEffect(() => { if (visible) setPending(initial); }, [visible, initial]);
  const confirming = Boolean(onConfirm);

  return (
    <Modal visible={visible} transparent animationType={reduzirMovimento ? 'fade' : 'slide'} onRequestClose={onDismiss}>
      <View style={styles.root}>
        <Pressable
          style={[styles.backdrop, { backgroundColor: theme.overlay }]}
          onPress={onDismiss}
          accessibilityLabel="Fechar seleção"
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: theme.background,
              paddingBottom: Math.max(insets.bottom, Spacing[4]),
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: theme.border }]} />
          <View style={styles.bar}>
            <Pressable onPress={onDismiss} style={styles.barButton} accessibilityRole="button" accessibilityLabel={cancelLabel}>
              <Text style={[TextStyles.body, { color: theme.primaryText }]} maxFontSizeMultiplier={FontScale.control}>{cancelLabel}</Text>
            </Pressable>
            <Text style={[TextStyles.headline, styles.title, { color: theme.text }]} accessibilityRole="header" numberOfLines={1}>{title}</Text>
            {confirming ? (
              <Pressable
                onPress={() => { if (pending) onConfirm?.(pending); }}
                disabled={!pending}
                style={[styles.barButton, styles.barButtonEnd]}
                accessibilityRole="button"
                accessibilityLabel={confirmLabel}
                accessibilityState={{ disabled: !pending }}
              >
                <Text style={[TextStyles.headline, { color: pending ? theme.primaryText : theme.textTertiary }]} maxFontSizeMultiplier={FontScale.control}>{confirmLabel}</Text>
              </Pressable>
            ) : (
              <View style={styles.barButton} />
            )}
          </View>
          {description ? (
            <Text style={[TextStyles.footnote, styles.description, { color: theme.textSecondary }]}>{description}</Text>
          ) : null}

          <ScrollView
            style={styles.optionsScroll}
            bounces={false}
            showsVerticalScrollIndicator={false}
          >
            <View style={[styles.group, { backgroundColor: theme.surface }]}>
              {options.map((option, index) => {
                const selected = confirming ? pending === option.key : option.selected === true;
                return (
                  <Pressable
                    key={option.key}
                    accessibilityRole="button"
                    accessibilityState={{ selected, disabled: option.disabled }}
                    disabled={option.disabled}
                    onPress={() => { if (confirming) setPending(option.key); else onSelect(option.key); }}
                    style={({ pressed }) => [
                      styles.option,
                      index > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.divider } : null,
                      { opacity: option.disabled ? 0.5 : 1 },
                      pressed && { backgroundColor: theme.secondary },
                    ]}
                  >
                    {option.icon ? (
                      <View style={[styles.optionIcon, { backgroundColor: selected ? theme.primaryLight : theme.iconBackground }]}>
                        <Feather name={option.icon} size={17} color={selected ? theme.primary : theme.textSecondary} />
                      </View>
                    ) : null}
                    <View style={styles.optionCopy}>
                      <Text style={[TextStyles.body, { color: theme.text }]} maxFontSizeMultiplier={FontScale.fixedCta}>{option.title}</Text>
                      {option.subtitle ? (
                        <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>{option.subtitle}</Text>
                      ) : null}
                    </View>
                    {option.meta ? <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>{option.meta}</Text> : null}
                    <View style={styles.check}>
                      {selected ? <Feather name="check" size={20} color={theme.primary} /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
            {footer ? <Text style={[TextStyles.footnote, styles.footer, { color: theme.textSecondary }]}>{footer}</Text> : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill },
  sheet: {
    borderTopLeftRadius: SpacingAlias.radiusXl,
    borderTopRightRadius: SpacingAlias.radiusXl,
    paddingHorizontal: Spacing[4],
    paddingTop: Spacing[2],
    maxHeight: '82%',
  },
  handle: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginBottom: Spacing[1] },
  bar: { minHeight: ComponentSize.buttonSm, flexDirection: 'row', alignItems: 'center' },
  barButton: { minWidth: 72, minHeight: ComponentSize.buttonSm, justifyContent: 'center' },
  barButtonEnd: { alignItems: 'flex-end' },
  title: { flex: 1, textAlign: 'center' },
  description: { marginTop: Spacing[1], textAlign: 'center' },
  optionsScroll: { marginTop: Spacing[3], flexGrow: 0 },
  group: { borderRadius: SpacingAlias.radiusLg, overflow: 'hidden' },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing[3],
    paddingVertical: Spacing[2],
    paddingHorizontal: Spacing[4],
    minHeight: 52,
  },
  optionIcon: {
    width: 32,
    height: 32,
    borderRadius: SpacingAlias.radiusMd,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionCopy: { flex: 1, minWidth: 0 },
  check: { width: 22, alignItems: 'center' },
  footer: { marginTop: Spacing[2], paddingHorizontal: Spacing[2] },
});
