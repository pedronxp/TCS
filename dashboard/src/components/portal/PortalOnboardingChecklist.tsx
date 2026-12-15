import { useState } from 'react';
import { Check, ChevronDown, Circle, Loader2, Settings2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { usePortalAuth } from '@/contexts/PortalAuthContext';
import { supabase } from '@/lib/supabase';
import { portalHome } from '@/lib/portal';
import type { CustomerOnboardingItem, PortalAccessContext } from '@/types/portal';

interface OnboardingStep {
  key: CustomerOnboardingItem;
  label: string;
  description: string;
}

const baseSteps: OnboardingStep[] = [
  { key: 'identity', label: 'Identidade confirmada', description: 'Seu acesso seguro está associado à conta correta.' },
  { key: 'organization', label: 'Tipo de acesso definido', description: 'O portal reconhece se o uso é individual ou municipal.' },
  { key: 'plan', label: 'Plano ou avaliação definidos', description: 'Limites e recursos disponíveis ficam claros antes da operação.' },
  { key: 'team', label: 'Equipe preparada', description: 'O município pode distribuir o trabalho entre os integrantes.' },
  { key: 'configuration', label: 'Configuração inicial revisada', description: 'Confirme que os dados básicos estão prontos para uso.' },
  { key: 'first_operation', label: 'Primeira vistoria iniciada', description: 'Registre a primeira atividade para colocar o portal em operação.' },
];

export function PortalOnboardingChecklist() {
  const { access, entryContext, refreshAccess } = usePortalAuth();
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(true);
  const onboarding = entryContext?.onboarding;
  if (!access || !onboarding || onboarding.progressPercent === 100) return null;

  const root = portalHome(access.accountKind);
  const steps = baseSteps.map((step) => getAudienceStep(step, access));
  const incompleteSteps = steps.filter((step) => onboarding.checklist[step.key] !== true);
  const declaredCurrent = incompleteSteps.find((step) => step.key === onboarding.currentStep);
  const nextStep = declaredCurrent ?? incompleteSteps[0];

  const completeConfiguration = async () => {
    setUpdating(true);
    setError(null);
    const result = await supabase.rpc('update_customer_onboarding_checklist', {
      p_item: 'configuration',
      p_completed: true,
      p_request_id: crypto.randomUUID(),
      p_source: 'web',
    });
    if (result.error) setError('Não foi possível concluir a configuração inicial.');
    else await refreshAccess();
    setUpdating(false);
  };

  const nextAction = nextStep ? getNextAction(nextStep.key, access, root) : null;

  const municipal = access.accountKind === 'organization';
  const title = municipal ? 'Implantação do portal' : 'Ativação do seu acesso';
  const radius = 17.5;
  const circumference = 2 * Math.PI * radius;

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card" aria-labelledby="onboarding-title">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="onboarding-steps"
        className="flex w-full items-center gap-3.5 px-4 py-4 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
      >
        <span
          role="progressbar"
          aria-label="Progresso da ativação"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={onboarding.progressPercent}
          className="shrink-0"
        >
          <svg width="40" height="40" viewBox="0 0 40 40" className="-rotate-90 text-primary" aria-hidden="true">
            <circle cx="20" cy="20" r={radius} fill="none" stroke="currentColor" strokeOpacity={0.18} strokeWidth="5" />
            <circle
              cx="20"
              cy="20"
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - onboarding.progressPercent / 100)}
            />
          </svg>
        </span>
        <span className="min-w-0 flex-1">
          <span id="onboarding-title" className="block text-[17px] font-semibold leading-[22px] text-foreground">{title}</span>
          <span className="block text-[13px] leading-[18px] text-muted-foreground">
            {onboarding.completedItems} de {onboarding.totalItems} etapas{nextStep ? ` · próximo passo: ${nextStep.label.charAt(0).toLocaleLowerCase('pt-BR')}${nextStep.label.slice(1)}` : ''}
          </span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      <div id="onboarding-steps" hidden={!open} className="px-4 pb-4 sm:px-5 sm:pb-5">
        {nextStep && (
          <section className="mb-3 flex flex-col gap-3 rounded-[10px] bg-info-soft px-4 py-3.5 sm:flex-row sm:items-start" aria-labelledby="next-step-title">
            <span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-[7px] bg-primary text-primary-foreground" aria-hidden="true">
              <Settings2 className="h-[18px] w-[18px]" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold leading-4 text-foreground">Próximo passo</p>
              <h2 id="next-step-title" className="mt-0.5 text-[15px] font-semibold leading-5">{nextStep.label}</h2>
              <p className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground">{nextStep.description}</p>
              {nextAction?.kind === 'unavailable' && <p className="mt-2 text-xs font-medium text-muted-foreground">{nextAction.message}</p>}
            </div>
            <NextStepAction
              action={nextAction}
              updating={updating}
              onCompleteConfiguration={completeConfiguration}
            />
          </section>
        )}

        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" aria-label="Etapas da implantação">
          {steps.map((step) => {
            const done = onboarding.checklist[step.key] === true;
            const current = step.key === nextStep?.key;
            return (
              <li key={step.key} className="flex min-h-10 items-center gap-2.5 rounded-lg bg-muted/60 px-3 py-2 text-sm">
                {done
                  ? <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-success text-success-foreground" aria-hidden="true"><Check className="h-3 w-3" strokeWidth={3} /></span>
                  : <Circle className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />}
                <span className={done ? 'text-muted-foreground' : 'font-semibold'}>{step.label}</span>
                <span className="sr-only">{done ? 'Concluída' : current ? 'Próxima etapa' : 'Pendente'}</span>
              </li>
            );
          })}
        </ul>
        {error && <p className="mt-3 rounded-md border border-destructive/30 bg-destructive-soft p-3 text-sm text-foreground" role="alert">{error}</p>}
      </div>
    </section>
  );
}

type NextAction =
  | { kind: 'link'; label: string; path: string }
  | { kind: 'configuration'; label: string }
  | { kind: 'unavailable'; message: string }
  | null;

function getNextAction(step: CustomerOnboardingItem, access: PortalAccessContext, root: string): NextAction {
  const permissions = new Set(access.permissions);
  if (step === 'configuration') {
    if (access.accountKind === 'organization' && !permissions.has('settings.manage')) {
      return { kind: 'unavailable', message: 'A configuração municipal está disponível somente para a coordenação. Você pode acompanhar o progresso em modo de consulta.' };
    }
    return { kind: 'configuration', label: 'Confirmar configuração' };
  }
  if (step === 'first_operation') {
    if (access.creationAllowed && permissions.has('inspection.create')) {
      return { kind: 'link', label: 'Abrir vistorias', path: `${root}/vistorias` };
    }
    return { kind: 'unavailable', message: 'A criação de vistorias não está liberada para este acesso.' };
  }
  if (step === 'team' && access.accountKind === 'organization') {
    if (permissions.has('team.read')) return { kind: 'link', label: 'Abrir equipe', path: `${root}/equipe` };
    return { kind: 'unavailable', message: 'A gestão da equipe depende de uma permissão municipal.' };
  }
  if (step === 'plan' && permissions.has('billing.read')) {
    return { kind: 'link', label: 'Consultar plano', path: `${root}/assinatura` };
  }
  return { kind: 'unavailable', message: 'Esta etapa é atualizada automaticamente quando os dados forem confirmados.' };
}

function NextStepAction({
  action,
  updating,
  onCompleteConfiguration,
}: {
  action: NextAction;
  updating: boolean;
  onCompleteConfiguration: () => Promise<void>;
}) {
  if (!action || action.kind === 'unavailable') return null;
  if (action.kind === 'link') {
    return <Button asChild size="sm" className="min-h-10 shrink-0"><Link to={action.path}>{action.label}</Link></Button>;
  }
  return (
    <Button size="sm" className="min-h-10 shrink-0" disabled={updating} onClick={() => void onCompleteConfiguration()}>
      {updating && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
      {updating ? 'Confirmando…' : action.label}
    </Button>
  );
}

function getAudienceStep(step: OnboardingStep, access: PortalAccessContext): OnboardingStep {
  if (step.key === 'organization' && access.accountKind === 'organization') {
    return { ...step, label: 'Organização municipal criada', description: 'O município e o primeiro administrador estão associados ao portal.' };
  }
  if (step.key === 'team' && access.accountKind === 'individual') {
    return { ...step, label: 'Uso individual preparado', description: 'Seu acesso está pronto para operar sem uma equipe municipal.' };
  }
  return step;
}
