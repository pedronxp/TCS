import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { supabase } from '../../utils/supabase';
import { traduzirErroAuth } from '../../utils/authErrors';
import { recordLoginAttempt, getLoginBlockedUntil, clearLoginAttempts } from '../../utils/loginRateLimit';
import { registrarAuditoria } from '../../utils/auditLogger';
import { GoogleMark, ProductIdentity } from '../../components/brand';
import { TurnstileChallenge } from '../../components/TurnstileChallenge';
import { Button, FormField, InsetGroup, StateBanner } from '../../components/ui';
import { AuthScreen } from '../../components/auth/AuthScreen';
import { PasswordRow } from '../../components/auth/PasswordRow';
import { useTheme } from '../../context/ThemeContext';
import { TextStyles } from '../../constants/Typography';
import { HitSlop, Spacing } from '../../constants/Spacing';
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
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);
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
    <AuthScreen
      backLabel="Início"
      onBack={() => router.back()}
      hero={<ProductIdentity variant="mark" />}
      title="Entrar no TCS"
      subtitle="Use o e-mail cadastrado pela sua organização."
      centered
      footer={(
        <>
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
          {googleAvailable ? (
            <Button
              variant="secondary"
              size="lg"
              fullWidth
              style={{ backgroundColor: theme.surface, borderColor: theme.borderStrong, borderWidth: 1 }}
              labelStyle={{ color: theme.text }}
              loading={googleLoading}
              disabled={googleLoading || loading}
              onPress={handleGoogle}
              iconLeft={<GoogleMark size={18} />}
            >
              Continuar com Google
            </Button>
          ) : null}
          <View style={styles.footer}>
            <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>Recebeu um convite?</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Criar conta"
              hitSlop={HitSlop}
              onPress={() => router.push('/(auth)/register')}
              style={styles.inlineLink}
            >
              <Text style={[TextStyles.subhead, styles.strong, { color: theme.primaryText }]}>Criar conta</Text>
            </Pressable>
          </View>
        </>
      )}
    >
      <View style={styles.form}>
        <InsetGroup>
          <FormField
            variant="settings"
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
            onSubmitEditing={() => passwordRef.current?.focus()}
            inputStyle={styles.leftInput}
          />
          <PasswordRow
            ref={passwordRef}
            label="Senha"
            placeholder="Digite sua senha"
            value={password}
            onChangeText={setPassword}
            textContentType="password"
            autoComplete="current-password"
            returnKeyType="go"
            onSubmitEditing={handleLoginEmail}
          />
        </InsetGroup>

        <Pressable
          accessibilityRole="button"
          hitSlop={HitSlop}
          onPress={() => router.push('/(auth)/forgot-password')}
          style={styles.forgot}
        >
          <Text style={[TextStyles.subhead, { color: theme.primaryText }]}>Esqueceu a senha?</Text>
        </Pressable>

        {turnstile.enabled ? (
          <View style={styles.inset}>
            <TurnstileChallenge
              key={captchaRevision}
              configuration={turnstile}
              onToken={setCaptchaToken}
            />
          </View>
        ) : null}

        {error ? (
          <View style={styles.inset}>
            <StateBanner title="Não foi possível entrar" description={error} variant="danger" />
          </View>
        ) : null}

        <View style={styles.securityNote}>
          <Feather name="lock" size={13} color={theme.textSecondary} />
          <Text style={[styles.securityText, { color: theme.textSecondary }]}>Sessão protegida e acesso controlado por perfil</Text>
        </View>
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing[3] },
  // O FormField "settings" alinha o valor à direita; na prancha do login o e-mail começa junto do rótulo.
  leftInput: { textAlign: 'left' },
  forgot: { minHeight: 44, alignSelf: 'flex-end', justifyContent: 'center', paddingHorizontal: Spacing[5] },
  inset: { paddingHorizontal: Spacing[4] },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: Spacing[1] },
  inlineLink: { minHeight: 44, justifyContent: 'center' },
  strong: { fontWeight: '600' },
  securityNote: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing[2], paddingHorizontal: Spacing[5], marginTop: Spacing[2] },
  securityText: { ...TextStyles.footnote, textAlign: 'center' },
});
