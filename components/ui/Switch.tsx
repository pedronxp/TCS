import React from 'react';
import { Switch as RNSwitch, type SwitchProps } from 'react-native';
import { useTheme } from '../../context/ThemeContext';

/**
 * Interruptor padrão do app (aceites e opções ligar/desligar): verde quando ligado, cinza do tema quando
 * desligado, com o nome acessível sempre exigido. O controle nativo já tem alvo de toque confortável.
 */
export interface AppSwitchProps extends Omit<SwitchProps, 'trackColor' | 'thumbColor' | 'accessibilityLabel'> {
  /** Nome lido pelo leitor de tela (obrigatório: o interruptor não tem texto próprio). */
  accessibilityLabel: string;
}

export function Switch({ accessibilityLabel, value, disabled, ...rest }: AppSwitchProps) {
  const { theme } = useTheme();
  return (
    <RNSwitch
      {...rest}
      value={value}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: Boolean(value), disabled: Boolean(disabled) }}
      trackColor={{ true: theme.success, false: theme.border }}
      thumbColor="#FFFFFF"
      ios_backgroundColor={theme.border}
      style={[rest.style, disabled ? { opacity: theme.disabledOpacity ?? 0.5 } : null]}
    />
  );
}
