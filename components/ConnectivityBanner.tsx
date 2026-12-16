import React, { useEffect, useRef, useState } from 'react';
import { Text, StyleSheet, Animated, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { usePathname } from 'expo-router';
import { useConnectivity } from '../context/ConnectivityContext';
import { useTheme } from '../context/ThemeContext';

const STRIP_HEIGHT = 34;
const ANIM_DURATION = 280;

export function ConnectivityBanner() {
  const { theme } = useTheme();
  // isConnected = NetInfo (instantâneo), sem delay de HTTP check
  const { isConnected } = useConnectivity();
  const insets = useSafeAreaInsets();
  // O Início já mostra "Sem conexão" e a fila de envio; a pílula repetiria a mensagem.
  const pathname = usePathname();
  const noInicio = pathname === '/dashboard' || pathname === '/(panel)/dashboard';

  // Posição acima da barra de navegação
  const bottomOffset = insets.bottom + 72;
  const translateY = useRef(new Animated.Value(STRIP_HEIGHT + 10)).current;
  const [bannerState, setBannerState] = useState<'offline' | 'restored' | 'hidden'>('hidden');
  const prevConnected = useRef<boolean | null>(null); // null = ainda não inicializado
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showBanner = (state: 'offline' | 'restored') => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    setBannerState(state);
    Animated.spring(translateY, {
      toValue: 0,
      useNativeDriver: true,
      bounciness: 4,
      speed: 14,
    }).start();
  };

  const hideBanner = () => {
    Animated.timing(translateY, {
      toValue: STRIP_HEIGHT + 10,
      duration: ANIM_DURATION,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setBannerState('hidden');
    });
  };

  useEffect(() => {
    const wasConnected = prevConnected.current;
    prevConnected.current = isConnected;

    if (!isConnected) {
      // Mostra offline sempre que desconectado (inclusive no boot do app)
      showBanner('offline');
    } else if (isConnected && wasConnected === false) {
      // Só mostra "restaurado" se antes estava offline (não na inicialização)
      showBanner('restored');
      hideTimer.current = setTimeout(() => hideBanner(), 2500);
    }

    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [isConnected]);

  if (bannerState === 'hidden') return null;

  const isOffline = bannerState === 'offline';
  if (isOffline && noInicio) return null;

  const tint = isOffline ? theme.warningText : theme.successText;

  return (
    <Animated.View
      style={[
        styles.strip,
        {
          bottom: bottomOffset,
          // Fundo suave com tinta AA: texto branco sobre o âmbar cheio não passava de 2:1.
          backgroundColor: isOffline ? theme.warningLight : theme.successLight,
          borderColor: isOffline ? theme.warning : theme.success,
          transform: [{ translateY }],
        },
      ]}
      pointerEvents="none"
    >
      <Feather name={isOffline ? 'wifi-off' : 'wifi'} size={12} color={tint} />
      <Text style={[styles.text, { color: tint }]}>
        {isOffline ? 'Modo offline · dados locais' : 'Conexão restaurada'}
      </Text>
      {isOffline && (
        <View style={[styles.dot, { backgroundColor: tint }]} />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  strip: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 22,
    height: STRIP_HEIGHT,
    zIndex: 9999,
    // Sem sombra preta fora dos tokens: a pílula se destaca pelo contorno fino do tema (claro e escuro).
    borderWidth: StyleSheet.hairlineWidth,
  },
  text: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
