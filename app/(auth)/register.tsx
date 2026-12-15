import React, { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, Pressable } from 'react-native';
import { supabase } from '../../utils/supabase';
import { traduzirErroAuth } from '../../utils/authErrors';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useTheme } from '../../context/ThemeContext';
import { Button, FormField, InsetGroup, Segmented, StateBanner } from '../../components/ui';
import { AuthScreen } from '../../components/auth/AuthScreen';
import { PasswordChecklist, PasswordRow } from '../../components/auth/PasswordRow';
import { PrivacyPolicyCard } from '../../components/auth/PrivacyPolicyCard';
import { TurnstileChallenge } from '../../components/TurnstileChallenge';
import { getTurnstileConfiguration } from '../../services/TurnstileService';
import { SignupOrganizationPicker, type SignupOrganization } from '../../components/auth/SignupOrganizationPicker';
import { ownerActionError } from '../../services/OwnerAdministrationService';
import { TextStyles } from '../../constants/Typography';
import { HitSlop, Spacing } from '../../constants/Spacing';

function signupError(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : (cause as { message?: string })?.message || 'Não foi possível concluir. Tente novamente.';
  const messages: Record<string, string> = {
    invitation_organization_mismatch: 'Este token não pertence à organização selecionada. Volte e confira a organização ou o código.',
    organization_unavailable: 'Esta organização não está habilitada. Fale com o responsável pelo convite.',
    invalid_invitation: 'Convite inválido, vencido, revogado ou já utilizado. Solicite outro ao responsável.',
    invalid_or_expired_signup_claim: 'A confirmação do token venceu. Tente novamente para verificar o código.',
    'Database error saving new user': 'Não foi possível concluir o cadastro. O convite pode ter mudado ou sido usado. Tente novamente para verificar sua situação.',
  };
  return messages[message] || ownerActionError(new Error(traduzirErroAuth(message) || message));
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const formatarToken = (t: string) => {
  const l = t.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return (l.match(/.{1,4}/g) || []).join('-').substring(0, 14);
};

const formatarTelefone = (t: string) => {
  const d = t.replace(/\D/g, '').substring(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
};

// ─── Tipo de etapa ────────────────────────────────────────────────────────────
type Etapa = 'form' | 'termos' | 'sucesso';
type AccountKind = 'individual' | 'individual_token' | 'municipal';

interface SignupInviteClaimResult {
  signup_claim_nonce: string;
  expires_at: string;
}

// ─────────────────────────────────────────────────────────────────────────────
export default function RegisterScreen() {
  const { theme } = useTheme();

  // Etapa atual
  const [etapa, setEtapa] = useState<Etapa>('form');
  const [organization, setOrganization] = useState<SignupOrganization | null>(null);
  const [individualToken, setIndividualToken] = useState('');
  const [accessSummary, setAccessSummary] = useState('');
  const signupLock = useRef(false);
  const [accountKind, setAccountKind] = useState<AccountKind>('individual');

  // Dados do formulário
  const [token, setToken]                   = useState('');
  const [nome, setNome]                     = useState('');
  const [email, setEmail]                   = useState('');
  const [telefone, setTelefone]             = useState('');
  const [senha, setSenha]                   = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');

  // Estado de loading/erro
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState<string | null>(null);
  const [captchaAttempt, setCaptchaAttempt] = useState(0);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const turnstile = useMemo(() => getTurnstileConfiguration(), []);

  // Verificação inline de e-mail já cadastrado
  const [checkingEmail, setCheckingEmail]       = useState(false);
  const [emailJaCadastrado, setEmailJaCadastrado] = useState<boolean | null>(null);

  // Termos
  const [termosScrollado, setTermosScrollado] = useState(false);
  const [termosAceitos, setTermosAceitos]     = useState(false);


  // ── Verificar e-mail já cadastrado (onBlur) ─────────────────────────────
  // IMPORTANTE: verifica em AMBOS os lugares — public.users (app) e auth.users
  // (Supabase interno) — via RPC para evitar falso negativo na Etapa 1.
  const verificarEmail = async () => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    if (!email.trim() || !emailRegex.test(email.trim())) {
      setEmailJaCadastrado(null);
      return;
    }
    // Do not expose account existence prior to a real signup attempt.
    setCheckingEmail(false);
    setEmailJaCadastrado(null);
  };

  // ── Etapa 1: validar formulário e convite opcional ────────────────────────
  const handleValidarFormulario = async () => {
    if (!nome || !email || !senha || !confirmarSenha) {
      setError('Preencha todos os campos obrigatórios.');
      return;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    if (!emailRegex.test(email.trim())) {
      setError('Informe um endereço de e-mail válido.');
      return;
    }
    if (emailJaCadastrado === true) {
      setError('Este e-mail já está cadastrado. Utilize outro endereço.');
      return;
    }
    if (senha.length < 8) {
      setError('A senha deve ter no mínimo 8 caracteres.');
      return;
    }
    if (!/[a-zA-Z]/.test(senha) || !/[0-9]/.test(senha)) {
      setError('A senha deve conter letras e números.');
      return;
    }
    if (senha !== confirmarSenha) {
      setError('As senhas não coincidem. Verifique e tente novamente.');
      return;
    }
    if (accountKind === 'municipal' && !organization) { setError('Selecione a organização que enviou o convite.'); return; }
    if (accountKind === 'individual_token' && !/^IND-[A-F0-9]{32}$/i.test(individualToken.trim())) { setError('Cole a chave individual completa, começando com IND-.'); return; }
    if (accountKind === 'municipal' && token.trim().length !== 14) {
      setError('O convite municipal é obrigatório para este tipo de acesso.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      if (accountKind === 'individual_token') {
        const { data, error: claimError } = await supabase.rpc('prepare_individual_key_signup', { p_code: individualToken.trim().toUpperCase(), p_email: email.trim().toLowerCase() });
        if (claimError || !data?.individual_signup_nonce) throw new Error(claimError?.message || 'key_unavailable');
        setAccessSummary(`Conta individual: ${data.access_days} dias de acesso a partir da criação, sem cobrança automática por esta chave.`);
      } else if (accountKind === 'municipal') {
        const { error: claimError } = await supabase.rpc('prepare_organization_token_signup', { p_codigo: token.trim().toUpperCase(), p_email: email.trim().toLowerCase(), p_organization_id: organization?.id });
        if (claimError) throw claimError;
        setAccessSummary(`Acesso vinculado a ${organization?.name}. As permissões são definidas pelo convite.`);
      } else setAccessSummary('Conta individual, sem token. O cadastro não pede plano nem pagamento.');
      setEtapa('termos');
    } catch (e: any) {
      setError(signupError(e));
    } finally {
      setLoading(false);
    }
  };

  // ── Etapa 2: aceitar termos ──────────────────────────────────────────────
  const handleAceitarTermos = () => {
    // A criação da identidade não depende de câmera, localização ou
    // notificações. Cada permissão será solicitada na funcionalidade de uso.
    void handleRegistrar();
  };

  // ── Etapa 4: registrar ───────────────────────────────────────────────────
  const handleRegistrar = async () => {
    if (turnstile.enabled && !captchaToken) {
      setError('Conclua a verificação de segurança antes de criar sua conta.');
      return;
    }
    if (signupLock.current) return;
    signupLock.current = true;
    setLoading(true);
    setError(null);
    try {
      let claim: SignupInviteClaimResult | null = null;
      let individualNonce: string | null = null;
      if (accountKind === 'individual_token') {
        const { data, error: claimError } = await supabase.rpc('prepare_individual_key_signup', { p_code: individualToken.trim().toUpperCase(), p_email: email.trim().toLowerCase() });
        if (claimError || !data?.individual_signup_nonce) throw new Error(claimError?.message || 'key_unavailable');
        individualNonce = data.individual_signup_nonce;
      } else if (accountKind === 'municipal') {
        const { data, error: claimError } = await supabase.rpc('prepare_organization_token_signup', { p_codigo: token.trim().toUpperCase(), p_email: email.trim().toLowerCase(), p_organization_id: organization?.id });
        if (claimError || !data?.signup_claim_nonce) throw new Error(claimError?.message || 'invalid_invitation');
        claim = data;
      }

      const { data: authData, error: authError } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password: senha,
        options: {
          ...(captchaToken ? { captchaToken } : {}),
          data: {
            ...(individualNonce ? { individual_signup_nonce: individualNonce } : {}),
            name: nome,
            username: email.split('@')[0],
            phone: telefone ? `+55${telefone.replace(/\D/g, '')}` : null,
            ...(claim?.signup_claim_nonce
              ? { signup_claim_nonce: claim.signup_claim_nonce }
              : {}),
          },
        },
      });

      // Trata explicitamente o caso de e-mail já registrado no Auth
      if (authError) {
        const msg = authError.message?.toLowerCase() ?? '';
        if (msg.includes('user already registered') || msg.includes('already registered')) {
          throw new Error('Este e-mail já possui uma conta no sistema. Por favor, utilize a opção de login ou recuperação de senha.');
        }
        throw authError;
      }

      // Supabase às vezes retorna identities vazio quando o e-mail já existe
      // e a confirmação de e-mail está ativa — detecta esse caso silencioso.
      if (!authData.user || (authData.user.identities && authData.user.identities.length === 0)) {
        throw new Error('Este e-mail já possui uma conta no sistema. Por favor, utilize a opção de login.');
      }

      const uid = authData.user?.id;
      if (!uid) throw new Error('Falha ao criar conta. Tente novamente.');

      // O trigger valida e consome o claim, cria o perfil e, quando aplicável,
      // cria o membership na mesma transação do auth.users. Uma falha reverte
      // todo o signup, sem identidade órfã e sem compensação no cliente.

      await supabase.auth.signOut();
      setEtapa('sucesso');
    } catch (e: any) {
      setCaptchaToken(null); setCaptchaAttempt(value => value + 1);
      setError(signupError(e));
    } finally {
      signupLock.current = false;
      setLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // RENDER: Sucesso
  // ─────────────────────────────────────────────────────────────────────────
  if (etapa === 'sucesso') {
    return (
      <AuthScreen
        tile={{ icon: 'check-circle', color: 'green' }}
        title="Conta criada"
        subtitle={accountKind === 'individual' ? 'Conta criada. Confirme seu e-mail, se solicitado, e entre.' : 'Conta criada com o token vinculado. Confirme seu e-mail, se solicitado, e entre. Convites administrativos podem depender de aprovação da organização.'}
        footer={(
          <Button variant="primary" size="lg" fullWidth onPress={() => router.replace('/(auth)/login')}>
            Ir para o login
          </Button>
        )}
      />
    );
  }

  // ─────────────────────────────────────────────────────────────────────────
  // RENDER: Termos LGPD (etapa 2)
  // ─────────────────────────────────────────────────────────────────────────
  if (etapa === 'termos') {
    return (
      <AuthScreen
        backLabel="Voltar"
        onBack={() => { setError(null); setEtapa('form'); }}
        backDisabled={loading}
        step="2 de 3"
        tile={{ icon: 'shield', color: 'green' }}
        title="Termos e privacidade"
        onScroll={({ nativeEvent }) => {
          const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
          const chegouFim = contentOffset.y + layoutMeasurement.height >= contentSize.height - 40;
          if (chegouFim) setTermosScrollado(true);
        }}
        footer={(
          <>
            {!termosScrollado && (
              <Text style={[styles.termosAviso, { color: theme.textSecondary }]}>
                Role até o final para aceitar
              </Text>
            )}
            {/* O aceite continua marcado à mão: é o registro do aceite (decisão do Pedro antes de mudar). */}
            <Pressable
              style={[styles.checkRow, !termosScrollado && { opacity: theme.disabledOpacity }]}
              onPress={() => termosScrollado && setTermosAceitos(v => !v)}
              disabled={!termosScrollado}
              accessibilityRole="checkbox"
              accessibilityLabel="Li e concordo com a Política de Privacidade e os Termos de Uso"
              accessibilityHint={termosScrollado ? undefined : 'Role até o final do documento para habilitar'}
              accessibilityState={{ checked: termosAceitos, disabled: !termosScrollado }}
            >
              <Feather name={termosAceitos ? 'check-square' : 'square'} size={22} color={theme.primary} />
              <Text style={[styles.checkLabel, { color: theme.text }]}>
                Li e concordo com a Política de Privacidade e os Termos de Uso
              </Text>
            </Pressable>

            {turnstile.enabled ? (
              <TurnstileChallenge key={captchaAttempt} configuration={turnstile} onToken={setCaptchaToken} />
            ) : null}

            {error ? <ErrorBox msg={error} /> : null}
            <Button
              variant="primary"
              size="lg"
              fullWidth
              loading={loading}
              onPress={handleAceitarTermos}
              disabled={!termosAceitos || loading}
            >
              Aceitar e criar conta
            </Button>
          </>
        )}
      >
        <InsetGroup header="Seu acesso">
          <Text style={[styles.termosAcessoTexto, { color: theme.text }]}>{accessSummary}</Text>
        </InsetGroup>
        <PrivacyPolicyCard />
      </AuthScreen>
    );
  }

  // ─────────────────────────────────────────────────────────────────────────
  // RENDER: Formulário (etapa 1)
  // ─────────────────────────────────────────────────────────────────────────
  const chooseKind = (kind: AccountKind) => {
    setAccountKind(kind);
    if (kind === 'individual') setToken('');
    setError(null);
  };

  return (
    <AuthScreen
      backLabel="Cancelar"
      onBack={() => router.back()}
      step="1 de 3"
      tile={{ icon: 'user-plus', color: 'blue' }}
      title="Criar conta"
      footer={(
        <>
          {error && <ErrorBox msg={error} />}
          <Button variant="primary" size="lg" fullWidth loading={loading} onPress={handleValidarFormulario} disabled={loading}>
            Continuar
          </Button>
        </>
      )}
    >
      {/* A prancha tem duas opções; a chave individual (IND-…) é do app e continua aqui. */}
      <View style={styles.inset}>
        <Segmented
          accessibilityLabel="Tipo de conta"
          value={accountKind}
          onChange={chooseKind}
          options={[
            { value: 'individual', label: 'Profissional' },
            { value: 'individual_token', label: 'Com chave' },
            { value: 'municipal', label: 'Prefeitura' },
          ]}
        />
        <Text style={[styles.note, styles.kindNote, { color: theme.textSecondary }]}>
          {accountKind === 'individual'
            ? 'Sem token. O cadastro não pede plano nem pagamento.'
            : accountKind === 'individual_token'
              ? 'Criar conta com o acesso já liberado por uma chave individual.'
              : 'Requer convite da organização.'}
        </Text>
      </View>

      {accountKind === 'individual_token' ? (
        <View>
          <InsetGroup>
            <FormField
              variant="settings"
              label="Chave"
              accessibilityLabel="Token individual"
              value={individualToken}
              onChangeText={value => { setIndividualToken(value.toUpperCase().replace(/\s/g, '')); setError(null); }}
              placeholder="IND-…"
              autoCapitalize="characters"
              autoCorrect={false}
              autoComplete="off"
              maxLength={36}
              inputStyle={styles.leftInput}
            />
          </InsetGroup>
          <Text style={[styles.note, { color: theme.textSecondary }]}>O token é validado antes de continuar e usado somente quando a conta for criada.</Text>
        </View>
      ) : null}

      {accountKind === 'municipal' ? (
        <View style={styles.inset}>
          <SignupOrganizationPicker value={organization} onChange={value => { setOrganization(value); setToken(''); setError(null); }} />
        </View>
      ) : null}
      {accountKind === 'municipal' ? (
        <View>
          <InsetGroup>
            <FormField
              variant="settings"
              label="Convite"
              accessibilityLabel="Convite municipal"
              placeholder="XXXX-XXXX-XXXX"
              value={token}
              onChangeText={t => setToken(formatarToken(t))}
              autoCapitalize="characters"
              autoCorrect={false}
              autoComplete="off"
              inputStyle={[styles.leftInput, styles.tokenInput]}
            />
          </InsetGroup>
          <Text style={[styles.note, { color: theme.textSecondary }]}>Ao continuar, verificaremos se o token pertence à organização selecionada e pode ser usado neste cadastro.</Text>
        </View>
      ) : null}

      <View>
        <InsetGroup>
          <FormField
            variant="settings"
            label="Nome"
            accessibilityLabel="Nome completo"
            placeholder="Maria Silva"
            value={nome}
            onChangeText={setNome}
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
            returnKeyType="next"
            inputStyle={styles.leftInput}
          />
          <FormField
            variant="settings"
            label="E-mail"
            placeholder="nome@email.com"
            value={email}
            onChangeText={t => { setEmail(t); setEmailJaCadastrado(null); }}
            onBlur={verificarEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
            autoComplete="email"
            returnKeyType="next"
            inputStyle={styles.leftInput}
          />
          <FormField
            variant="settings"
            label="WhatsApp"
            accessibilityLabel="WhatsApp (opcional)"
            placeholder="Opcional"
            value={telefone}
            onChangeText={t => setTelefone(formatarTelefone(t))}
            keyboardType="phone-pad"
            textContentType="telephoneNumber"
            autoComplete="tel"
            inputStyle={styles.leftInput}
          />
        </InsetGroup>
        <Text style={[styles.note, { color: emailJaCadastrado === true ? theme.errorText : theme.textSecondary }]}>
          {emailJaCadastrado === true
            ? 'Este e-mail já está cadastrado. Utilize outro endereço.'
            : checkingEmail
              ? 'Verificando e-mail…'
              : 'Número do Brasil (+55), com DDD. Usado apenas para login via WhatsApp e nunca compartilhado com terceiros.'}
        </Text>
      </View>

      <View style={styles.passwordBlock}>
        <InsetGroup>
          <PasswordRow
            label="Senha"
            accessibilityHint="Mínimo de 8 caracteres, com letras e números."
            placeholder="Mínimo 8 caracteres"
            value={senha}
            onChangeText={setSenha}
            textContentType="newPassword"
            autoComplete="new-password"
          />
          <PasswordRow
            label="Confirmar"
            accessibilityLabel="Confirmar senha"
            placeholder="Repita a senha"
            value={confirmarSenha}
            onChangeText={setConfirmarSenha}
            textContentType="newPassword"
            autoComplete="new-password"
          />
        </InsetGroup>
        <PasswordChecklist password={senha} confirm={confirmarSenha} />
      </View>

      <Pressable onPress={() => router.push('/(auth)/treinamento')} accessibilityRole="button" hitSlop={HitSlop} style={styles.linkBtn}>
        <Text style={[styles.linkText, { color: theme.primaryText }]}>Entrar em uma turma de treinamento</Text>
      </Pressable>
    </AuthScreen>
  );
}

// ─── Componentes auxiliares ────────────────────────────────────────────────────

function ErrorBox({ msg }: { msg: string }) {
  return <StateBanner variant="danger" title="Não foi possível continuar" description={msg} />;
}

// ─── Styles ────────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  inset: { paddingHorizontal: Spacing[4] },
  note: { ...TextStyles.footnote, paddingHorizontal: Spacing[5], marginTop: 6 },
  kindNote: { paddingHorizontal: Spacing[1] },
  leftInput: { textAlign: 'left' },
  tokenInput: { letterSpacing: 2 },
  passwordBlock: { gap: Spacing[3] },
  linkBtn: { minHeight: 44, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: Spacing[2] },
  linkText: { ...TextStyles.subhead },

  /* Termos */
  termosAcessoTexto: { ...TextStyles.body, padding: 16 },
  termosAviso: { ...TextStyles.footnote, textAlign: 'center' },
  checkRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Spacing[3] },
  checkLabel: { flex: 1, ...TextStyles.subhead },
});
