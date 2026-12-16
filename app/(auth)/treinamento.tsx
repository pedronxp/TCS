import React, { useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { AuthScreen } from '../../components/auth/AuthScreen';
import { CapeloTile } from '../../components/auth/CapeloTile';
import { Button, FormField, InsetGroup, StateBanner } from '../../components/ui';
import { useTraining } from '../../context/TrainingContext';
import { formatTrainingToken, trainingEntryMessage } from '../../services/TrainingService';
import { Spacing } from '../../constants/Spacing';

export default function PublicTrainingScreen() {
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
    <AuthScreen
      backLabel="Voltar"
      onBack={() => router.replace('/(auth)')}
      backDisabled={loading}
      hero={<CapeloTile style={styles.tile} />}
      title="Treinamento"
      subtitle="Entre com seu nome e o código fornecido pelo instrutor, sem criar conta. O acesso segue o prazo e as vagas da turma."
      footer={<Button size="lg" fullWidth loading={loading} disabled={initializing} onPress={submit}>Entrar no treinamento</Button>}
    >
      <View style={styles.form}>
        <InsetGroup footer="Letras e números; os hifens entram sozinhos.">
        <FormField
          variant="settings"
          label="Seu nome"
          value={name}
          onChangeText={(value) => { setName(value); setError(null); }}
          placeholder="Como você se chama"
          autoCapitalize="words"
          autoComplete="name"
          textContentType="name"
          maxLength={120}
          returnKeyType="next"
          onSubmitEditing={() => tokenInput.current?.focus()}
          editable={!loading}
          inputStyle={styles.leftInput}
        />
        <FormField
          ref={tokenInput}
          variant="settings"
          label="Código"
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
          accessibilityLabel="Código da turma"
          inputStyle={styles.leftInput}
        />
        </InsetGroup>
        {error && <View style={styles.bloco}><StateBanner variant="danger" title="Acesso não concluído" description={error} /></View>}
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing[5] },
  tile: { marginBottom: Spacing[2], shadowColor: '#000000', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
  bloco: { marginHorizontal: 16 },
  leftInput: { textAlign: 'left' },
});
