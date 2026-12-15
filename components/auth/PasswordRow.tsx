import React, { forwardRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { TextStyles } from '../../constants/Typography';
import { ComponentSize, HitSlop, Spacing } from '../../constants/Spacing';

export interface PasswordRowProps extends Omit<TextInputProps, 'secureTextEntry' | 'style'> {
  label: string;
  /** Mostra o olho para exibir a senha (padrão: sim). */
  revealable?: boolean;
}

/**
 * Linha de senha no grupo estilo Ajustes (rótulo à esquerda, campo à direita, olho no fim), usada no
 * Login, no Cadastro e na Nova senha no lugar dos três campos copiados à mão.
 */
export const PasswordRow = forwardRef<React.ComponentRef<typeof TextInput>, PasswordRowProps>(function PasswordRow(
  { label, revealable = true, ...inputProps },
  ref,
) {
  const { theme } = useTheme();
  const [visible, setVisible] = useState(false);
  return (
    <View style={styles.row}>
      <Text style={[TextStyles.body, styles.label, { color: theme.text }]} maxFontSizeMultiplier={1.3}>{label}</Text>
      <TextInput
        ref={ref}
        accessibilityLabel={inputProps.accessibilityLabel ?? label}
        placeholderTextColor={theme.muted}
        autoCapitalize="none"
        autoCorrect={false}
        {...inputProps}
        secureTextEntry={!visible}
        style={[TextStyles.body, styles.input, { color: theme.text }]}
      />
      {revealable ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={visible ? `Ocultar ${label.toLowerCase()}` : `Mostrar ${label.toLowerCase()}`}
          hitSlop={HitSlop}
          onPress={() => setVisible((value) => !value)}
          style={styles.eye}
        >
          <Feather name={visible ? 'eye-off' : 'eye'} size={20} color={theme.textSecondary} />
        </Pressable>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { minHeight: ComponentSize.input, flexDirection: 'row', alignItems: 'center', gap: Spacing[2], paddingLeft: Spacing[4], paddingRight: Spacing[2] },
  label: { width: 88 },
  input: { flex: 1, minWidth: 0, minHeight: ComponentSize.buttonSm, paddingVertical: 0 },
  eye: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
});

/** Requisitos da senha (prancha Entrada-Nova-senha): 8 ou mais, letras e números, as duas conferem. */
export function PasswordChecklist({ password, confirm }: { password: string; confirm: string }) {
  const { theme } = useTheme();
  const items = [
    { label: '8 caracteres ou mais', ok: password.length >= 8 },
    { label: 'Letras e números', ok: /[a-zA-Z]/.test(password) && /\d/.test(password) },
    { label: 'As duas senhas conferem', ok: password.length > 0 && password === confirm },
  ];
  return (
    <View style={checklist.wrap} accessibilityRole="summary">
      {items.map((item) => (
        <View key={item.label} style={checklist.item} accessibilityLabel={`${item.label}: ${item.ok ? 'atendido' : 'pendente'}`}>
          <View style={[checklist.dot, { backgroundColor: item.ok ? theme.success : theme.border }]} />
          <Text style={[TextStyles.footnote, { color: item.ok ? theme.successText : theme.textSecondary }]}>{item.label}</Text>
        </View>
      ))}
    </View>
  );
}

const checklist = StyleSheet.create({
  wrap: { paddingHorizontal: Spacing[5], gap: Spacing[1] },
  item: { flexDirection: 'row', alignItems: 'center', gap: Spacing[2] },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
