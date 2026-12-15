import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { FontScale, TextStyles } from '../../constants/Typography';
import { Spacing, SpacingAlias } from '../../constants/Spacing';
import { useReducedMotion } from './useReducedMotion';

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastOptions {
  tone?: ToastTone;
  /** Tempo na tela em ms; erro fica mais (padrão 3000, erro 5000). */
  duration?: number;
}

interface ToastApi {
  show: (message: string, options?: ToastOptions) => void;
  dismiss: () => void;
}

const noop: ToastApi = { show: () => undefined, dismiss: () => undefined };
const ToastContext = createContext<ToastApi>(noop);

const ICON: Record<ToastTone, React.ComponentProps<typeof Feather>['name']> = {
  success: 'check-circle',
  error: 'alert-circle',
  info: 'info',
};

interface ToastState { id: number; message: string; tone: ToastTone; duration: number }

/**
 * Aviso rápido pelo topo da tela (resultado de uma ação: "Tarefa criada", "Sem conexão: salvo no aparelho").
 * Um por vez, some sozinho, é anunciado ao leitor de tela e respeita "reduzir movimento".
 * Fora do provider, `useToast` não faz nada (a tela continua funcionando).
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const counter = useRef(0);

  const dismiss = useCallback(() => setToast(null), []);
  const show = useCallback((message: string, options?: ToastOptions) => {
    const tone = options?.tone ?? 'info';
    counter.current += 1;
    setToast({ id: counter.current, message, tone, duration: options?.duration ?? (tone === 'error' ? 5000 : 3000) });
  }, []);

  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast ? <ToastView key={toast.id} toast={toast} onDone={dismiss} /> : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  return useContext(ToastContext);
}

function ToastView({ toast, onDone }: { toast: ToastState; onDone: () => void }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const progress = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const color = toast.tone === 'success' ? theme.successText : toast.tone === 'error' ? theme.errorText : theme.primaryText;

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility?.(toast.message);
    if (!reduceMotion) {
      Animated.timing(progress, { toValue: 1, duration: 220, useNativeDriver: true }).start();
    }
    const timer = setTimeout(onDone, toast.duration);
    return () => clearTimeout(timer);
  }, [toast, onDone, progress, reduceMotion]);

  return (
    <View pointerEvents="box-none" style={[styles.host, { top: insets.top + Spacing[2] }]}>
      <Animated.View
        style={{
          opacity: progress,
          transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [-16, 0] }) }],
        }}
      >
        <Pressable
          onPress={onDone}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          accessibilityLabel={toast.message}
          accessibilityHint="Toque para fechar"
          style={[styles.toast, { backgroundColor: theme.surface, borderColor: theme.border }]}
        >
          <Feather name={ICON[toast.tone]} size={20} color={color} />
          <Text style={[TextStyles.subhead, styles.text, { color: theme.text }]} maxFontSizeMultiplier={FontScale.fixedCta}>{toast.message}</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: Spacing[4], right: Spacing[4], alignItems: 'center', zIndex: 1000, elevation: 8 },
  toast: {
    minHeight: 44,
    maxWidth: 560,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing[2],
    paddingVertical: Spacing[2],
    paddingHorizontal: Spacing[4],
    borderRadius: SpacingAlias.radiusXl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  text: { flexShrink: 1 },
});
