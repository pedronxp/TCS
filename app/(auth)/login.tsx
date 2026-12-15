import React, { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { supabase } from '../../utils/supabase';
import { traduzirErroAuth } from '../../utils/authErrors';
import { recordLoginAttempt, getLoginBlockedUntil, clearLoginAttempts } from '../../utils/loginRateLimit';
import { registrarAuditoria } from '../../utils/auditLogger';
import { GoogleMark, ProductIdentity } from '../../components/brand';
import { TurnstileChallenge } from '../../components/TurnstileChallenge';
import { Button, FormField, StateBanner } from '../../components/ui';
import { useTheme } from '../../context/ThemeContext';
import { TextStyles } from '../../constants/Typography';
import { ComponentSize, HitSlop, Spacing, SpacingAlias } from '../../constants/Spacing';
import {
  getPublicAuthCapabilities,
  signInCustomerWithGoogle,
} from '../../services/CustomerAuthService';
import { isActiveInternalMobileStaff, isNeutralCustomerProfile } from '../../services/AppProfileService';
import { getTurnstileConfiguration } from '../../services/TurnstileService';
import { useConnectivity } from '../../context/ConnectivityContext';

function isInvalidCredentialError(message: string | undefined): boolean {
  return /invalid login credentials|invalid credentials|credenciais inv[aá]lidas/i.test(message ?? '');
}

export default function LoginScreen() {
  const { theme } = useTheme();
  const { isConnected } = useConnectivity();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleAvailable, setGoogleAvailable] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaRevision, setCaptchaRevision] = useState(0);
  const turnstile = useMemo(() => getTurnstileConfiguration(), []);

  useEffect(() => {
    getPublicAuthCapabilities()
      .then(capabilities => setGoogleAvailable(capabilities.googleAuth))
      .catch(() => setGoogleAvailable(false));
  }, []);

  const handleGoogle = async () => {
    if (isConnected === false) {
      setError('O primeiro acesso com Google precisa de uma conexão de rede. Se esta conta já entrou antes, reabra o aplicativo para usar a sessão salva.');
      return;
    }
    setGoogleLoading(true);
    setError(null);
    try {
      const result = await signInCustomerWithGoogle();
      if (result === 'cancelled') {
        setError('A entrada com Google foi cancelada antes da confirmação.');
      }
    } catch (cause: any) {
      setError(traduzirErroAuth(cause?.message) || 'Não foi possível entrar com o Google. Tente novamente.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleLoginEmail = async () => {
    // A sonda HTTP de conectividade é útil para sincronização, mas não pode
    // bloquear o acesso: uma falha transitória nela não significa que a
    // autenticação não funcionará. O Supabase é a fonte de verdade do login.
    if (isConnected === false) {
      setError('O login precisa de uma conexão de rede. Uma sessão já validada continua disponível offline ao reabrir o aplicativo.');
      return;
    }
    if (!email || !password) {
      setError('Preencha o e-mail e a senha para continuar.');
      return;
    }
    if (turnstile.enabled && !captchaToken) {
      setError('Conclua a verificação de segurança antes de continuar.');
      return;
    }

    const emailNorm = email.trim().toLowerCase();
    const blockedUntil = await getLoginBlockedUntil(emailNorm);
    if (blockedUntil) {
      const minutes = Math.ceil((blockedUntil - Date.now()) / 60000);
      setError(`Acesso temporariamente bloqueado. Tente novamente em ${minutes} min.`);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email: emailNorm,
        password,
        ...(captchaToken ? { options: { captchaToken } } : {}),
      });
      if (authError) {
        if (turnstile.enabled) {
          setCaptchaToken(null);
          setCaptchaRevision(value => value + 1);
        }
        // Só senha/e-mail inválidos contam como tentativa. CAPTCHA, falha de
        // rede e indisponibilidade do servidor não podem bloquear o aparelho.
        if (isInvalidCredentialError(authError.message)) {
          await recordLoginAttempt(emailNorm);
        }
        registrarAuditoria({
          acao: 'login_falhou',
          adminUid: emailNorm,
          adminNome: emailNorm,
          municipio: '',
          detalhes: { motivo: authError.message },
        });
        throw authError;
      }

      const [customerResult, staffResult] = await Promise.all([
        supabase.rpc('get_my_user_profile'),
        supabase.rpc('get_internal_staff_profile'),
      ]);
      const { data: userData, error: userError } = customerResult;
      const { data: staffData, error: staffError } = staffResult;
      const staff = staffData as { role?: string; status?: string } | null;
      const activeInternalStaff = isActiveInternalMobileStaff(staff);

      if (userError && !activeInternalStaff) {
        await supabase.auth.signOut();
        throw new Error('Não foi possível validar o perfil desta conta. Tente novamente.');
      }

      const isNeutralCustomer = isNeutralCustomerProfile(userData);

      // Staff ativo e autorizado sempre prevalece sobre um perfil municipal
      // legado. A validação usa apenas RPCs vinculados ao usuário autenticado.
      if (!userData && !activeInternalStaff) {
        if (staffError) {
          await supabase.auth.signOut();
          throw new Error('Não foi possível validar o perfil desta conta. Tente novamente.');
        }
        if (staff) {
          await supabase.auth.signOut();
          throw new Error('Esta conta não possui acesso operacional ao aplicativo.');
        }
      } else if (!activeInternalStaff && userData && !userData.isApproved && !isNeutralCustomer) {
        await supabase.auth.signOut();
        registrarAuditoria({
          acao: 'login_falhou',
          adminUid: data?.user?.id || emailNorm,
          adminNome: emailNorm,
          municipio: '',
          detalhes: { motivo: 'conta_nao_aprovada' },
        });
        throw new Error('Conta aguardando aprovação do administrador.');
      }

      await clearLoginAttempts(emailNorm);
    } catch (cause: any) {
      setError(traduzirErroAuth(cause.message) || 'Não foi possível realizar o acesso.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.flex}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.navBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Voltar"
              hitSlop={HitSlop}
              onPress={() => router.back()}
              style={({ pressed }) => [styles.backButton, pressed && { opacity: 0.6 }]}
            >
              <Feather name="chevron-left" size={28} color={theme.primaryText} />
              <Text style={[styles.backText, { color: theme.primaryText }]}>Voltar</Text>
            </Pressable>
          </View>

          <View style={styles.titleBlock}>
            <ProductIdentity variant="compact" />
            <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Entrar</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>Use a credencial vinculada ao seu perfil ou organização.</Text>
          </View>

          <View style={styles.form}>
            <FormField
              label="E-mail"
              placeholder="nome@organizacao.com.br"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="emailAddress"
              autoComplete="email"
              returnKeyType="next"
              required
            />

            <View style={styles.passwordField}>
              <Text style={[styles.fieldLabel, { color: theme.text }]}>Senha <Text style={{ color: theme.errorText }}>*</Text></Text>
              <View style={[styles.passwordInput, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <TextInput
                  accessibilityLabel="Senha"
                  style={[styles.passwordText, { color: theme.text }]}
                  placeholder="Digite sua senha"
                  placeholderTextColor={theme.muted}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  textContentType="password"
                  autoComplete="current-password"
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="go"
                  onSubmitEditing={handleLoginEmail}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  hitSlop={HitSlop}
                  onPress={() => setShowPassword(value => !value)}
                  style={styles.passwordAction}
                >
                  <Feather name={showPassword ? 'eye-off' : 'eye'} size={20} color={theme.textSecondary} />
                </Pressable>
              </View>
            </View>

            {turnstile.enabled ? (
              <TurnstileChallenge
                key={captchaRevision}
                configuration={turnstile}
                onToken={setCaptchaToken}
              />
            ) : null}

            {error ? <StateBanner title="Não foi possível entrar" description={error} variant="danger" /> : null}

            <Button
              variant="primary"
              size="lg"
              fullWidth
              loading={loading}
              disabled={loading || googleLoading}
              onPress={handleLoginEmail}
            >
              Entrar
            </Button>

            <Pressable
              accessibilityRole="button"
              hitSlop={HitSlop}
              onPress={() => router.push('/(auth)/forgot-password')}
              style={styles.linkButton}
            >
              <Text style={[styles.linkText, { color: theme.primaryText }]}>Esqueci a senha</Text>
            </Pressable>

            {googleAvailable ? (
              <>
                <View style={styles.dividerRow}>
                  <View style={[styles.dividerLine, { backgroundColor: theme.divider }]} />
                  <Text style={[styles.dividerText, { color: theme.textSecondary }]}>ou</Text>
                  <View style={[styles.dividerLine, { backgroundColor: theme.divider }]} />
                </View>
                <Button
                  variant="ghost"
                  size="lg"
                  fullWidth
                  style={{ backgroundColor: theme.surface, borderColor: theme.borderStrong }}
                  loading={googleLoading}
                  disabled={googleLoading || loading}
                  onPress={handleGoogle}
                  iconLeft={<GoogleMark size={18} />}
                >
                  Entrar ou criar com Google
                </Button>
              </>
            ) : null}
          </View>

          <View style={styles.footer}>
            <Text style={[styles.footerText, { color: theme.textSecondary }]}>Ainda não tem conta?</Text>
            <Pressable
              accessibilityRole="button"
              hitSlop={HitSlop}
              onPress={() => router.push('/(auth)/register')}
              style={styles.linkButton}
            >
              <Text style={[styles.linkText, { color: theme.primaryText }]}>Criar conta</Text>
            </Pressable>
          </View>

          <View style={styles.securityNote}>
            <Feather name="lock" size={13} color={theme.textSecondary} />
            <Text style={[styles.securityText, { color: theme.textSecondary }]}>Sessão protegida e acesso controlado por perfil</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1 },
  content: { flexGrow: 1, width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: Spacing[5], paddingBottom: Spacing[8], gap: Spacing[6] },
  navBar: { minHeight: 44, flexDirection: 'row', alignItems: 'center', marginLeft: -Spacing[2] },
  backButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingRight: Spacing[2] },
  backText: { ...TextStyles.body },
  titleBlock: { gap: Spacing[2] },
  title: { ...TextStyles.largeTitle, marginTop: Spacing[3] },
  subtitle: { ...TextStyles.subhead, maxWidth: 360 },
  form: { gap: Spacing[5] },
  passwordField: { gap: Spacing[2] },
  fieldLabel: { ...TextStyles.subhead, fontWeight: '600' },
  passwordInput: { minHeight: ComponentSize.input, borderRadius: SpacingAlias.radiusMd, borderWidth: 1, flexDirection: 'row', alignItems: 'center', paddingLeft: SpacingAlias.inputPadding },
  passwordText: { flex: 1, ...TextStyles.body, paddingVertical: Spacing[2] },
  passwordAction: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  linkButton: { minHeight: 44, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: Spacing[2] },
  linkText: { ...TextStyles.body },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing[3] },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth },
  dividerText: { ...TextStyles.footnote },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap' },
  footerText: { ...TextStyles.body },
  securityNote: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing[2] },
  securityText: { ...TextStyles.footnote, textAlign: 'center' },
});
