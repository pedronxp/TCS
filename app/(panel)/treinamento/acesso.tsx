import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader, Button, IconTile, InsetGroup, InsetRow, StateBanner } from '../../../components/ui';
import { CapeloTile } from '../../../components/auth/CapeloTile';
import { useAuth } from '../../../context/AuthContext';
import { useTheme } from '../../../context/ThemeContext';
import { useTraining } from '../../../context/TrainingContext';
import { formatTrainingToken, trainingEntryMessage } from '../../../services/TrainingService';
import { Spacing } from '../../../constants/Spacing';
import { TextStyles } from '../../../constants/Typography';

export default function TrainingAccessScreen() {
  const { theme } = useTheme();
  const { profile } = useAuth();
  const { enter } = useTraining();
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (token.length !== 14) {
      setError('Informe o código completo da turma.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await enter({
        nome: profile?.name || 'Participante',
        token,
      });
      if (!result.ok) {
        setError(trainingEntryMessage(result));
        return;
      }
      router.replace('/(panel)/treinamento');
    } catch {
      setError('Não foi possível entrar no treinamento.');
    } finally {
      setLoading(false);
    }
  };

  const completo = token.length === 14;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]} edges={['top']}>
      <AppHeader title="Treinamento" onBack={() => router.back()} backLabel="Mais" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.hero}>
          <CapeloTile />
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Entrar em uma turma</Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>Use o código fornecido pelo instrutor. As vistorias da turma não têm o limite da demonstração pública.</Text>
        </View>

        <InsetGroup header="Código da turma" footer="Letras e números; os hifens entram sozinhos.">
          <View style={styles.codeRow}>
            <Feather name="key" size={18} color={theme.textSecondary} />
            <TextInput
              value={token}
              onChangeText={(value) => { setToken(formatTrainingToken(value)); setError(null); }}
              placeholder="XXXX-XXXX-XXXX"
              placeholderTextColor={theme.textTertiary}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={14}
              accessibilityLabel="Código da turma"
              returnKeyType="go"
              onSubmitEditing={() => { if (completo) void submit(); }}
              style={[styles.input, { color: theme.text }]}
            />
            <Text style={[styles.contador, { color: theme.textSecondary }]}>{`${token.replace(/-/g, '').length}/12`}</Text>
          </View>
        </InsetGroup>

        {error ? (
          <View style={styles.bloco}>
            <StateBanner variant="danger" title="Acesso não concluído" description={error} />
          </View>
        ) : null}

        <InsetGroup header="Como funciona" separatorInset={58}>
          <InsetRow title="Formulários reais da turma" subtitle="Mesmo fluxo da vistoria em campo." leading={<IconTile icon="file-text" />} />
          <InsetRow title="Separado da operação oficial" subtitle="Nada entra na operação oficial." leading={<IconTile icon="lock" color="gray" />} />
          <InsetRow title="Acesso com horário" subtitle="Termina no horário definido pelo instrutor." leading={<IconTile icon="clock" color="orange" />} />
        </InsetGroup>

        <View style={styles.bloco}>
          <Button size="lg" fullWidth loading={loading} disabled={!completo || loading} onPress={submit}>Entrar no treinamento</Button>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingTop: Spacing[3], paddingBottom: Spacing[8], gap: Spacing[5], width: '100%', maxWidth: 600, alignSelf: 'center' },
  hero: { alignItems: 'center', gap: Spacing[2], paddingHorizontal: Spacing[6] },
  title: { ...TextStyles.title2, fontWeight: '700', marginTop: Spacing[2], textAlign: 'center' },
  subtitle: { ...TextStyles.subhead, textAlign: 'center' },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 16 },
  input: { ...TextStyles.headline, flex: 1, letterSpacing: 2, paddingVertical: 12 },
  contador: { ...TextStyles.footnote, fontVariant: ['tabular-nums'] },
  bloco: { marginHorizontal: 16 },
});
