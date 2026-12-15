import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { FontScale, TextStyles } from '../../constants/Typography';
import { Spacing, SpacingAlias } from '../../constants/Spacing';
import { useReducedMotion } from './useReducedMotion';

export interface ActionMenuItem {
  key: string;
  label: string;
  icon?: React.ComponentProps<typeof Feather>['name'];
  /** Ação que apaga ou desfaz algo: vermelha. Quem chama deve pedir confirmação depois (ConfirmSheet). */
  destructive?: boolean;
  disabled?: boolean;
  onPress: () => void;
}

export interface ActionMenuProps {
  visible: boolean;
  title?: string;
  message?: string;
  actions: ActionMenuItem[];
  onDismiss: () => void;
  cancelLabel?: string;
}

/**
 * Menu "⋯" da prancha, como folha de ações: grupo de linhas de 52 pt e um Cancelar separado.
 * Escolher uma ação fecha o menu e depois executa a ação. Exclusão exposta na lista passa a viver aqui.
 */
export function ActionMenu({ visible, title, message, actions, onDismiss, cancelLabel = 'Cancelar' }: ActionMenuProps) {
  const { theme } = useTheme();
  const reduceMotion = useReducedMotion();
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={visible} transparent animationType={reduceMotion ? 'fade' : 'slide'} onRequestClose={onDismiss}>
      <View style={styles.root}>
        <Pressable style={[styles.backdrop, { backgroundColor: theme.overlay }]} onPress={onDismiss} accessibilityLabel="Fechar menu" />
        <View accessibilityViewIsModal style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, Spacing[3]) }]}>
          <View style={[styles.group, { backgroundColor: theme.surface }]}>
            {title || message ? (
              <View style={[styles.head, { borderBottomColor: theme.divider }]}>
                {title ? <Text style={[TextStyles.footnote, styles.headText, { color: theme.textSecondary, fontWeight: '600' }]}>{title}</Text> : null}
                {message ? <Text style={[TextStyles.footnote, styles.headText, { color: theme.textSecondary }]}>{message}</Text> : null}
              </View>
            ) : null}
            {actions.map((action, index) => {
              const color = action.destructive ? theme.errorText : theme.primaryText;
              return (
                <Pressable
                  key={action.key}
                  disabled={action.disabled}
                  onPress={() => { onDismiss(); action.onPress(); }}
                  accessibilityRole="button"
                  accessibilityLabel={action.label}
                  accessibilityState={{ disabled: action.disabled }}
                  style={({ pressed }) => [
                    styles.row,
                    index > 0 || title || message ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.divider } : null,
                    pressed && { backgroundColor: theme.secondary },
                    action.disabled && { opacity: 0.4 },
                  ]}
                >
                  {action.icon ? <Feather name={action.icon} size={20} color={color} /> : null}
                  <Text style={[TextStyles.body, { color }]} maxFontSizeMultiplier={FontScale.control}>{action.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <Pressable
            onPress={onDismiss}
            accessibilityRole="button"
            accessibilityLabel={cancelLabel}
            style={({ pressed }) => [styles.cancel, { backgroundColor: theme.surface }, pressed && { backgroundColor: theme.secondary }]}
          >
            <Text style={[TextStyles.headline, { color: theme.primaryText }]} maxFontSizeMultiplier={FontScale.control}>{cancelLabel}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill },
  wrap: { paddingHorizontal: Spacing[2], gap: Spacing[2] },
  group: { borderRadius: SpacingAlias.radiusXl, overflow: 'hidden' },
  head: { paddingVertical: Spacing[3], paddingHorizontal: Spacing[4], gap: 2, alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  headText: { textAlign: 'center' },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing[2], paddingHorizontal: Spacing[4] },
  cancel: { minHeight: 52, borderRadius: SpacingAlias.radiusXl, alignItems: 'center', justifyContent: 'center' },
});
