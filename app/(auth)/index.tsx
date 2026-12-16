import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RISK_COLORS, TCSMark } from '../../components/brand';
import { OpeningHeroBackdrop, OpeningHillside } from '../../components/brand/AuthBackdrop';
import { useConnectivity } from '../../context/ConnectivityContext';
import { FontScale, FontWeight, TabularNums, TextStyles } from '../../constants/Typography';
import { HitSlop, Spacing } from '../../constants/Spacing';

type FeatherName = React.ComponentProps<typeof Feather>['name'];

// A abertura é sempre azul-escura (prancha Entrada-Abertura), no tema claro e no escuro.
const ON_HERO = '#FFFFFF';
const ON_HERO_SOFT = 'rgba(255,255,255,0.78)';
const HERO_BASE = '#08245A';
const ENTER_TEXT = '#0B5CD5';

const BADGES: Array<{ icon: FeatherName; label: string }> = [
  { icon: 'wifi-off', label: 'Funciona sem sinal' },
  { icon: 'alert-triangle', label: 'Risco R1–R4' },
  { icon: 'edit-3', label: 'Laudo com ciência' },
];

/** Links de apoio: texto simples e mais claro, para não disputar com "Entrar" e "Criar conta". */
function HeroLink({ label, onPress, minor = false }: { label: string; onPress: () => void; minor?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={HitSlop}
      onPress={onPress}
      style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]}
    >
      <Text style={minor ? styles.linkMinor : styles.linkText} maxFontSizeMultiplier={FontScale.control}>{label}</Text>
    </Pressable>
  );
}

export default function WelcomeScreen() {
  const { isConnected, isOnlineReal } = useConnectivity();
  const insets = useSafeAreaInsets();
  const version = Constants.expoConfig?.version ?? '1.0.0';
  const connection = !isConnected
    ? { label: 'Modo offline', icon: 'wifi-off' as const }
    : isOnlineReal
      ? { label: 'Conexão disponível', icon: 'wifi' as const }
      : { label: 'Conexão limitada', icon: 'alert-circle' as const };

  return (
    <View style={[styles.root, { backgroundColor: HERO_BASE }]}>
      <StatusBar style="light" />
      <OpeningHeroBackdrop />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + Spacing[2], paddingBottom: Math.max(insets.bottom, Spacing[4]) }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Situação da conexão e versão: do app, discretas no topo (a prancha não tem). */}
        <View style={styles.topRow}>
          <View style={styles.connection} accessibilityRole="text" accessibilityLabel={`Situação da conexão: ${connection.label}`}>
            <Feather name={connection.icon} size={13} color={ON_HERO_SOFT} />
            <Text style={styles.topText} maxFontSizeMultiplier={FontScale.control}>{connection.label}</Text>
          </View>
          <Text style={[styles.topText, TabularNums]} accessibilityLabel={`Versão ${version}`}>v{version}</Text>
        </View>

        <View style={styles.hero}>
          <View style={styles.markTile}>
            <TCSMark size={68} />
          </View>
          <Text allowFontScaling={false} style={styles.wordmark} accessibilityRole="header">TCS</Text>
          <Text style={styles.product}>Relatório de Risco{'\n'}para a Defesa Civil</Text>
          <View style={styles.riskBar} accessibilityLabel="Classificação de risco R1 a R4">
            {RISK_COLORS.map((color) => <View key={color} style={[styles.riskSegment, { backgroundColor: color }]} />)}
          </View>
          <View style={styles.badges}>
            {BADGES.map((badge) => (
              <View key={badge.label} style={styles.badge}>
                <Feather name={badge.icon} size={14} color={ON_HERO} />
                <Text style={styles.badgeText} maxFontSizeMultiplier={FontScale.control}>{badge.label}</Text>
              </View>
            ))}
          </View>
        </View>

        <View>
          <OpeningHillside />
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/(auth)/login')}
              style={({ pressed }) => [styles.button, styles.enter, pressed && styles.pressed]}
            >
              <Text style={[styles.buttonText, { color: ENTER_TEXT }]} maxFontSizeMultiplier={FontScale.control}>Entrar</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/(auth)/register')}
              style={({ pressed }) => [styles.button, styles.create, pressed && styles.pressed]}
            >
              <Text style={[styles.buttonText, { color: ON_HERO }]} maxFontSizeMultiplier={FontScale.control}>Criar conta</Text>
            </Pressable>
            <View style={styles.linkBlock}>
              <View style={styles.links}>
                <HeroLink label="Experimentar sem conta" onPress={() => router.push('/(auth)/preview')} />
                <HeroLink label="Conhecer o TCS" onPress={() => router.push('/onboarding')} />
              </View>
              {/* Acessos públicos que o app já tem e a prancha não mostra: ficam, menores. */}
              <View style={styles.links}>
                <HeroLink minor label="Sala de treinamento" onPress={() => router.push('/(auth)/treinamento')} />
                <HeroLink minor label="Conhecer planos" onPress={() => router.push('/(auth)/planos')} />
              </View>
            </View>
            <View style={styles.note}>
              <Feather name="shield" size={12} color={ON_HERO_SOFT} />
              <Text style={styles.noteText}>Acesso protegido por perfil e organização</Text>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden' },
  content: { flexGrow: 1, justifyContent: 'space-between' },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing[5], minHeight: 32 },
  connection: { flexDirection: 'row', alignItems: 'center', gap: Spacing[1] + 2 },
  topText: { ...TextStyles.footnote, color: ON_HERO_SOFT },
  hero: { alignItems: 'center', paddingHorizontal: Spacing[5], paddingTop: Spacing[3], paddingBottom: Spacing[2], gap: Spacing[3] },
  markTile: { width: 96, height: 96, borderRadius: 24, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginBottom: Spacing[1] },
  wordmark: { fontSize: 44, lineHeight: 48, fontWeight: FontWeight.extrabold, letterSpacing: -1.5, color: ON_HERO },
  product: { ...TextStyles.title3, fontWeight: FontWeight.semibold, color: 'rgba(255,255,255,0.88)', textAlign: 'center' },
  riskBar: { flexDirection: 'row', gap: 4, marginTop: Spacing[1] },
  riskSegment: { width: 30, height: 4, borderRadius: 2 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Spacing[2], marginTop: Spacing[3], maxWidth: 340 },
  badge: {
    minHeight: 28, borderRadius: 14, paddingHorizontal: 11, flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.25)',
  },
  badgeText: { ...TextStyles.footnote, fontWeight: FontWeight.semibold, color: ON_HERO },
  actions: { backgroundColor: HERO_BASE, paddingHorizontal: Spacing[4], paddingTop: Spacing[3], gap: Spacing[3], width: '100%', maxWidth: 560, alignSelf: 'center' },
  button: { minHeight: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing[4] },
  enter: { backgroundColor: '#FFFFFF' },
  create: { backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.35)' },
  pressed: { opacity: 0.82 },
  buttonText: { ...TextStyles.headline },
  links: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', columnGap: Spacing[5] },
  linkBlock: { marginTop: Spacing[1] },
  link: { minHeight: 36, justifyContent: 'center' },
  linkText: { ...TextStyles.subhead, color: ON_HERO_SOFT },
  linkMinor: { ...TextStyles.footnote, color: ON_HERO_SOFT },
  note: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing[1] + 2 },
  noteText: { ...TextStyles.caption, color: ON_HERO_SOFT },
});
