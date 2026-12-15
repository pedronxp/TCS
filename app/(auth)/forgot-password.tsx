import React, { useMemo, useState } from 'react';
import {
  StyleSheet, Text, View, Pressable,
  KeyboardAvoidingView, Platform, ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useTheme } from '../../context/ThemeContext';
import { Button, FormField, StateBanner } from '../../components/ui';
import { TurnstileChallenge } from '../../components/TurnstileChallenge';
import { requestCustomerPasswordRecovery } from '../../services/CustomerAuthService';
import { getTurnstileConfiguration } from '../../services/TurnstileService';
import { TextStyles } from '../../constants/Typography';
import { HitSlop, Spacing } from '../../constants/Spacing';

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
      <SafeAreaView style={[styles.flex, { backgroundColor: theme.background }]}>
        <View style={styles.sentContainer}>
          <Feather name="mail" size={48} color={theme.primary} />
          <Text accessibilityRole="header" style={[styles.sentTitle, { color: theme.text }]}>Confira seu e-mail</Text>
          <Text style={[styles.sentText, { color: theme.textSecondary }]}>
            Se existir uma conta elegível, enviaremos um link seguro para redefinir a senha. O link expira e só pode ser usado uma vez.
          </Text>
          <Button variant="primary" size="lg" fullWidth onPress={() => router.replace('/(auth)/login')}>
            Voltar ao login
          </Button>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flex}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.navBar}>
            <Pressable
              onPress={() => router.back()}
              accessibilityRole="button"
              accessibilityLabel="Voltar"
              hitSlop={HitSlop}
              style={({ pressed }) => [styles.backButton, pressed && { opacity: 0.6 }]}
            >
              <Feather name="chevron-left" size={28} color={theme.primaryText} />
              <Text style={[styles.backText, { color: theme.primaryText }]}>Voltar</Text>
            </Pressable>
          </View>

          <View style={styles.titleSection}>
            <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Recuperar acesso</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              Enviaremos um link seguro para você criar uma nova senha.
            </Text>
          </View>

          <View style={styles.form}>
            <FormField
              label="E-mail cadastrado"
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
              error={error === 'Informe o e-mail cadastrado.' ? error : undefined}
              helperText="A recuperação por WhatsApp está em manutenção."
            />

            {turnstile.enabled ? (
              <TurnstileChallenge configuration={turnstile} onToken={setCaptchaToken} />
            ) : null}

            {error !== null && error !== 'Informe o e-mail cadastrado.' ? (
              <StateBanner variant="danger" title="Não foi possível enviar" description={error} />
            ) : null}

            <Button variant="primary" size="lg" fullWidth loading={loading} onPress={handleEnviar} disabled={loading}>
              Enviar link de recuperação
            </Button>

            <Pressable
              style={styles.linkBtn}
              onPress={() => router.back()}
              accessibilityRole="button"
              hitSlop={HitSlop}
            >
              <Text style={[styles.linkText, { color: theme.primaryText }]}>Lembrou a senha? Voltar ao login</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { flexGrow: 1, width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: Spacing[5], paddingBottom: Spacing[8] },
  navBar: { minHeight: 44, flexDirection: 'row', alignItems: 'center', marginLeft: -Spacing[2] },
  backButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingRight: Spacing[2] },
  backText: { ...TextStyles.body },
  sentContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: Spacing[5], paddingHorizontal: Spacing[6], width: '100%', maxWidth: 560, alignSelf: 'center' },
  sentTitle: { ...TextStyles.title1, textAlign: 'center' },
  sentText: { ...TextStyles.body, textAlign: 'center' },
  titleSection: { marginTop: Spacing[3], marginBottom: Spacing[6], gap: Spacing[2] },
  title: { ...TextStyles.largeTitle },
  subtitle: { ...TextStyles.subhead },
  form: { gap: Spacing[5] },
  linkBtn: { minHeight: 44, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: Spacing[2] },
  linkText: { ...TextStyles.body },
});
