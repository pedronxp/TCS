import React, { forwardRef, useState } from 'react';
import {
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { FontSize, FontWeight, TextStyles } from '../../constants/Typography';
import { ComponentSize, Spacing, SpacingAlias } from '../../constants/Spacing';

export interface FormFieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  error?: string;
  helperText?: string;
  required?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  /**
   * `stacked` (padrão): rótulo acima e campo com borda, como sempre foi.
   * `settings`: linha de grupo estilo Ajustes (rótulo à esquerda, valor à direita, sem borda individual,
   * sem asterisco: obrigatório vira "Obrigatório" em vermelho). Coloque dentro de um `InsetGroup`.
   */
  variant?: 'stacked' | 'settings';
  /** Só `settings`: alinhamento do valor. Padrão `end` (direita); `start` alinha na coluna à esquerda, como nas pranchas de formulário. */
  valueAlign?: 'start' | 'end';
  /** Só `settings`: campo obrigatório vazio mostra o texto de apoio em cinza (o vermelho fica para o erro). */
  quietPlaceholder?: boolean;
  /** Só `settings`: conteúdo à direita da linha (ex.: ação "Buscar"). */
  trailing?: React.ReactNode;
}

export const FormField = forwardRef<React.ComponentRef<typeof TextInput>, FormFieldProps>(function FormField({
  label,
  error,
  helperText,
  required = false,
  containerStyle,
  inputStyle,
  variant = 'stacked',
  valueAlign = 'end',
  quietPlaceholder = false,
  trailing,
  onFocus,
  onBlur,
  editable = true,
  ...inputProps
}, ref) {
  const { theme } = useTheme();
  const [focused, setFocused] = useState(false);
  const helperId = `${inputProps.testID ?? label}-support`;

  if (variant === 'settings') {
    const empty = required && !inputProps.value;
    return (
      <View style={containerStyle}>
        <View style={styles.settingsRow}>
          <Text style={[TextStyles.body, styles.settingsLabel, { color: theme.text }]} maxFontSizeMultiplier={1.3}>{label}</Text>
          <TextInput
            ref={ref}
            {...inputProps}
            editable={editable}
            onFocus={(event) => { setFocused(true); onFocus?.(event); }}
            onBlur={(event) => { setFocused(false); onBlur?.(event); }}
            placeholder={inputProps.placeholder ?? (empty ? 'Obrigatório' : undefined)}
            placeholderTextColor={empty && !quietPlaceholder ? theme.errorText : theme.muted}
            accessibilityLabel={inputProps.accessibilityLabel ?? label}
            accessibilityHint={error ?? helperText}
            accessibilityState={{ disabled: !editable }}
            style={[
              TextStyles.body,
              styles.settingsInput,
              { color: theme.text, opacity: editable ? 1 : theme.disabledOpacity },
              focused && { color: theme.primaryText },
              valueAlign === 'start' && { textAlign: 'left' },
              inputStyle,
            ]}
          />
          {trailing}
        </View>
        {error || helperText ? (
          <Text nativeID={helperId} style={[styles.settingsSupport, { color: error ? theme.errorText : theme.textSecondary }]}>
            {error ?? helperText}
          </Text>
        ) : null}
      </View>
    );
  }

  return (
    <View style={[styles.container, containerStyle]}>
      <Text style={[styles.label, { color: theme.text }]}>
        {label}{required ? <Text style={{ color: theme.error }}> *</Text> : null}
      </Text>
      <TextInput
        ref={ref}
        {...inputProps}
        editable={editable}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        placeholderTextColor={theme.muted}
        accessibilityLabel={inputProps.accessibilityLabel ?? label}
        accessibilityHint={error ?? helperText}
        accessibilityState={{ disabled: !editable }}
        style={[
          styles.input,
          {
            color: theme.text,
            backgroundColor: editable ? theme.surface : theme.mutedBackground,
            borderColor: error ? theme.error : focused ? theme.primary : theme.border,
            opacity: editable ? 1 : theme.disabledOpacity,
          },
          inputProps.multiline && styles.multiline,
          inputStyle,
        ]}
      />
      {error || helperText ? (
        <Text
          nativeID={helperId}
          style={[styles.support, { color: error ? theme.error : theme.textSecondary }]}
        >
          {error ?? helperText}
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  container: { gap: Spacing[2] },
  label: { ...TextStyles.subhead, fontWeight: FontWeight.semibold },
  input: {
    minHeight: ComponentSize.input,
    borderWidth: 1,
    borderRadius: SpacingAlias.radiusMd,
    paddingHorizontal: SpacingAlias.inputPadding,
    paddingVertical: Spacing[2],
    fontSize: FontSize.base,
  },
  multiline: { minHeight: 112, textAlignVertical: 'top' },
  settingsRow: { minHeight: ComponentSize.input, flexDirection: 'row', alignItems: 'center', gap: Spacing[2], paddingHorizontal: Spacing[4] },
  settingsLabel: { width: 112 },
  settingsInput: { flex: 1, minWidth: 0, minHeight: ComponentSize.buttonSm, paddingVertical: 0, textAlign: 'right' },
  settingsSupport: { ...TextStyles.footnote, paddingHorizontal: Spacing[4], paddingBottom: Spacing[2] },
  support: { ...TextStyles.footnote },
});
