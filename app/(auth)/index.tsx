import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OpeningBackground, ProductIdentity, RiskBar } from '../../components/brand';
import { Button, IconTile, InsetGroup, InsetRow } from '../../components/ui';
import { useConnectivity } from '../../context/ConnectivityContext';
import { useTheme } from '../../context/ThemeContext';
import { FontScale, TabularNums, TextStyles } from '../../constants/Typography';
import { Spacing, SpacingAlias } from '../../constants/Spacing';

export default function WelcomeScreen() {
  const { theme, isDark } = useTheme();
  const { isConnected, isOnlineReal } = useConnectivity();
  const insets = useSafeAreaInsets();
  const connection = !isConnected
    ? { label: 'Modo offline', color: theme.warningText, icon: 'wifi-off' as const }
    : isOnlineReal
      ? { label: 'Conexão disponível', color: theme.successText, icon: 'wifi' as const }
      : { label: 'Conexão limitada', color: theme.warningText, icon: 'alert-circle' as const };

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {/* Arte de marca vinda de components/brand (linhas de grade em theme.border), sem cor literal. */}
      <OpeningBackground />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + Spacing[3], paddingBottom: Math.max(insets.bottom, Spacing[5]) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.topRow}>
          <View
            style={[styles.connectionChip, { backgroundColor: theme.surface }]}
            accessibilityRole="text"
            accessibilityLabel={`Situação da conexão: ${connection.label}`}
          >
            <Feather name={connection.icon} size={14} color={connection.color} />
            <Text style={[styles.connectionText, { color: theme.text }]} maxFontSizeMultiplier={FontScale.control}>
              {connection.label}
            </Text>
          </View>
          <Text
            style={[styles.version, TabularNums, { color: theme.textSecondary }]}
            accessibilityLabel={`Versão ${Constants.expoConfig?.version ?? '1.0.0'}`}
          >
            v{Constants.expoConfig?.version ?? '1.0.0'}
          </Text>
        </View>

        <View style={styles.hero}>
          <ProductIdentity variant="hero" />
          <RiskBar labelled width={236} />
          <Text style={[styles.heroCopy, { color: theme.textSecondary }]}>Vistorias técnicas e gestão de risco em um só lugar.</Text>
        </View>

        <View style={styles.actions}>
          <Button
            variant="primary"
            size="lg"
            fullWidth
            onPress={() => router.push('/(auth)/login')}
            iconRight={<Feather name="arrow-right" size={19} color={theme.onPrimary} />}
          >
            Acessar sistema
          </Button>

          <InsetGroup separatorInset={58} style={styles.group}>
            <InsetRow
              title="Criar conta"
              leading={<IconTile icon="user-plus" color="blue" />}
              onPress={() => router.push('/(auth)/register')}
            />
            <InsetRow
              title="Experimentar o TCS"
              subtitle="Preview com até 2 vistorias, sem afetar dados reais"
              leading={<IconTile icon="play-circle" color="green" />}
              onPress={() => router.push('/(auth)/preview')}
            />
            <InsetRow
              title="Sala de treinamento"
              leading={<IconTile icon="book-open" color="indigo" />}
              onPress={() => router.push('/(auth)/treinamento')}
            />
          </InsetGroup>

          <InsetGroup separatorInset={58} style={styles.group}>
            <InsetRow
              title="Conhecer a plataforma"
              leading={<IconTile icon="compass" color="teal" />}
              onPress={() => router.push('/onboarding')}
            />
            <InsetRow
              title="Conhecer planos"
              leading={<IconTile icon="layers" color="gray" />}
              onPress={() => router.push('/(auth)/planos')}
            />
          </InsetGroup>
        </View>

        <View style={styles.footer}>
          <Feather name="shield" size={13} color={theme.textSecondary} />
          <Text style={[styles.footerText, { color: theme.textSecondary }]}>Acesso protegido por perfil e organização</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden' },
  content: { flexGrow: 1, justifyContent: 'space-between', paddingHorizontal: Spacing[5], gap: Spacing[6] },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  connectionChip: { minHeight: 32, borderRadius: SpacingAlias.radiusFull, paddingHorizontal: Spacing[3], flexDirection: 'row', alignItems: 'center', gap: Spacing[2] },
  connectionText: { ...TextStyles.footnote, fontWeight: '600' },
  version: { ...TextStyles.footnote },
  hero: { alignItems: 'center', gap: Spacing[4], paddingVertical: Spacing[2] },
  heroCopy: { ...TextStyles.subhead, maxWidth: 320, textAlign: 'center' },
  actions: { gap: Spacing[5], width: '100%', maxWidth: 520, alignSelf: 'center' },
  // O InsetGroup já recua 16 pt; aqui o conteúdo já tem margem lateral própria.
  group: { marginHorizontal: 0 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing[2] },
  footerText: { ...TextStyles.footnote },
});
