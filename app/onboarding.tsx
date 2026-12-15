import React, { useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, IconTile, InsetGroup, InsetRow, RiskBadge, RISK_LABELS } from '../components/ui';
import type { IconTileProps, RiskCode } from '../components/ui';
import { ProductIdentity, RiskBar } from '../components/brand';
import { useTheme } from '../context/ThemeContext';
import { FontScale, TextStyles } from '../constants/Typography';
import { HitSlop, Spacing, SpacingAlias } from '../constants/Spacing';

interface Tile {
  /** Ícone em quadrado colorido (estilo Ajustes) ou, no slide de risco, o código R1–R4. */
  icon?: IconTileProps['icon'];
  color?: NonNullable<IconTileProps['color']>;
  risk?: RiskCode;
  title?: string;
  caption: string;
}

interface SlideData {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  hero?: boolean;
  tiles: Tile[];
}

const SLIDES: SlideData[] = [
  {
    id: 'welcome',
    eyebrow: 'Bem-vindo ao TCS',
    title: 'A operação de campo, organizada.',
    description: 'Uma experiência única para vistoria, classificação de risco e gestão técnica.',
    hero: true,
    tiles: [
      { icon: 'clipboard', color: 'blue', title: 'Vistoria', caption: 'Fluxo técnico guiado' },
      { icon: 'map-pin', color: 'teal', title: 'GPS', caption: 'Localização confiável' },
      { icon: 'file-text', color: 'indigo', title: 'Laudo', caption: 'PDF em campo' },
    ],
  },
  {
    id: 'field',
    eyebrow: 'Trabalho em campo',
    title: 'Registre com contexto, mesmo offline.',
    description: 'O TCS mantém a vistoria disponível e organiza cada evidência até a sincronização.',
    tiles: [
      { icon: 'wifi-off', color: 'gray', title: 'Modo offline', caption: 'Continue trabalhando sem sinal' },
      { icon: 'camera', color: 'blue', title: 'Evidências', caption: 'Fotos vinculadas' },
      { icon: 'navigation', color: 'teal', title: 'Território', caption: 'GPS e endereço' },
      { icon: 'refresh-cw', color: 'indigo', title: 'Sincronização', caption: 'Retomada automática' },
    ],
  },
  {
    id: 'risk',
    eyebrow: 'Decisão técnica',
    title: 'Risco legível em cada etapa.',
    description: 'Classificação R1 a R4 com rótulo, cor semântica e histórico para auditoria.',
    tiles: [
      { risk: 'R1', caption: 'Acompanhamento' },
      { risk: 'R2', caption: 'Atenção técnica' },
      { risk: 'R3', caption: 'Ação prioritária' },
      { risk: 'R4', caption: 'Resposta imediata' },
    ],
  },
  {
    id: 'profiles',
    eyebrow: 'Uma plataforma, vários perfis',
    title: 'Cada equipe vê o que precisa.',
    description: 'Módulos e ações são adaptados ao papel e ao contexto da conta.',
    tiles: [
      { icon: 'user', color: 'blue', title: 'Agente', caption: 'Campo e laudos' },
      { icon: 'users', color: 'indigo', title: 'Supervisor', caption: 'Equipe e agenda' },
      { icon: 'shield', color: 'teal', title: 'Municipal', caption: 'Gestão e auditoria' },
      { icon: 'activity', color: 'graphite', title: 'Gestão TCS', caption: 'Visão da operação' },
    ],
  },
];

export default function OnboardingScreen() {
  const { theme, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [current, setCurrent] = useState(0);
  const listRef = useRef<FlatList<SlideData>>(null);
  const isLast = current === SLIDES.length - 1;

  const complete = async () => {
    await AsyncStorage.setItem('@onboarding_done', '1');
    router.replace('/(auth)');
  };

  const next = () => {
    if (isLast) {
      complete();
      return;
    }
    const target = current + 1;
    listRef.current?.scrollToIndex({ index: target, animated: true });
    setCurrent(target);
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <View style={styles.topBar}>
        <View style={[styles.stepChip, { backgroundColor: theme.primarySubtle }]}>
          <Text
            style={[styles.stepText, { color: theme.primaryText }]}
            maxFontSizeMultiplier={FontScale.control}
            accessibilityLabel={`Passo ${current + 1} de ${SLIDES.length}`}
          >
            {current + 1} de {SLIDES.length}
          </Text>
        </View>
        {!isLast ? (
          <Pressable onPress={complete} hitSlop={HitSlop} accessibilityRole="button" style={styles.skipButton}>
            <Text style={[styles.skipText, { color: theme.primaryText }]}>Pular apresentação</Text>
          </Pressable>
        ) : <View />}
      </View>

      <FlatList
        ref={listRef}
        data={SLIDES}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={item => item.id}
        onMomentumScrollEnd={({ nativeEvent }) => setCurrent(Math.round(nativeEvent.contentOffset.x / width))}
        renderItem={({ item }) => (
          <View style={[styles.slide, { width }]}>
            <View style={styles.copy}>
              {item.hero ? <ProductIdentity variant="compact" /> : null}
              <Text style={[styles.eyebrow, { color: theme.primaryText }]}>{item.eyebrow}</Text>
              <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>{item.title}</Text>
              <Text style={[styles.description, { color: theme.textSecondary }]}>{item.description}</Text>
              {item.id === 'risk' ? <RiskBar labelled width={240} /> : null}
            </View>

            <InsetGroup separatorInset={58} style={styles.group}>
              {item.tiles.map(tile => (
                <InsetRow
                  key={`${item.id}-${tile.risk ?? tile.title}`}
                  title={tile.risk ? `${tile.risk} · ${RISK_LABELS[tile.risk]}` : tile.title ?? ''}
                  subtitle={tile.caption}
                  leading={tile.risk
                    ? <RiskBadge code={tile.risk} size={30} />
                    : <IconTile icon={tile.icon ?? 'circle'} color={tile.color} />}
                />
              ))}
            </InsetGroup>
          </View>
        )}
      />

      {/* bottomBar é absolute: o padding do SafeAreaView NÃO protege esse bloco.
          Por isso o inset inferior é aplicado aqui explicitamente. */}
      <View style={[styles.bottomBar, { backgroundColor: theme.background, paddingBottom: Math.max(insets.bottom, Spacing[5]) }]}>
        <View style={styles.progressRow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {SLIDES.map((slide, index) => (
            <View
              key={slide.id}
              style={[
                styles.progressSegment,
                { backgroundColor: index <= current ? theme.primary : theme.border },
              ]}
            />
          ))}
        </View>
        <Button
          variant="primary"
          size="lg"
          fullWidth
          onPress={next}
        >
          {isLast ? 'Entrar no TCS' : 'Continuar'}
        </Button>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  topBar: { minHeight: 52, paddingHorizontal: Spacing[5], flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stepChip: { minHeight: 28, borderRadius: SpacingAlias.radiusFull, paddingHorizontal: Spacing[3], justifyContent: 'center' },
  stepText: { ...TextStyles.footnote, fontWeight: '600' },
  skipButton: { minHeight: 44, justifyContent: 'center' },
  skipText: { ...TextStyles.body },
  slide: { paddingHorizontal: Spacing[5], paddingTop: Spacing[5], paddingBottom: 150, gap: Spacing[6] },
  copy: { gap: Spacing[2], alignItems: 'flex-start' },
  eyebrow: { ...TextStyles.subhead, fontWeight: '600' },
  title: { ...TextStyles.title1 },
  description: { ...TextStyles.body, maxWidth: 360 },
  group: { marginHorizontal: 0 },
  bottomBar: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: Spacing[5], paddingTop: Spacing[4], gap: Spacing[4] },
  progressRow: { flexDirection: 'row', gap: Spacing[2] },
  progressSegment: { flex: 1, height: 4, borderRadius: SpacingAlias.radiusFull },
});
