import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Link2Off, Loader2, MailCheck, ShieldCheck } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { TurnstileChallenge, turnstileEnabled } from '@/components/auth/TurnstileChallenge';
import { supabase } from '@/lib/supabase';
import { EntryCard, EntryFacts, EntryFrame, EntryHeading, EntryLoading, EntryStateIcon } from '@/pages/portal/EntryFrame';

const RECOVERY_MARKER = 'tcs.portal.password-recovery';

export function PortalPasswordRecoveryPage({ mode }: { mode: 'request' | 'reset' }) {
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [revokeOthers, setRevokeOthers] = useState(true);
  const [validRecovery, setValidRecovery] = useState<boolean | null>(mode === 'request' ? true : null);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [done, setDone] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaRevision, setCaptchaRevision] = useState(0);
  const loginPath = `/entrar${location.search}`;
  const requestPath = `/recuperar-senha${location.search}`;

  useEffect(() => {
    if (mode !== 'reset') return;
    let cancelled = false;
    let attempts = 0;
    const maxAttempts = 15; // 15 * 200ms = 3s
    const verify = async (): Promise<boolean | null> => {
      const { data } = await supabase.auth.getSession();
      const raw = window.sessionStorage.getItem(RECOVERY_MARKER);
      // Session e marker ambos ausentes — recovery ainda em load, aguarda
      if (!data.session && !raw) return null;
      if (!data.session || !raw) return false;
      try {
        const marker = JSON.parse(raw) as { userId: string; expiresAt: number };
        return marker.userId === data.session.user.id && marker.expiresAt > Date.now();
      } catch {
        return false;
      }
    };
    const interval = window.setInterval(() => {
      attempts++;
      void verify().then((valid) => {
        if (cancelled) return;
        if (valid !== null || attempts >= maxAttempts) {
          window.clearInterval(interval);
          setValidRecovery(valid ?? false);
        }
      });
    }, 200);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [mode]);

  async function request(event: FormEvent) {
    event.preventDefault();
    if (turnstileEnabled && !captchaToken) {
      setMessage('Conclua a verificação de segurança antes de continuar.');
      return;
    }
    setSubmitting(true);
    setMessage(null);
    const normalizedEmail = email.trim().toLowerCase();
    const flags = await supabase.rpc('get_public_auth_capabilities');
    const publicFlags = flags.data as { password_recovery?: boolean } | null;
    if (flags.error || publicFlags?.password_recovery !== true) {
      setSubmitting(false);
      setMessage('A recuperação de senha está temporariamente indisponível.');
      return;
    }
    const recovery = await supabase.functions.invoke('password-recovery-request', {
      body: {
        email: normalizedEmail,
        ...(captchaToken ? { captchaToken } : {}),
      },
    });
    if (recovery.error) {
      const status = (recovery.error as { context?: Response }).context?.status;
      setSubmitting(false);
      setCaptchaToken(null);
      setCaptchaRevision((value) => value + 1);
      if (status === 429) {
        setMessage('Muitas tentativas de recuperação. Aguarde alguns minutos e tente novamente.');
        return;
      }
      setMessage('Não foi possível enviar a solicitação agora. Tente novamente em instantes.');
      return;
    }
    setSubmitting(false);
    setSent(true);
  }

  async function reset(event: FormEvent) {
    event.preventDefault();
    if (!validRecovery) return;
    if (password.length < 8 || password !== confirmation) {
      setMessage('Use ao menos 8 caracteres e confirme a mesma senha.');
      return;
    }
    setSubmitting(true);
    setMessage(null);
    const update = await supabase.auth.updateUser({ password });
    if (update.error) {
      setSubmitting(false);
      setMessage('O link expirou ou não foi possível atualizar a senha.');
      return;
    }
    const audit = await supabase.rpc('record_password_recovery_completed', {
      p_other_sessions_revoked: revokeOthers,
    });
    // A senha já foi trocada: falha no registro não vira "não foi possível".
    if (audit.error) console.warn('[recovery] registro de segurança não gravado', audit.error.message);
    if (revokeOthers) await supabase.auth.signOut({ scope: 'others' });
    window.sessionStorage.removeItem(RECOVERY_MARKER);
    await supabase.auth.signOut({ scope: 'local' });
    setSubmitting(false);
    setDone(true);
  }

  const isRequest = mode === 'request';
  const fieldLabel = 'mb-1.5 block text-[13px] font-semibold leading-[18px]';
  const fieldInput = 'h-[42px] rounded-[10px] text-[15px] max-lg:h-11';
  const primary = 'h-11 w-full rounded-[10px] text-[15px] font-semibold';
  const below = done ? undefined : <p><Link className="font-semibold text-primary hover:underline" to={loginPath}>Voltar ao login</Link></p>;

  return (
    <EntryFrame width={420} below={below}>
      <EntryCard>
        {done ? (
          <div className="text-center" role="status">
            <EntryStateIcon icon={CheckCircle2} tone="success" />
            <EntryHeading title="Senha alterada" description="Use a nova senha para entrar no portal e no aplicativo." />
            {revokeOthers && <p className="mt-3 text-[13px] text-muted-foreground">As outras sessões foram encerradas.</p>}
            <Button asChild className={`mt-5 ${primary}`}><Link to={loginPath}>Ir para o login</Link></Button>
          </div>
        ) : sent ? (
          <RecoverySent email={email.trim().toLowerCase()} onRequestAgain={() => { setSent(false); setMessage(null); }} />
        ) : isRequest ? (
          <>
            <EntryHeading title="Recuperar acesso" description="Informe o e-mail da sua conta. Enviaremos um link seguro para criar uma nova senha." />
            <form className="mt-4 space-y-4" onSubmit={request} aria-busy={submitting}>
              <div>
                <label className={fieldLabel} htmlFor="recovery-email">E-mail</label>
                <Input id="recovery-email" className={fieldInput} type="email" autoComplete="email" placeholder="nome@prefeitura.gov.br" value={email} onChange={(event) => setEmail(event.target.value)} required />
              </div>
              {message && <p className="rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-foreground" role="alert">{message}</p>}
              {turnstileEnabled && <TurnstileChallenge key={captchaRevision} onToken={setCaptchaToken} />}
              <Button type="submit" className={primary} disabled={submitting || (turnstileEnabled && !captchaToken)}>
                {submitting && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                {submitting ? 'Enviando…' : 'Enviar link seguro'}
              </Button>
              <p className="flex items-start gap-2 text-xs leading-[17px] text-muted-foreground">
                <ShieldCheck className="mt-px h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span>Por segurança, a resposta não confirma se um e-mail está cadastrado. O link expira e só pode ser usado uma vez.</span>
              </p>
            </form>
          </>
        ) : validRecovery === null ? (
          <EntryLoading label="Validando seu link de recuperação…" />
        ) : !validRecovery ? (
          <div className="text-center">
            <EntryStateIcon icon={Link2Off} tone="neutral" />
            <h1 className="text-2xl font-bold leading-[30px]">Link indisponível</h1>
            <p className="mt-1.5 text-sm leading-5 text-muted-foreground" role="alert">Este link é inválido, expirou ou já foi utilizado. Solicite um novo para continuar.</p>
            <Button asChild className={`mt-5 ${primary}`}><Link to={requestPath}>Solicitar outro link</Link></Button>
          </div>
        ) : (
          <>
            <EntryHeading title="Crie uma nova senha" description="Use pelo menos 8 caracteres. A alteração só vale nesta sessão de recuperação." />
            <form className="mt-4 space-y-4" onSubmit={reset} aria-busy={submitting}>
              <PasswordField id="recovery-password" label="Nova senha" value={password} show={showPasswords} onChange={setPassword} />
              <PasswordField id="recovery-confirmation" label="Confirmar senha" value={confirmation} show={showPasswords} onChange={setConfirmation} />
              <button
                type="button"
                className="-mt-1 inline-flex min-h-10 items-center gap-2 rounded-md text-[13px] font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => setShowPasswords((value) => !value)}
                aria-label={showPasswords ? 'Ocultar senhas' : 'Mostrar senhas'}
              >
                {showPasswords ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                {showPasswords ? 'Ocultar senhas' : 'Mostrar senhas'}
              </button>
              <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl bg-background p-3.5 text-[13px] leading-[18px] text-muted-foreground">
                <input className="mt-0.5 h-4 w-4 shrink-0 accent-primary" type="checkbox" checked={revokeOthers} onChange={(event) => setRevokeOthers(event.target.checked)} />
                <span><span className="block text-[15px] font-semibold leading-5 text-foreground">Encerrar outras sessões</span>Recomendado se você não reconhece o motivo da troca.</span>
              </label>
              {message && <p className="rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-foreground" role="alert">{message}</p>}
              <Button type="submit" className={primary} disabled={submitting}>
                {submitting && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                {submitting ? 'Salvando…' : 'Salvar nova senha'}
              </Button>
            </form>
          </>
        )}
      </EntryCard>
    </EntryFrame>
  );
}

function PasswordField({ id, label, value, show, onChange }: { id: string; label: string; value: string; show: boolean; onChange: (value: string) => void }) {
  return (
    <div>
      <label className="mb-1.5 block text-[13px] font-semibold leading-[18px]" htmlFor={id}>{label}</label>
      <Input id={id} className="h-[42px] rounded-[10px] text-[15px] max-lg:h-11" type={show ? 'text' : 'password'} autoComplete="new-password" minLength={8} value={value} onChange={(event) => onChange(event.target.value)} required />
    </div>
  );
}

function RecoverySent({ email, onRequestAgain }: { email: string; onRequestAgain: () => void }) {
  return (
    <div className="text-center" role="status">
      <EntryStateIcon icon={MailCheck} />
      <EntryHeading title="Verifique seu e-mail" description="Se existir uma conta elegível, o link foi enviado para" />
      {email && <p className="mt-1 break-all text-[15px] font-semibold">{email}</p>}
      <div className="mt-4 text-left">
        <EntryFacts rows={[
          { label: 'Uso', value: 'Uma única vez' },
          { label: 'Chegada', value: 'Pode levar alguns minutos' },
        ]} />
      </div>
      <p className="mt-3 text-left text-[13px] leading-[18px] text-muted-foreground">Confira também a caixa de spam.</p>
      <button type="button" className="mt-4 inline-flex min-h-11 items-center rounded-md px-2 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:min-h-9" onClick={onRequestAgain}>Solicitar outro link</button>
      <p className="mt-2 flex items-start justify-center gap-2 text-xs leading-[17px] text-muted-foreground"><KeyRound className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />Não compartilhe o link recebido. A equipe TCS nunca pede sua senha.</p>
    </div>
  );
}
