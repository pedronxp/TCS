import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet, Text, View, TextInput, Pressable,
  KeyboardAvoidingView, Platform, ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../../utils/supabase';
import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useTheme } from '../../context/ThemeContext';
import { Button } from '../../components/ui';
import { FontFamily, TabularNums, TextStyles } from '../../constants/Typography';
import { ComponentSize, HitSlop, Spacing, SpacingAlias } from '../../constants/Spacing';

const RESEND_TIMEOUT = 60;

export default function VerifyOtpScreen() {
  const { theme } = useTheme();
  const { email } = useLocalSearchParams<{ email: string }>();

  const [codigo, setCodigo] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [segundos, setSegundos] = useState(RESEND_TIMEOUT);
  const [reenviando, setReenviando] = useState(false);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  // Timer de reenvio
  useEffect(() => {
    if (segundos <= 0) return;
    const t = setTimeout(() => setSegundos(s => s - 1), 1000);
    return () => clearTimeout(t);
  }, [segundos]);

  const handleVerificar = async () => {
    if (codigo.length < 6) {
      setError('Digite o código de 6 dígitos.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email: email!,
        token: codigo,
        type: 'email',
      });

      if (verifyError) throw verifyError;

      router.replace('/(auth)/reset-password');
    } catch {
      setError('Código inválido ou expirado. Verifique e tente novamente.');
      setCodigo('');
      inputRef.current?.focus();
    } finally {
      setLoading(false);
    }
  };

  const handleReenviar = async () => {
    setReenviando(true);
    setError(null);
    try {
      await supabase.auth.signInWithOtp({ email: email!, options: { shouldCreateUser: false } });
      setSegundos(RESEND_TIMEOUT);
      setCodigo('');
    } catch {
      setError('Não foi possível reenviar. Tente novamente.');
    } finally {
      setReenviando(false);
    }
  };

  const emailMascarado = email
    ? email.replace(/(.{2})(.*)(@.*)/, (_, a, b, c) => a + '*'.repeat(Math.max(b.length, 3)) + c)
    : '';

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
            <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Verificação</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              Enviamos um código de 6 dígitos para{' '}
              <Text style={[styles.subtitleStrong, { color: theme.text }]}>{emailMascarado}</Text>
            </Text>
          </View>

          <View style={styles.form}>
            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: theme.text }]}>Código recebido por e-mail</Text>
              <TextInput
                ref={inputRef}
                accessibilityLabel="Código recebido por e-mail"
                accessibilityHint={error ?? 'Digite os 6 números enviados para o seu e-mail'}
                style={[
                  styles.codeInput,
                  TabularNums,
                  { color: theme.text, backgroundColor: theme.surface, borderColor: error ? theme.error : theme.border },
                ]}
                placeholder="000000"
                placeholderTextColor={theme.muted}
                value={codigo}
                onChangeText={t => {
                  setCodigo(t.replace(/\D/g, '').substring(0, 6));
                  setError(null);
                }}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                maxLength={6}
                autoFocus
              />
              {error !== null ? (
                <Text style={[styles.fieldError, { color: theme.errorText }]} accessibilityLiveRegion="polite">{error}</Text>
              ) : null}
            </View>

            <Button
              variant="primary"
              size="lg"
              fullWidth
              loading={loading}
              onPress={handleVerificar}
              disabled={loading || codigo.length < 6}
            >
              Verificar código
            </Button>

            <View style={styles.reenviarRow}>
              {segundos > 0 ? (
                <Text style={[styles.reenviarInfo, { color: theme.textSecondary }]}>
                  Reenviar código em{' '}
                  <Text style={[TabularNums, { color: theme.text }]}>{segundos}s</Text>
                </Text>
              ) : (
                <Pressable
                  onPress={handleReenviar}
                  disabled={reenviando}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: reenviando, busy: reenviando }}
                  hitSlop={HitSlop}
                  style={styles.linkBtn}
                >
                  <Text style={[styles.linkText, { color: theme.primaryText }]}>
                    {reenviando ? 'Enviando...' : 'Reenviar código'}
                  </Text>
                </Pressable>
              )}
            </View>

            <Pressable
              style={styles.linkBtn}
              onPress={() => router.replace('/(auth)/forgot-password')}
              accessibilityRole="button"
              hitSlop={HitSlop}
            >
              <Text style={[styles.linkText, { color: theme.primaryText }]}>Usar outro e-mail</Text>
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
  titleSection: { marginTop: Spacing[3], marginBottom: Spacing[6], gap: Spacing[2] },
  title: { ...TextStyles.largeTitle },
  subtitle: { ...TextStyles.subhead },
  subtitleStrong: { fontWeight: '600' },
  form: { gap: Spacing[5] },
  fieldGroup: { gap: Spacing[2] },
  label: { ...TextStyles.subhead, fontWeight: '600' },
  codeInput: {
    ...TextStyles.title2,
    fontFamily: FontFamily.mono,
    letterSpacing: 8,
    textAlign: 'center',
    minHeight: ComponentSize.input + 8,
    borderWidth: 1,
    borderRadius: SpacingAlias.radiusMd,
    paddingHorizontal: SpacingAlias.inputPadding,
  },
  fieldError: { ...TextStyles.footnote },
  reenviarRow: { alignItems: 'center' },
  reenviarInfo: { ...TextStyles.subhead, minHeight: 44, textAlignVertical: 'center', paddingTop: 12 },
  linkBtn: { minHeight: 44, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: Spacing[2] },
  linkText: { ...TextStyles.body },
});
