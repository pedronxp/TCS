import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProductIdentity } from '../../components/brand';
import { Button, FormField, StateBanner } from '../../components/ui';
import { useTheme } from '../../context/ThemeContext';
import { useTraining } from '../../context/TrainingContext';
import { formatTrainingToken, trainingEntryMessage } from '../../services/TrainingService';
import { TextStyles } from '../../constants/Typography';
import { HitSlop, Spacing } from '../../constants/Spacing';

export default function PublicTrainingScreen() {
  const { theme } = useTheme();
  const { enter, loading: initializing } = useTraining();
  const [name, setName] = useState('');
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);
  const tokenInput = useRef<React.ComponentRef<typeof TextInput>>(null);

  const submit = async () => {
    if (submitting.current || initializing) return;
    if (!name.trim()) {
      setError('Informe seu nome para entrar na turma.');
      return;
    }
    if (token.length !== 14) {
      setError('Informe o código completo da turma.');
      return;
    }
    submitting.current = true;
    setLoading(true);
    setError(null);
    try {
      const result = await enter({ nome: name.trim(), token });
      if (!result.ok) {
        setError(trainingEntryMessage(result));
        return;
      }
      router.replace('/(panel)/treinamento');
    } catch {
      setError('Não foi possível entrar no treinamento. Tente novamente.');
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.navBar}>
            <Pressable
              onPress={() => router.replace('/(auth)')}
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel="Voltar"
              accessibilityState={{ disabled: loading }}
              hitSlop={HitSlop}
              style={({ pressed }) => [styles.backButton, (pressed || loading) && { opacity: 0.6 }]}
            >
              <Feather name="chevron-left" size={28} color={theme.primaryText} />
              <Text style={[styles.backText, { color: theme.primaryText }]}>Voltar</Text>
            </Pressable>
          </View>

          <View style={styles.titleBlock}>
            <ProductIdentity variant="compact" />
            <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Sala de treinamento</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>Entre com seu nome e o código fornecido pelo instrutor, sem criar conta. O acesso segue o prazo e as vagas da turma.</Text>
          </View>

          <View style={styles.form}>
            <FormField
              label="Seu nome"
              value={name}
              onChangeText={(value) => { setName(value); setError(null); }}
              placeholder="Como você se chama?"
              autoCapitalize="words"
              autoComplete="name"
              textContentType="name"
              maxLength={120}
              returnKeyType="next"
              onSubmitEditing={() => tokenInput.current?.focus()}
              editable={!loading}
            />
            <FormField
              ref={tokenInput}
              label="Código da turma"
              value={token}
              onChangeText={(value) => { setToken(formatTrainingToken(value)); setError(null); }}
              placeholder="XXXX-XXXX-XXXX"
              autoCapitalize="characters"
              autoCorrect={false}
              autoComplete="off"
              maxLength={14}
              returnKeyType="go"
              onSubmitEditing={submit}
              editable={!loading}
            />
            {error && <StateBanner variant="danger" title="Acesso não concluído" description={error} />}
            <Button size="lg" fullWidth loading={loading} disabled={initializing} onPress={submit}>Entrar no treinamento</Button>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: Spacing[5], paddingBottom: Spacing[8], width: '100%', maxWidth: 560, alignSelf: 'center', gap: Spacing[6] },
  navBar: { minHeight: 44, flexDirection: 'row', alignItems: 'center', marginLeft: -Spacing[2] },
  backButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingRight: Spacing[2] },
  backText: { ...TextStyles.body },
  titleBlock: { gap: Spacing[2] },
  title: { ...TextStyles.largeTitle, marginTop: Spacing[3] },
  subtitle: { ...TextStyles.subhead },
  form: { gap: Spacing[5] },
});
