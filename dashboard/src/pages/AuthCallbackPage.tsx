import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EntryCard, EntryFrame, EntryStateIcon } from '@/pages/portal/EntryFrame';
import {
  resolveAuthenticatedAccountEntry,
  resolveAuthCallbackSession,
} from '@/lib/account-entry';

const steps = [
  'Confirmar a autenticação segura',
  'Identificar seu perfil e seus vínculos',
  'Abrir o ambiente correto',
] as const;

const AUTHENTICATION_STEP_MS = 1200;
const PROFILE_STEP_MS = 1500;
const DESTINATION_STEP_MS = 1500;

function waitForVisibleStep(duration: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, duration);
  });
}

export function AuthCallbackPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [currentStep, setCurrentStep] = useState(0);
  const [destinationLabel, setDestinationLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const search = new URLSearchParams(location.search);
  const source = search.get('source');
  const googleAuthentication = search.get('provider') === 'google';
  const fallback = source === 'console' ? '/login' : '/entrar';
  const progress = Math.round(((currentStep + 1) / steps.length) * 100);

  useEffect(() => {
    let active = true;

    async function completeAuthentication() {
      try {
        const [session] = await Promise.all([
          resolveAuthCallbackSession(window.location.href),
          waitForVisibleStep(AUTHENTICATION_STEP_MS),
        ]);
        if (!active) return;
        setCurrentStep(1);

        const returnTo = new URLSearchParams(window.location.search).get('returnTo');
        const [entry] = await Promise.all([
          resolveAuthenticatedAccountEntry(session.user, returnTo),
          waitForVisibleStep(PROFILE_STEP_MS),
        ]);
        if (!active) return;

        setDestinationLabel(entry.label);
        setCurrentStep(2);
        await waitForVisibleStep(DESTINATION_STEP_MS);
        if (!active) return;
        navigate(entry.destination, { replace: true });
      } catch (cause) {
        if (!active) return;
        setError(cause instanceof Error
          ? cause.message
          : 'Não foi possível identificar seu acesso. Tente novamente.');
      }
    }

    void completeAuthentication();
    return () => { active = false; };
  }, [location.key, navigate]);

  return (
    <EntryFrame width={400} showBack={Boolean(error)}>
      <EntryCard>
        <div className="text-center" aria-live="polite">
          {error
            ? <EntryStateIcon icon={AlertCircle} tone="danger" />
            : <EntryStateIcon icon={Loader2} spin />}
          <h1 className="text-2xl font-bold leading-[30px]">
            {error
              ? 'Não foi possível concluir o acesso'
              : googleAuthentication
                ? 'Conectando ao Google'
                : 'Autenticando sua conta TCS'}
          </h1>
          <p className="mt-1.5 text-sm leading-5 text-muted-foreground">
            {error || (destinationLabel
              ? `Preparando ${destinationLabel.toLowerCase()} para você.`
              : googleAuthentication
                ? 'Validando sua conta Google e identificando o ambiente correto.'
                : 'Estamos validando sua sessão e identificando o ambiente correto.')}
          </p>
        </div>

        {!error && (
          <div className="mt-5">
            <div className="mb-2 flex items-center justify-between text-xs font-semibold text-muted-foreground">
              <span>Etapa {currentStep + 1} de {steps.length}</span>
              <span>{progress}%</span>
            </div>
            <div
              aria-label="Progresso da autenticação"
              aria-valuemax={100}
              aria-valuemin={0}
              aria-valuenow={progress}
              className="h-1 overflow-hidden rounded bg-secondary"
              role="progressbar"
            >
              <div
                className="h-full rounded bg-primary transition-[width] duration-500 motion-reduce:transition-none"
                style={{ width: `${progress}%` }}
              />
            </div>
            <ol className="mt-4 overflow-hidden rounded-xl bg-background" role="status">
              {steps.map((step, index) => {
                const label = googleAuthentication && index === 0
                  ? 'Confirmar a autorização da conta Google'
                  : step;
                const completed = index < currentStep;
                const running = index === currentStep;
                return (
                  <li key={step} className={`flex min-h-11 items-center gap-3 px-3.5 py-2 text-sm ${index > 0 ? 'border-t border-border/70' : ''}`}>
                    {completed ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                    ) : running ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />
                    ) : (
                      <span className="h-4 w-4 shrink-0 rounded-full border border-muted-foreground/50" aria-hidden="true" />
                    )}
                    <span className={running || completed ? 'text-foreground' : 'text-muted-foreground'}>{label}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        )}

        {error && (
          <Button asChild className="mt-5 h-11 w-full rounded-[10px] text-[15px] font-semibold"><Link to={fallback}>Voltar e tentar novamente</Link></Button>
        )}

        <p className="mt-5 flex items-start justify-center gap-2 text-center text-xs leading-[17px] text-muted-foreground">
          <ShieldCheck className="mt-px h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          Seu acesso é validado conforme seu perfil e suas permissões.
        </p>
      </EntryCard>
    </EntryFrame>
  );
}
