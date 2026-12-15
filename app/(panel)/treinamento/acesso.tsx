import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader, Button, Card, FormField, IconTile, StateBanner } from '../../../components/ui';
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

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]} edges={['top']}>
      <AppHeader title="Treinamento" subtitle="Ambiente completo para contas autenticadas" onBack={() => router.back()} />
      <View style={styles.content}>
        <Card style={styles.card}>
          <IconTile icon="book-open" color="green" size={54} />
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Entrar em uma turma</Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>Use o código fornecido pelo instrutor. As vistorias da turma não possuem o limite do preview público.</Text>
          <FormField
            label="Código da turma"
            value={token}
            onChangeText={(value) => { setToken(formatTrainingToken(value)); setError(null); }}
            placeholder="XXXX-XXXX-XXXX"
            autoCapitalize="characters"
            maxLength={14}
            inputStyle={styles.input}
          />
          {error && <StateBanner variant="danger" title="Acesso não concluído" description={error} />}
          <Button size="lg" fullWidth loading={loading} onPress={submit}>Entrar no treinamento</Button>
        </Card>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  input: { ...TextStyles.headline, letterSpacing: 2 },
  container: { flex: 1 },
  content: { padding: Spacing[5], width: '100%', maxWidth: 600, alignSelf: 'center' },
  card: { padding: Spacing[5], gap: Spacing[4] },
  title: { ...TextStyles.title2 },
  subtitle: { ...TextStyles.subhead },
});
