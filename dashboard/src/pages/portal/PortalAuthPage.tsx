import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, Check, Eye, EyeOff, Loader2, MailCheck, UserX } from 'lucide-react';
import { GoogleMark } from '@/components/brand/GoogleMark';
import { EntryCard, EntryFrame, EntryHeading, EntryLoading, EntryStateIcon } from '@/pages/portal/EntryFrame';
import { TurnstileChallenge, turnstileEnabled } from '@/components/auth/TurnstileChallenge';
import { TermsPrivacyDialog } from '@/components/auth/TermsPrivacyDialog';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { usePortalAuth } from '@/contexts/PortalAuthContext';
import { safePortalDestination } from '@/lib/portal';
import { calcularForcaSenha, FORCA_CORES, FORCA_LABELS, validarSenha, SENHA_MAX } from '@/lib/passwordValidation';


export function PortalAuthPage({ mode }: { mode: 'sign-in' | 'sign-up' }) {
  const {
    access, entryContext, session, loading, signIn, signUp, signInWithGoogle,
    beginAffiliation, recordOnboardingEvent, signOut,
  } = usePortalAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [accountSwitchError, setAccountSwitchError] = useState<string | null>(null);
  const [switchingAccount, setSwitchingAccount] = useState(false);
  const [success, setSuccess] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [accountKind, setAccountKind] = useState<'individual' | 'municipal'>('individual');
  const [municipalToken, setMunicipalToken] = useState('');
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaRevision, setCaptchaRevision] = useState(0);
  const query = new URLSearchParams(location.search);
  const status = query.get('status');
  const returnTo = query.get('returnTo');
  const inviteReturn = returnTo && /^\/convite\/[a-f0-9]{48}$/i.test(returnTo) ? returnTo : null;

  useEffect(() => {
    if (status === 'sem-acesso') setMessage('Sua conta está autenticada, mas ainda não possui um portal ativo.');
    if (status === 'vinculo-inativo') setMessage('Seu vínculo municipal não está ativo. Fale com a coordenação.');
  }, [status]);

  useEffect(() => {
    if (session && !access) void recordOnboardingEvent('onboarding_viewed');
  }, [access, recordOnboardingEvent, session]);

  async function handleUseAnotherAccount() {
    setSwitchingAccount(true);
    setAccountSwitchError(null);
    try {
      await signOut();
      navigate('/entrar', { replace: true });
    } catch {
      setAccountSwitchError('Não foi possível sair. Esta sessão continua aberta; tente novamente.');
      setSwitchingAccount(false);
    }
  }

  if (loading) {
    return (
      <EntryFrame>
        <EntryCard><EntryLoading label="Confirmando seu acesso" hint="Estamos identificando seu perfil e o destino solicitado." /></EntryCard>
      </EntryFrame>
    );
  }

  if (!loading && !submitting && session && (
    entryContext?.accountKind === 'internal'
    || (!access && !entryContext)
  )) {
    return <Navigate to="/login" replace />;
  }
  if (!loading && !submitting && session && inviteReturn) {
    return <Navigate to={inviteReturn} replace />;
  }
  if (!loading && !submitting && access && status !== 'vinculo-inativo') {
    return <Navigate to={safePortalDestination(query.get('returnTo'), access.accountKind)} replace />;
  }

  if (!loading && session && access && status === 'vinculo-inativo') {
    return (
      <EntryFrame width={420}>
        <EntryCard className="text-center">
          <EntryStateIcon icon={UserX} tone="neutral" />
          <p className="text-xs font-semibold text-foreground">Acesso suspenso</p>
          <div className="mt-1"><EntryHeading title="Vínculo municipal inativo" description="Seu acesso à organização está suspenso ou foi removido. Fale com a coordenação municipal antes de tentar novamente." /></div>
          <p className="mt-5 rounded-xl border border-warning/30 bg-warning-soft p-3 text-left text-sm text-foreground" role="alert">
            Nenhum dado municipal foi carregado para esta sessão.
          </p>
          {accountSwitchError && <p className="mt-3 rounded-xl border border-destructive/30 bg-destructive-soft p-3 text-left text-sm text-foreground" role="alert">{accountSwitchError}</p>}
          <Button className="mt-5 h-11 w-full rounded-[10px] text-[15px] font-semibold" disabled={switchingAccount} onClick={() => void handleUseAnotherAccount()}>
            {switchingAccount ? 'Saindo…' : 'Sair e usar outra conta'}
          </Button>
        </EntryCard>
      </EntryFrame>
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (turnstileEnabled && !captchaToken) {
      setMessage('Conclua a verificação de segurança antes de continuar.');
      return;
    }
    if (mode === 'sign-up') {
      const senhaCheck = validarSenha(password);
      if (!senhaCheck.valido) {
        setMessage(senhaCheck.erro ?? 'Senha inválida.');
        return;
      }
      if (password !== confirmPassword) {
        setMessage('A confirmação de senha não corresponde.');
        return;
      }
      if (!termsAccepted) {
        setMessage('Aceite os Termos de Uso e a Política de Privacidade para criar sua conta.');
        return;
      }
    }
    setSubmitting(true);
    setMessage(null);
    const error = mode === 'sign-in'
      ? captchaToken
        ? await signIn(email, password, captchaToken)
        : await signIn(email, password)
      : captchaToken
        ? await signUp(name, email, password, query.get('plan'), captchaToken)
        : await signUp(name, email, password, query.get('plan'));
    if (error) {
      setSubmitting(false);
      setMessage(error);
      setCaptchaToken(null);
      setCaptchaRevision((value) => value + 1);
      return;
    }
    if (mode === 'sign-up') {
      setSubmitting(false);
      setSuccess(true);
      setMessage('Conta criada. Confirme o link enviado ao seu e-mail para continuar.');
      return;
    }
    const callback = new URLSearchParams({ source: 'portal' });
    if (returnTo) callback.set('returnTo', returnTo);
    navigate(`/auth/callback?${callback.toString()}`, { replace: true });
  }

  async function google() {
    if (mode === 'sign-up' && !termsAccepted) {
      setMessage('Aceite os Termos de Uso e a Política de Privacidade antes de continuar com o Google.');
      return;
    }
    setSubmitting(true);
    setMessage(null);
    const error = await signInWithGoogle();
    setSubmitting(false);
    if (error) setMessage(error);
  }

  async function activateCustomer() {
    if (!termsAccepted) return;
    if (accountKind === 'municipal' && !municipalToken.trim()) {
      setMessage('Informe o token municipal. Se ainda não o tiver, escolha continuar como agente individual.');
      return;
    }
    setSubmitting(true);
    setMessage(null);
    void recordOnboardingEvent('bootstrap_submitted');
    const bootstrapError = await beginAffiliation(accountKind, municipalToken);
    setSubmitting(false);
    if (bootstrapError) setMessage(bootstrapError);
  }

  if (!loading && session && !access) {
    return (
      <EntryFrame width={460} below={<p><Link className="font-semibold text-primary hover:underline" to="/planos">Consultar planos</Link></p>}>
        <EntryCard>
          <EntryStep current={2} name="Tipo de acesso" />
          <EntryHeading title="Defina como você usará o TCS" description="Sua identidade já foi confirmada. Escolha o tipo de acesso para abrir o ambiente certo." />
          <p className="mt-4 rounded-xl bg-background px-3.5 py-3 text-[13px] leading-[18px] text-muted-foreground" role="status">
            {lifecycleMessage(entryContext?.lifecycleState)} Se você recebeu convite municipal, abra novamente o link recebido.
          </p>
          <fieldset className="mt-4 grid gap-2.5 border-0 p-0">
            <legend className="sr-only">Tipo de cliente</legend>
            <AccountKindOption
              value="municipal"
              checked={accountKind === 'municipal'}
              disabled={false}
              title="Prefeitura ou órgão municipal"
              description="Tenho o token de vínculo enviado pela coordenação."
              onChange={(nextKind) => {
                setAccountKind(nextKind);
                void recordOnboardingEvent('account_kind_selected');
              }}
            />
            <AccountKindOption
              value="individual"
              checked={accountKind === 'individual'}
              disabled={entryContext?.individualBootstrapEnabled === false}
              title="Profissional individual"
              description="Vistorias em nome próprio."
              onChange={(nextKind) => {
                setAccountKind(nextKind);
                void recordOnboardingEvent('account_kind_selected');
              }}
            />
          </fieldset>
          {accountKind === 'municipal' && (
            <fieldset className="mt-4 grid gap-2 border-0 p-0">
              <legend className="sr-only">Token municipal</legend>
              <label className="block text-[13px] font-semibold leading-[18px]" htmlFor="portal-municipal-token">Token de vínculo</label>
              <Input id="portal-municipal-token" className="h-[42px] rounded-[10px] font-mono uppercase tracking-wider" value={municipalToken} onChange={(event) => setMunicipalToken(event.target.value.toUpperCase())} required />
              <p className="text-xs leading-[17px] text-muted-foreground">Sem um token válido, o cadastro fica em análise até a próxima tentativa. Sem vínculo, escolha profissional individual.</p>
            </fieldset>
          )}
          <label className="mt-4 flex min-h-11 cursor-pointer items-start gap-3 text-sm text-muted-foreground">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
              checked={termsAccepted}
              onChange={(event) => {
                setTermsAccepted(event.target.checked);
                if (event.target.checked) void recordOnboardingEvent('terms_accepted');
              }}
            />
            Aceito os Termos de Uso e a Política de Privacidade vigentes.
          </label>
          {message && <p className="mt-3 rounded-xl border border-destructive/30 bg-destructive-soft p-3 text-sm text-foreground" role="alert">{message}</p>}
          {accountSwitchError && <p className="mt-3 rounded-xl border border-destructive/30 bg-destructive-soft p-3 text-sm text-foreground" role="alert">{accountSwitchError}</p>}
          <Button
            className="mt-4 h-11 w-full rounded-[10px] text-[15px] font-semibold"
            aria-busy={submitting}
            disabled={!termsAccepted || submitting || (
              accountKind === 'individual'
                ? entryContext?.individualBootstrapEnabled === false
                : false
            )}
            onClick={() => void activateCustomer()}
          >
            {submitting && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            {submitting ? 'Preparando…' : accountKind === 'individual' ? 'Continuar como profissional individual' : 'Validar token municipal'}
          </Button>
          <div className="mt-3 text-center">
            <button type="button" className="inline-flex min-h-11 items-center rounded-md px-2 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 lg:min-h-9" disabled={submitting || switchingAccount} onClick={() => void handleUseAnotherAccount()}>
              {switchingAccount ? 'Saindo…' : 'Sair e usar outra conta'}
            </button>
          </div>
        </EntryCard>
      </EntryFrame>
    );
  }

  const isSignIn = mode === 'sign-in';
  const below = success ? undefined : (
    <>
      <p>
        {isSignIn ? 'Ainda não tem uma conta? ' : 'Já possui uma conta? '}
        <Link className="font-semibold text-primary hover:underline" to={`${isSignIn ? '/criar-conta' : '/entrar'}${location.search}`}>
          {isSignIn ? 'Criar conta' : 'Entrar'}
        </Link>
      </p>
      {isSignIn && <p className="text-[13px]">Equipe TCS? <Link className="text-primary hover:underline" to="/login">Entrar no console</Link></p>}
    </>
  );

  return (
    <EntryFrame width={isSignIn ? 400 : 460} below={below}>
      <EntryCard>
        {!isSignIn && !success && <EntryStep current={1} name="Dados de acesso" />}
        {success ? (
          <div className="text-center" role="status">
            <EntryStateIcon icon={MailCheck} />
            <EntryHeading title="Confirme seu e-mail" description={message ?? undefined} />
            <p className="mt-4 rounded-xl bg-background px-3.5 py-3 text-left text-[13px] leading-[18px] text-muted-foreground">
              Abra a mensagem do TCS no mesmo dispositivo. Se não aparecer, confira a caixa de spam antes de tentar novamente.
            </p>
            <Button asChild className="mt-5 h-11 w-full rounded-[10px] text-[15px] font-semibold"><Link to={`/entrar${location.search}`}>Ir para o login</Link></Button>
          </div>
        ) : (
          <>
            <EntryHeading
              title={isSignIn ? 'Acesse seu portal' : 'Crie seu acesso'}
              description={isSignIn
                ? 'Entre com sua conta individual ou com o e-mail do seu vínculo municipal.'
                : 'Informe seus dados. Depois de confirmar o e-mail, você escolhe como vai usar o TCS.'}
            />
            <form className="mt-4 space-y-4" onSubmit={submit} aria-busy={submitting}>
              {!isSignIn && (
                <div>
                  <label className={fieldLabel} htmlFor="portal-name">Nome completo</label>
                  <Input id="portal-name" className={fieldInput} autoComplete="name" placeholder="Como aparece nos laudos" value={name} onChange={(event) => setName(event.target.value)} minLength={2} required />
                </div>
              )}
              <div>
                <label className={fieldLabel} htmlFor="portal-email">E-mail</label>
                <Input id="portal-email" className={fieldInput} type="email" autoComplete="email" placeholder={isSignIn ? 'nome@prefeitura.gov.br' : 'nome@exemplo.com.br'} value={email} onChange={(event) => setEmail(event.target.value)} required />
              </div>
              <div className={isSignIn ? '' : 'grid gap-4 sm:grid-cols-2 sm:gap-3'}>
                <div>
                  <label className={fieldLabel} htmlFor="portal-password">Senha</label>
                  <span className="relative block">
                    <Input id="portal-password" className={`${fieldInput} pr-11`} type={showPassword ? 'text' : 'password'} autoComplete={isSignIn ? 'current-password' : 'new-password'} placeholder={isSignIn ? 'Sua senha' : 'Mínimo de 8'} value={password} onChange={(event) => setPassword(event.target.value)} maxLength={SENHA_MAX} required />
                    <PasswordToggle shown={showPassword} onToggle={() => setShowPassword((value) => !value)} />
                  </span>
                </div>
                {!isSignIn && (
                  <div>
                    <label className={fieldLabel} htmlFor="portal-confirm-password">Confirmar senha</label>
                    <span className="relative block">
                      <Input id="portal-confirm-password" className={`${fieldInput} pr-11`} type={showPassword ? 'text' : 'password'} autoComplete="new-password" placeholder="Repita a senha" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} maxLength={SENHA_MAX} required />
                      <PasswordToggle shown={showPassword} onToggle={() => setShowPassword((value) => !value)} />
                    </span>
                  </div>
                )}
              </div>
              {!isSignIn && (
                <div className="-mt-2 space-y-1.5 text-xs leading-[17px]">
                  <p className="text-muted-foreground">Mínimo de 8 caracteres, com letra e número.</p>
                  {password && (
                    <p className="flex items-center gap-2 font-medium" aria-live="polite">
                      <span className="inline-block h-1.5 w-24 overflow-hidden rounded-full bg-secondary">
                        <span className="block h-full rounded-full transition-all" style={{ width: `${((calcularForcaSenha(password) + 1) / 3) * 100}%`, backgroundColor: FORCA_CORES[calcularForcaSenha(password)] }} />
                      </span>
                      <span className="text-foreground">{FORCA_LABELS[calcularForcaSenha(password)]}</span>
                    </p>
                  )}
                  {confirmPassword && password !== confirmPassword && <p className="flex items-center gap-1.5 text-destructive"><AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />As senhas não correspondem.</p>}
                </div>
              )}
              {isSignIn && (
                <div className="-mt-2 flex justify-end">
                  <Link className="inline-flex min-h-11 items-center text-[13px] font-semibold text-primary hover:underline lg:min-h-8" to={`/recuperar-senha${location.search}`}>Esqueci minha senha</Link>
                </div>
              )}
              {message && <div className="rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-foreground" role="alert">{message}</div>}
              {!isSignIn && (
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground">
                  <label htmlFor="portal-terms" className="inline-flex min-h-11 cursor-pointer items-center gap-3 lg:min-h-0">
                    <input
                      type="checkbox"
                      id="portal-terms"
                      aria-label="Li e aceito os Termos de Uso e a Política de Privacidade vigentes."
                      className="h-4 w-4 shrink-0 accent-primary"
                      checked={termsAccepted}
                      onChange={(event) => setTermsAccepted(event.target.checked)}
                    />
                    <span>Li e aceito os</span>
                  </label>
                  <TermsPrivacyDialog document="terms" />
                  <span className="cursor-default">e a</span>
                  <TermsPrivacyDialog document="privacy" />
                  <label htmlFor="portal-terms" className="inline-flex min-h-11 cursor-pointer items-center lg:min-h-0">vigentes.</label>
                </div>
              )}
              {turnstileEnabled && <TurnstileChallenge key={captchaRevision} onToken={setCaptchaToken} />}
              <Button type="submit" className="h-11 w-full rounded-[10px] text-[15px] font-semibold" disabled={submitting || (!isSignIn && !termsAccepted) || (turnstileEnabled && !captchaToken)}>
                {submitting && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                {submitting ? 'Aguarde…' : isSignIn ? 'Entrar no portal' : 'Criar conta'}
              </Button>
            </form>
            <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />ou<span className="h-px flex-1 bg-border" /></div>
            <Button variant="outline" className="h-11 w-full rounded-[10px] text-[15px] font-semibold" onClick={() => void google()} disabled={submitting || (!isSignIn && !termsAccepted)} aria-busy={submitting}>
              <GoogleMark />
              Continuar com Google
            </Button>
          </>
        )}
      </EntryCard>
    </EntryFrame>
  );
}

const fieldLabel = 'mb-1.5 block text-[13px] font-semibold leading-[18px]';
const fieldInput = 'h-[42px] rounded-[10px] text-[15px] max-lg:h-11';

function PasswordToggle({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="absolute right-0.5 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-lg:h-11 max-lg:w-11" onClick={onToggle} aria-label={shown ? 'Ocultar senha' : 'Mostrar senha'}>
      {shown ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
    </button>
  );
}

function EntryStep({ current, name }: { current: 1 | 2; name: string }) {
  return (
    <div className="mb-5">
      <div className="mb-2 flex items-center justify-between text-xs font-semibold text-muted-foreground">
        <span>Etapa {current} de 2</span>
        <span>{name}</span>
      </div>
      <span className="block h-1 overflow-hidden rounded bg-secondary" aria-hidden="true">
        <span className="block h-full rounded bg-primary" style={{ width: current === 1 ? '50%' : '100%' }} />
      </span>
    </div>
  );
}

function AccountKindOption({
  value,
  checked,
  disabled,
  title,
  description,
  onChange,
}: {
  value: 'individual' | 'municipal';
  checked: boolean;
  disabled: boolean;
  title: string;
  description: string;
  onChange: (value: 'individual' | 'municipal') => void;
}) {
  return (
    <label
      className={`flex min-h-11 items-start gap-3 rounded-xl border p-3.5 text-left outline-none focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 ${checked ? 'border-primary bg-primary/10' : 'border-border bg-card'} ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
    >
      <input
        type="radio"
        name="account-kind"
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={() => onChange(value)}
        className="sr-only"
      />
      <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${checked ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/60'}`} aria-hidden="true">
        {checked && <Check className="h-3 w-3" strokeWidth={3} />}
      </span>
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold leading-5">{title}</span>
        <span className="mt-0.5 block text-[13px] leading-[18px] text-muted-foreground">{description}</span>
      </span>
    </label>
  );
}

function lifecycleMessage(state?: string) {
  const messages: Record<string, string> = {
    creating: 'Finalize os dados iniciais para criar seu acesso.',
    under_review: 'Seu cadastro está em análise e pode ser retomado aqui.',
    trial: 'Seu acesso individual está ativo.',
    contracting_pending: 'A operação aguarda a liberação pela equipe TCS.',
    active: 'Seu cliente está ativo.',
    blocked: 'O cadastro está bloqueado para novas alterações.',
  };
  return messages[state ?? 'creating'] ?? messages.creating;
}
