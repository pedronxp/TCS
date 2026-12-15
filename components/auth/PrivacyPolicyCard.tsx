import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { TextStyles } from '../../constants/Typography';
import { Spacing } from '../../constants/Spacing';
import { LGPD_DOCUMENT_END, LGPD_SECTIONS } from './privacyPolicy';

/** Texto da política num cartão branco (prancha Entrada-Cadastro-Termos). O texto é o mesmo de antes. */
export function PrivacyPolicyCard() {
  const { theme } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: theme.surface }]}>
      {LGPD_SECTIONS.map((section) => (
        <View key={section.titulo} style={styles.section}>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>{section.titulo}</Text>
          <Text style={[styles.text, { color: theme.textSecondary }]}>{section.texto}</Text>
        </View>
      ))}
      <View style={[styles.end, { borderTopColor: theme.divider }]}>
        <Feather name="check-circle" size={16} color={theme.successText} />
        <Text style={[styles.endText, { color: theme.textSecondary }]}>{LGPD_DOCUMENT_END}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: Spacing[4], borderRadius: 12, padding: Spacing[4] },
  section: { marginBottom: Spacing[5] },
  title: { ...TextStyles.headline, marginBottom: Spacing[1] },
  text: { ...TextStyles.subhead },
  end: { flexDirection: 'row', alignItems: 'center', gap: Spacing[2], borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing[3] },
  endText: { ...TextStyles.footnote },
});
