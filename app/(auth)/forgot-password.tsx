import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTheme } from '../../context/ThemeContext';
import { Button, FormField, InsetGroup, StateBanner } from '../../components/ui';
import { AuthScreen } from '../../components/auth/AuthScreen';
import { TurnstileChallenge } from '../../components/TurnstileChallenge';
import { requestCustomerPasswordRecovery } from '../../services/CustomerAuthService';
import { getTurnstileConfiguration } from '../../services/TurnstileService';
import { TextStyles } from '../../constants/Typography';
import { Spacing } from '../../constants/Spacing';

export default function ForgotPasswordScreen() {
  const { theme } = useTheme();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const turnstile = useMemo(() => getTurnstileConfiguration(), []);

  const handleEnviar = async () => {
    if (!email.trim()) {
      setError('Informe o e-mail cadastrado.');
      return;
    }
    if (turnstile.enabled && !captchaToken) {
      setError('Conclua a verificação de segurança para solicitar a recuperação.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      await requestCustomerPasswordRecovery(email, captchaToken);
      setSent(true);
    } catch (recoveryError: any) {
      if (recoveryError?.message === 'password_recovery_disabled') {
        setError('A recuperação de senha está temporariamente indisponível.');
      } else {
        // Resposta indistinguível para não revelar se a conta existe.
        setSent(true);
      }
    } finally {
      setLoading(false);
    }
  };

  if (sent) {
    return (
      <AuthScreen
        backLabel="Entrar"
        onBack={() => router.replace('/(auth)/login')}
        tile={{ icon: 'mail', color: 'blue' }}
        title="Confira seu e-mail"
        subtitle="Se existir uma conta elegível, enviaremos um link seguro para redefinir a senha. O link expira e só pode ser usado uma vez."
        footer={(
          <Button variant="primary" size="lg" fullWidth onPress={() => router.replace('/(auth)/login')}>
            Voltar ao login
          </Button>
        )}
      />
    );
  }

  const emailError = error === 'Informe o e-mail cadastrado.' ? error : undefined;

  return (
    <AuthScreen
      backLabel="Entrar"
      onBack={() => router.back()}
      tile={{ icon: 'key', color: 'orange' }}
      title="Esqueceu a senha?"
      subtitle="Enviaremos um link para você criar uma nova senha."
      footer={(
        <Button variant="primary" size="lg" fullWidth loading={loading} onPress={handleEnviar} disabled={loading}>
          Enviar link
        </Button>
      )}
    >
      <View style={styles.form}>
        {/* Só e-mail: a recuperação por WhatsApp da prancha não existe no app (está em manutenção). */}
        <InsetGroup>
          <FormField
            variant="settings"
            label="E-mail"
            placeholder="nome@organizacao.com.br"
            value={email}
            onChangeText={(value) => { setEmail(value); setError(null); }}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
            autoComplete="email"
            returnKeyType="send"
            onSubmitEditing={handleEnviar}
            autoFocus
            inputStyle={styles.leftInput}
          />
        </InsetGroup>
        <Text style={[styles.note, { color: emailError ? theme.errorText : theme.textSecondary }]} accessibilityLiveRegion="polite">
          {emailError ?? 'Use o e-mail cadastrado na sua conta.'}
        </Text>

        {turnstile.enabled ? (
          <View style={styles.inset}>
            <TurnstileChallenge configuration={turnstile} onToken={setCaptchaToken} />
          </View>
        ) : null}

        {error !== null && !emailError ? (
          <View style={styles.inset}>
            <StateBanner variant="danger" title="Não foi possível enviar" description={error} />
          </View>
        ) : null}
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing[2] },
  leftInput: { textAlign: 'left' },
  note: { ...TextStyles.footnote, paddingHorizontal: Spacing[5] },
  inset: { paddingHorizontal: Spacing[4], marginTop: Spacing[3] },
});
