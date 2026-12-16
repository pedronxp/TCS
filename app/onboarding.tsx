import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, IconTile, RiskBadge, RISK_LABELS } from '../components/ui';
import type { IconTileProps, RiskCode } from '../components/ui';
import { OpeningHeroBackdrop, OpeningHillside } from '../components/brand/AuthBackdrop';
import { useTheme } from '../context/ThemeContext';
import { TextStyles } from '../constants/Typography';
import { Spacing } from '../constants/Spacing';

interface Recurso {
  icon: IconTileProps['icon'];
  color: NonNullable<IconTileProps['color']>;
  title: string;
  caption: string;
  risco?: boolean;
}

// Prancha Entrada-Apresentacao: uma tela só, quatro recursos e "Continuar".
const RECURSOS: Recurso[] = [
  { icon: 'clipboard', color: 'blue', title: 'Vistoria guiada', caption: 'Uma pergunta por vez, com imagens de referência e fotos georreferenciadas.' },
  { icon: 'wifi-off', color: 'gray', title: 'Funciona sem sinal', caption: 'Tudo fica salvo no aparelho e é enviado quando a conexão voltar.' },
  { icon: 'alert-triangle', color: 'red', title: 'Risco claro, de R1 a R4', caption: 'Calculado pelas respostas, com código, rótulo e histórico.', risco: true },
  { icon: 'users', color: 'indigo', title: 'Cada perfil vê o que precisa', caption: 'Agente, supervisão, qualidade e prefeitura, cada um com sua barra.' },
];

const TOPO_ALTURA = 150; // altura da encosta: os quatro itens cabem em 844 pt

const CODIGOS: RiskCode[] = ['R1', 'R2', 'R3', 'R4'];

export default function OnboardingScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const [saindo, setSaindo] = useState(false);

  const complete = async () => {
    if (saindo) return;
    setSaindo(true);
    try {
      await AsyncStorage.setItem('@onboarding_done', '1');
    } finally {
      router.replace('/(auth)');
    }
  };

  return (
    <SafeAreaView edges={['bottom']} style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Topo azul com a encosta, as casas e os marcadores R1–R4 (mesmo desenho da abertura). */}
        <View style={[styles.topo, { height: TOPO_ALTURA + insets.top }]}>
          <OpeningHeroBackdrop />
          <OpeningHillside maxHeight={TOPO_ALTURA + insets.top} />
        </View>
        <View style={styles.content}>
        <View style={styles.copy}>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Bem-vindo ao TCS</Text>
          <Text style={[styles.description, { color: theme.textSecondary }]}>
            Da vistoria em campo ao laudo assinado, no mesmo aplicativo.
          </Text>
        </View>

        <View style={styles.lista}>
          {RECURSOS.map(item => (
            <View key={item.title} style={styles.recurso}>
              <IconTile icon={item.icon} color={item.color} size={40} />
              <View style={styles.recursoCopy}>
                <Text style={[TextStyles.headline, { color: theme.text }]}>{item.title}</Text>
                <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>{item.caption}</Text>
                {item.risco ? (
                  <View style={styles.riscos}>
                    {CODIGOS.map(code => (
                      <View key={code} accessible accessibilityLabel={`${code} · ${RISK_LABELS[code]}`}>
                        <RiskBadge code={code} size={28} />
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            </View>
          ))}
        </View>
        </View>
      </ScrollView>

      <View style={[styles.bottomBar, { backgroundColor: theme.background }]}>
        <View style={styles.lgpd}>
          <Feather name="lock" size={14} color={theme.textSecondary} />
          <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>Seus dados são tratados conforme a LGPD.</Text>
        </View>
        <Button variant="primary" size="lg" fullWidth onPress={() => void complete()} loading={saindo}>
          Continuar
        </Button>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  scroll: { flexGrow: 1 },
  topo: { justifyContent: 'flex-end', overflow: 'hidden', backgroundColor: '#0B3A86' },
  content: { paddingHorizontal: Spacing[6], paddingTop: Spacing[5], paddingBottom: Spacing[4], gap: Spacing[5], width: '100%', maxWidth: 560, alignSelf: 'center' },
  copy: { gap: Spacing[2] },
  title: { ...TextStyles.largeTitle },
  description: { ...TextStyles.body },
  lista: { gap: Spacing[4] },
  recurso: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing[4] },
  recursoCopy: { flex: 1, gap: 2 },
  riscos: { flexDirection: 'row', gap: Spacing[2], marginTop: Spacing[2] },
  bottomBar: { paddingHorizontal: Spacing[5], paddingTop: Spacing[3], paddingBottom: Spacing[4], gap: Spacing[3], width: '100%', maxWidth: 560, alignSelf: 'center' },
  lgpd: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing[2] },
});
