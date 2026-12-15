import React, { useMemo, useRef, useState } from 'react';
import {
  StyleSheet, Text, View, TextInput, Pressable,
  KeyboardAvoidingView, Platform, ScrollView,
} from 'react-native';
import type { TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { supabase } from '../../utils/supabase';
import { traduzirErroAuth } from '../../utils/authErrors';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useTheme } from '../../context/ThemeContext';
import { Button, FormField, IconTile, InsetGroup, InsetRow, StateBanner } from '../../components/ui';
import type { IconTileProps } from '../../components/ui';
import { ProductIdentity } from '../../components/brand';
import { TurnstileChallenge } from '../../components/TurnstileChallenge';
import { getTurnstileConfiguration } from '../../services/TurnstileService';
import { SignupOrganizationPicker, type SignupOrganization } from '../../components/auth/SignupOrganizationPicker';
import { ownerActionError } from '../../services/OwnerAdministrationService';
import { TextStyles } from '../../constants/Typography';
import { ComponentSize, HitSlop, Spacing, SpacingAlias } from '../../constants/Spacing';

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

const calcularForca = (s: string): 0 | 1 | 2 => {
  if (s.length < 8) return 0;
  return s.length >= 10 && /[^A-Za-z0-9]/.test(s) ? 2 : 1;
};

// ─── Texto LGPD ───────────────────────────────────────────────────────────────
const LGPD_SECTIONS = [
  {
    titulo: '1. Identificação do controlador',
    texto: 'O sistema TCS — Relatório de Risco é operado pela Defesa Civil Municipal, responsável pelo tratamento dos dados pessoais coletados neste aplicativo, nos termos da Lei nº 13.709/2018 (Lei Geral de Proteção de Dados — LGPD).',
  },
  {
    titulo: '2. Dados coletados',
    texto: 'Para o funcionamento do sistema, coletamos:\n\n• Identificação: nome completo, e-mail e número de telefone/WhatsApp\n• Localização: coordenadas GPS das edificações vistoriadas (não rastreamos sua localização de forma contínua)\n• Imagens: fotografias de edificações capturadas durante vistorias técnicas\n• Dados funcionais: registros de vistorias, laudos técnicos, logs de acesso e atividades no sistema',
  },
  {
    titulo: '3. Finalidade do tratamento',
    texto: 'Os dados são utilizados exclusivamente para:\n\n• Execução de vistorias técnicas e elaboração de laudos da Defesa Civil\n• Autenticação segura e controle de acesso ao sistema\n• Comunicação via WhatsApp para login e notificações operacionais\n• Auditoria de ações e rastreabilidade das atividades no sistema\n• Cumprimento de obrigações legais da Defesa Civil',
  },
  {
    titulo: '4. Base legal (LGPD)',
    texto: 'O tratamento é fundamentado no art. 7º da LGPD, incisos:\n\n• II — Cumprimento de obrigação legal ou regulatória pelo controlador\n• III — Execução de políticas públicas previstas em leis ou regulamentos\n• V — Execução de contrato do qual o titular seja parte',
  },
  {
    titulo: '5. Compartilhamento de dados',
    texto: 'Seus dados não são vendidos ou compartilhados com terceiros para fins comerciais. Podem ser compartilhados com:\n\n• Autoridades públicas quando exigido por determinação legal\n• Administradores municipais do sistema para fins de supervisão operacional',
  },
  {
    titulo: '6. Retenção dos dados',
    texto: 'Os dados são mantidos pelo período necessário ao cumprimento das finalidades descritas e conforme exigências legais aplicáveis à Defesa Civil, podendo se estender por até 5 (cinco) anos após o encerramento do vínculo funcional do usuário.',
  },
  {
    titulo: '7. Segurança',
    texto: 'Adotamos medidas técnicas e organizacionais de segurança, incluindo:\n\n• Autenticação com senha e controle de tentativas (rate limiting)\n• Criptografia em trânsito (TLS/HTTPS)\n• Controle de acesso por perfil (RBAC)\n• Logs de auditoria completos de todas as ações',
  },
  {
    titulo: '8. Seus direitos (art. 18 LGPD)',
    texto: 'Nos termos da LGPD, você tem direito a:\n\n• Confirmação da existência de tratamento e acesso aos seus dados\n• Correção de dados incompletos, inexatos ou desatualizados\n• Anonimização, bloqueio ou eliminação de dados desnecessários\n• Portabilidade dos dados a outro fornecedor de serviço\n• Revogação do consentimento, a qualquer momento\n• Informação sobre as entidades com as quais os dados foram compartilhados',
  },
  {
    titulo: '9. Permissões do aplicativo',
    texto: 'Para funcionamento completo, o aplicativo solicita acesso a:\n\n• Câmera: captura de fotografias de evidências nas vistorias técnicas\n• Localização: georreferenciamento das edificações inspecionadas\n• Notificações: recebimento de alertas operacionais e agendamentos',
  },
  {
    titulo: '10. Contato e exercício de direitos',
    texto: 'Para exercer seus direitos, solicitar esclarecimentos ou reportar incidentes relacionados ao tratamento de seus dados pessoais, entre em contato com o Encarregado de Proteção de Dados (DPO) do seu município através do administrador do sistema.\n\nAo prosseguir com o cadastro, você declara ter lido, compreendido e concordado integralmente com esta Política de Privacidade e os Termos de Uso do sistema TCS.',
  },
];

// ─── Tipo de etapa ────────────────────────────────────────────────────────────
type Etapa = 'form' | 'termos' | 'permissoes' | 'sucesso';
type AccountKind = 'individual' | 'individual_token' | 'municipal';

// ─── Permissão helper ─────────────────────────────────────────────────────────
type PermStatus = 'pendente' | 'concedida' | 'negada';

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
  const [senhaForca, setSenhaForca]         = useState<0 | 1 | 2>(0);
  const [showPassword, setShowPassword]     = useState(false);
  const [showConfirm, setShowConfirm]       = useState(false);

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

  // Permissões
  const [permCamera, setPermCamera]           = useState<PermStatus>('pendente');
  const [permLocalizacao, setPermLocalizacao] = useState<PermStatus>('pendente');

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
      } else setAccessSummary('Conta individual sem token. A contratação do plano é feita após o cadastro.');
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

  // ── Etapa 3: solicitar permissões ────────────────────────────────────────
  const solicitarCamera = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    setPermCamera(status === 'granted' ? 'concedida' : 'negada');
  };

  const solicitarLocalizacao = async () => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    setPermLocalizacao(status === 'granted' ? 'concedida' : 'negada');
  };

  const solicitarTodas = async () => {
    await Promise.all([solicitarCamera(), solicitarLocalizacao()]);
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
      <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
        <View style={styles.sucessoContainer}>
          <Feather name="check-circle" size={56} color={theme.successText} />
          <Text accessibilityRole="header" style={[styles.sucessoTitulo, { color: theme.text }]}>
            Conta criada
          </Text>
          <Text style={[styles.sucessoTexto, { color: theme.textSecondary }]}>
            {accountKind === 'individual' ? 'Conta criada. Confirme seu e-mail, se solicitado, e entre para continuar a contratação do plano.' : 'Conta criada com o token vinculado. Confirme seu e-mail, se solicitado, e entre. Convites administrativos podem depender de aprovação da organização.'}
          </Text>
          <Button variant="primary" size="lg" fullWidth onPress={() => router.replace('/(auth)/login')} style={styles.sucessoBotao}>
            Ir para o login
          </Button>
        </View>
      </SafeAreaView>
    );
  }

  // ─────────────────────────────────────────────────────────────────────────
  // RENDER: Permissões
  // ─────────────────────────────────────────────────────────────────────────
  if (etapa === 'permissoes') {
    const perms: { icon: IconTileProps['icon']; tile: NonNullable<IconTileProps['color']>; titulo: string; desc: string; status: PermStatus; solicitar: () => Promise<void> }[] = [
      {
        icon: 'camera',
        tile: 'blue',
        titulo: 'Câmera',
        desc: 'Fotografar evidências e edificações durante vistorias.',
        status: permCamera,
        solicitar: solicitarCamera,
      },
      {
        icon: 'map-pin',
        tile: 'teal',
        titulo: 'Localização',
        desc: 'Georreferenciar as edificações inspecionadas no mapa.',
        status: permLocalizacao,
        solicitar: solicitarLocalizacao,
      },
    ];

    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.header}>
            <BackButton onPress={() => setEtapa('termos')} />
            <StepIndicator etapa={3} />
          </View>

          <View style={styles.titleSection}>
            <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Permissões</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              O app precisa de acesso a alguns recursos do seu dispositivo para funcionar corretamente.
            </Text>
          </View>

          <View style={styles.form}>
            <InsetGroup separatorInset={58} style={styles.group}>
              {perms.map(p => (
                <InsetRow
                  key={p.titulo}
                  title={p.titulo}
                  subtitle={p.desc}
                  leading={<IconTile icon={p.icon} color={p.tile} />}
                  trailing={p.status === 'pendente' ? (
                    <Button variant="secondary" size="sm" onPress={p.solicitar} accessibilityLabel={`Permitir ${p.titulo.toLowerCase()}`}>
                      Permitir
                    </Button>
                  ) : (
                    <View accessible accessibilityLabel={p.status === 'concedida' ? 'Permissão concedida' : 'Permissão negada'}>
                      <Feather
                        name={p.status === 'concedida' ? 'check-circle' : 'x-circle'}
                        size={22}
                        color={p.status === 'concedida' ? theme.successText : theme.errorText}
                      />
                    </View>
                  )}
                />
              ))}
            </InsetGroup>

            {(permCamera === 'pendente' || permLocalizacao === 'pendente') && (
              <Button variant="secondary" size="lg" fullWidth onPress={solicitarTodas}>
                Permitir tudo de uma vez
              </Button>
            )}

            <StateBanner
              variant="info"
              title="Você pode mudar depois"
              description="Permissões negadas podem ser alteradas nos ajustes do sistema a qualquer momento."
            />

            {error && <ErrorBox msg={error} />}

            <Button variant="primary" size="lg" fullWidth loading={loading} onPress={handleRegistrar} disabled={loading}>
              Criar minha conta
            </Button>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ─────────────────────────────────────────────────────────────────────────
  // RENDER: Termos LGPD
  // ─────────────────────────────────────────────────────────────────────────
  if (etapa === 'termos') {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
        <View style={[styles.termosHeader, { borderBottomColor: theme.divider }]}>
          <View style={styles.header}>
            <BackButton disabled={loading} onPress={() => { setError(null); setEtapa('form'); }} />
            <StepIndicator etapa={2} />
          </View>
          <Text accessibilityRole="header" style={[styles.termosHeaderTitulo, { color: theme.text }]}>Política de privacidade</Text>
          <Text style={[styles.termosHeaderSub, { color: theme.textSecondary }]}>LGPD · Lei nº 13.709/2018</Text>
        </View>

        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.termosScroll}
          onScroll={({ nativeEvent }) => {
            const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
            const chegouFim = contentOffset.y + layoutMeasurement.height >= contentSize.height - 40;
            if (chegouFim) setTermosScrollado(true);
          }}
          scrollEventThrottle={16}
        >
          <InsetGroup header="Seu acesso" style={styles.termosAcesso}>
            <Text style={[styles.termosAcessoTexto, { color: theme.text }]}>{accessSummary}</Text>
          </InsetGroup>
          {LGPD_SECTIONS.map((s, i) => (
            <View key={i} style={styles.termosSection}>
              <Text accessibilityRole="header" style={[styles.termosTitulo, { color: theme.text }]}>{s.titulo}</Text>
              <Text style={[styles.termosTexto, { color: theme.textSecondary }]}>{s.texto}</Text>
            </View>
          ))}
          <View style={[styles.termosFim, { borderTopColor: theme.divider }]}>
            <Feather name="check-circle" size={16} color={theme.successText} />
            <Text style={[styles.termosFimText, { color: theme.textSecondary }]}>
              Fim do documento · Versão 1.0 · Abril/2026
            </Text>
          </View>
        </ScrollView>

        <View style={[styles.termosFooter, { backgroundColor: theme.surface, borderTopColor: theme.divider }]}>
          {!termosScrollado && (
            <Text style={[styles.termosAviso, { color: theme.textSecondary }]}>
              Role até o final para aceitar
            </Text>
          )}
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
        </View>
      </SafeAreaView>
    );
  }

  // ─────────────────────────────────────────────────────────────────────────
  // RENDER: Formulário (etapa 1)
  // ─────────────────────────────────────────────────────────────────────────
  const forcaCor = senhaForca === 0 ? theme.errorText : senhaForca === 1 ? theme.warningText : theme.successText;
  const forcaLabel = senhaForca === 0 ? 'Fraca' : senhaForca === 1 ? 'Média' : 'Forte';
  const senhasDiferentes = confirmarSenha.length > 0 && confirmarSenha !== senha;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <BackButton onPress={() => router.back()} />
            <StepIndicator etapa={1} />
          </View>

          <View style={styles.titleSection}>
            <ProductIdentity variant="compact" />
            <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Criar conta</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              Escolha como vai usar o aplicativo: por conta própria ou pela sua organização.
            </Text>
          </View>

          <View style={styles.form}>
            <InsetGroup header="Tipo de conta" separatorInset={58} style={styles.group}>
              <ChoiceRow
                title="Conta profissional"
                description="Sem token: contratar plano após o cadastro."
                icon="user"
                tile="blue"
                selected={accountKind === 'individual'}
                onPress={() => {
                  setAccountKind('individual');
                  setToken('');
                  setError(null);
                }}
              />
              <ChoiceRow
                title="Individual com token"
                description="Criar conta com o acesso já liberado."
                icon="key"
                tile="teal"
                selected={accountKind === 'individual_token'}
                onPress={() => { setAccountKind('individual_token'); setError(null); }}
              />
              <ChoiceRow
                title="Pela minha organização"
                description="Requer convite da organização."
                icon="briefcase"
                tile="indigo"
                selected={accountKind === 'municipal'}
                onPress={() => { setAccountKind('municipal'); setError(null); }}
              />
            </InsetGroup>

            {accountKind === 'individual_token' ? (
              <FormField
                label="Token individual recebido"
                accessibilityLabel="Token individual"
                value={individualToken}
                onChangeText={value => { setIndividualToken(value.toUpperCase().replace(/\s/g, '')); setError(null); }}
                placeholder="IND-…"
                autoCapitalize="characters"
                autoCorrect={false}
                autoComplete="off"
                maxLength={36}
                helperText="O token é validado antes de continuar e usado somente quando a conta for criada."
              />
            ) : null}
            {accountKind === 'municipal' ? <SignupOrganizationPicker value={organization} onChange={value => { setOrganization(value); setToken(''); setError(null); }} /> : null}
            {accountKind === 'municipal' && (
              <FormField
                label="Convite municipal"
                placeholder="XXXX-XXXX-XXXX"
                value={token}
                onChangeText={t => {
                  const formatted = formatarToken(t);
                  setToken(formatted);
                }}
                autoCapitalize="characters"
                autoCorrect={false}
                autoComplete="off"
                inputStyle={styles.tokenInput}
                helperText="Ao continuar, verificaremos se o token pertence à organização selecionada e pode ser usado neste cadastro."
              />
            )}
            <Button label="Entrar em uma turma de treinamento" variant="secondary" fullWidth onPress={() => router.push('/(auth)/treinamento')} />

            <FormField
              label="Nome completo"
              placeholder="Maria Silva"
              value={nome}
              onChangeText={setNome}
              autoCapitalize="words"
              autoComplete="name"
              textContentType="name"
              returnKeyType="next"
              required
            />

            <FormField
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
              required
              error={emailJaCadastrado === true ? 'Este e-mail já está cadastrado. Utilize outro endereço.' : undefined}
              helperText={checkingEmail ? 'Verificando e-mail…' : undefined}
            />

            <FormField
              label="WhatsApp (opcional)"
              placeholder="(11) 99999-9999"
              value={telefone}
              onChangeText={t => setTelefone(formatarTelefone(t))}
              keyboardType="phone-pad"
              textContentType="telephoneNumber"
              autoComplete="tel"
              helperText="Número do Brasil (+55), com DDD. Usado apenas para login via WhatsApp e nunca compartilhado com terceiros."
            />

            <PasswordField
              label="Senha"
              value={senha}
              onChangeText={v => { setSenha(v); setSenhaForca(calcularForca(v)); }}
              visible={showPassword}
              onToggle={() => setShowPassword(!showPassword)}
              helperText="Mínimo de 8 caracteres, com letras e números."
            >
              {senha.length > 0 && (
                <View style={styles.forcaRow} accessible accessibilityLabel={`Força da senha: ${forcaLabel}`}>
                  {[0, 1, 2].map(i => (
                    <View
                      key={i}
                      style={[styles.forcaBarra, { backgroundColor: i < senhaForca + 1 ? forcaCor : theme.border }]}
                    />
                  ))}
                  <Text style={[styles.forcaLabel, { color: forcaCor }]}>{forcaLabel}</Text>
                </View>
              )}
            </PasswordField>

            <PasswordField
              label="Confirmar senha"
              value={confirmarSenha}
              onChangeText={setConfirmarSenha}
              visible={showConfirm}
              onToggle={() => setShowConfirm(!showConfirm)}
              error={senhasDiferentes ? 'As senhas não coincidem.' : undefined}
              helperText={confirmarSenha.length > 0 && !senhasDiferentes ? 'As senhas conferem.' : undefined}
              helperColor={theme.successText}
            />

            {error && <ErrorBox msg={error} />}

            <Button variant="primary" size="lg" fullWidth loading={loading} onPress={handleValidarFormulario} disabled={loading}>
              Prosseguir para os termos
            </Button>

            <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={HitSlop} style={styles.linkBtn}>
              <Text style={[styles.linkText, { color: theme.primaryText }]}>Voltar ao login</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ─── Componentes auxiliares ────────────────────────────────────────────────────

function BackButton({ onPress, disabled }: { onPress: () => void; disabled?: boolean }) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel="Voltar"
      accessibilityState={{ disabled: Boolean(disabled) }}
      hitSlop={HitSlop}
      style={({ pressed }) => [styles.backButton, (pressed || disabled) && { opacity: 0.6 }]}
    >
      <Feather name="chevron-left" size={28} color={theme.primaryText} />
      <Text style={[styles.backText, { color: theme.primaryText }]}>Voltar</Text>
    </Pressable>
  );
}

function StepIndicator({ etapa }: { etapa: number }) {
  const { theme } = useTheme();
  return (
    <View style={styles.stepRow} accessible accessibilityLabel={`Etapa ${etapa} de 3`}>
      {[1, 2, 3].map(n => (
        <View
          key={n}
          style={[
            styles.stepDot,
            {
              width: n === etapa ? 20 : 7,
              backgroundColor: n <= etapa ? theme.primary : theme.border,
              opacity: n < etapa ? 0.4 : 1,
            },
          ]}
        />
      ))}
    </View>
  );
}

function ChoiceRow(props: {
  title: string;
  description: string;
  icon: IconTileProps['icon'];
  tile: NonNullable<IconTileProps['color']>;
  selected: boolean;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  return (
    <Pressable
      style={({ pressed }) => [styles.choice, pressed && { backgroundColor: theme.sunken }]}
      onPress={props.onPress}
      accessibilityRole="radio"
      accessibilityLabel={`${props.title}. ${props.description}`}
      accessibilityState={{ selected: props.selected, checked: props.selected }}
    >
      <IconTile icon={props.icon} color={props.tile} />
      <View style={styles.choiceCopy}>
        <Text style={[styles.choiceTitle, { color: theme.text }]}>{props.title}</Text>
        <Text style={[styles.choiceDescription, { color: theme.textSecondary }]}>{props.description}</Text>
      </View>
      {props.selected ? <Feather name="check" size={22} color={theme.primary} /> : null}
    </Pressable>
  );
}

function PasswordField(props: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  visible: boolean;
  onToggle: () => void;
  error?: string;
  helperText?: string;
  helperColor?: string;
  children?: React.ReactNode;
} & Pick<TextInputProps, 'returnKeyType' | 'onSubmitEditing'>) {
  const { theme } = useTheme();
  const support = props.error ?? props.helperText;
  return (
    <View style={styles.fieldGroup}>
      <Text style={[styles.label, { color: theme.text }]}>
        {props.label}<Text style={{ color: theme.errorText }}> *</Text>
      </Text>
      <View style={[styles.passwordInput, { backgroundColor: theme.surface, borderColor: props.error ? theme.error : theme.border }]}>
        <TextInput
          accessibilityLabel={props.label}
          accessibilityHint={support}
          style={[styles.passwordText, { color: theme.text }]}
          placeholder="••••••••"
          placeholderTextColor={theme.muted}
          value={props.value}
          onChangeText={props.onChangeText}
          secureTextEntry={!props.visible}
          textContentType="newPassword"
          autoComplete="new-password"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType={props.returnKeyType}
          onSubmitEditing={props.onSubmitEditing}
        />
        <Pressable
          onPress={props.onToggle}
          accessibilityRole="button"
          accessibilityLabel={props.visible ? `Ocultar ${props.label.toLowerCase()}` : `Mostrar ${props.label.toLowerCase()}`}
          hitSlop={HitSlop}
          style={styles.eyeIcon}
        >
          <Feather name={props.visible ? 'eye-off' : 'eye'} color={theme.textSecondary} size={20} />
        </Pressable>
      </View>
      {props.children}
      {support ? (
        <Text style={[styles.support, { color: props.error ? theme.errorText : props.helperColor ?? theme.textSecondary }]}>
          {support}
        </Text>
      ) : null}
    </View>
  );
}

function ErrorBox({ msg }: { msg: string }) {
  return <StateBanner variant="danger" title="Não foi possível continuar" description={msg} />;
}

// ─── Styles ────────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: Spacing[5], paddingBottom: Spacing[8] },
  header: {
    minHeight: 44, justifyContent: 'space-between', alignItems: 'center',
    flexDirection: 'row', marginLeft: -Spacing[2],
  },
  backButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingRight: Spacing[2] },
  backText: { ...TextStyles.body },
  stepRow: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  stepDot: { height: 7, borderRadius: 4 },
  titleSection: { marginTop: Spacing[3], marginBottom: Spacing[6], gap: Spacing[2] },
  title: { ...TextStyles.largeTitle, marginTop: Spacing[3] },
  subtitle: { ...TextStyles.subhead },
  form: { gap: Spacing[5] },
  group: { marginHorizontal: 0 },
  choice: { minHeight: 60, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12 },
  choiceCopy: { flex: 1, minWidth: 0 },
  choiceTitle: { ...TextStyles.body },
  choiceDescription: { ...TextStyles.subhead, marginTop: 1 },
  tokenInput: { letterSpacing: 2 },
  fieldGroup: { gap: Spacing[2] },
  label: { ...TextStyles.subhead, fontWeight: '600' },
  passwordInput: { minHeight: ComponentSize.input, borderRadius: SpacingAlias.radiusMd, borderWidth: 1, flexDirection: 'row', alignItems: 'center', paddingLeft: SpacingAlias.inputPadding },
  passwordText: { flex: 1, ...TextStyles.body, paddingVertical: Spacing[2] },
  eyeIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  support: { ...TextStyles.footnote },
  forcaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  forcaBarra: { flex: 1, height: 4, borderRadius: 2 },
  forcaLabel: { ...TextStyles.footnote, fontWeight: '600', minWidth: 44, textAlign: 'right' },
  linkBtn: { minHeight: 44, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: Spacing[2] },
  linkText: { ...TextStyles.body },
  sucessoContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: Spacing[6], width: '100%', maxWidth: 560, alignSelf: 'center', gap: Spacing[3] },
  sucessoTitulo: { ...TextStyles.title1, textAlign: 'center', marginTop: Spacing[2] },
  sucessoTexto: { ...TextStyles.body, textAlign: 'center' },
  sucessoBotao: { marginTop: Spacing[4] },

  /* Termos */
  termosHeader: { paddingHorizontal: Spacing[5], paddingBottom: Spacing[3], borderBottomWidth: StyleSheet.hairlineWidth, gap: 2 },
  termosHeaderTitulo: { ...TextStyles.title2, marginTop: Spacing[2] },
  termosHeaderSub: { ...TextStyles.footnote },
  termosScroll: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: Spacing[5], paddingTop: Spacing[5], paddingBottom: Spacing[8] },
  termosAcesso: { marginHorizontal: 0, marginBottom: Spacing[6] },
  termosAcessoTexto: { ...TextStyles.body, padding: 16 },
  termosSection: { marginBottom: Spacing[6] },
  termosTitulo: { ...TextStyles.headline, marginBottom: Spacing[2] },
  termosTexto: { ...TextStyles.callout },
  termosFim: { flexDirection: 'row', alignItems: 'center', gap: Spacing[2], borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing[4], marginTop: Spacing[2] },
  termosFimText: { ...TextStyles.footnote },
  termosFooter: {
    paddingHorizontal: Spacing[5], paddingTop: Spacing[4], paddingBottom: Spacing[5],
    borderTopWidth: StyleSheet.hairlineWidth, gap: Spacing[3],
  },
  termosAviso: { ...TextStyles.footnote, textAlign: 'center' },
  checkRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Spacing[3] },
  checkLabel: { flex: 1, ...TextStyles.subhead },
});
