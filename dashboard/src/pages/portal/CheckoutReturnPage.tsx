import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Clock3, LoaderCircle, ReceiptText, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { usePortalAuth } from '@/contexts/PortalAuthContext';
import { useBillingActive } from '@/hooks/useBillingActive';
import { EntryCard, EntryFacts, EntryFrame } from '@/pages/portal/EntryFrame';
import { portalHome } from '@/lib/portal';
import { supabase } from '@/lib/supabase';

type CheckoutStatus = 'pending' | 'completed' | 'failed' | 'expired';
type CheckoutState = 'checking' | CheckoutStatus;

const statusContent = {
  checking: {
    icon: LoaderCircle,
    eyebrow: 'Consulta segura',
    title: 'Consultando o estado do checkout',
    text: 'Aguarde enquanto esta página consulta o registro do servidor.',
  },
  pending: {
    icon: Clock3,
    eyebrow: 'Confirmação em andamento',
    title: 'Aguardando o provedor de pagamento',
    text: 'O checkout ainda está pendente. Esta página apenas consulta o estado registrado pelo servidor e não ativa recursos no navegador.',
  },
  completed: {
    icon: CheckCircle2,
    eyebrow: 'Confirmação recebida',
    title: 'Pagamento confirmado pelo servidor',
    text: 'O servidor registrou a confirmação do provedor para este checkout. Abra o portal para consultar os recursos disponíveis no seu acesso.',
  },
  failed: {
    icon: XCircle,
    eyebrow: 'Consulta não concluída',
    title: 'Não foi possível confirmar o checkout',
    text: 'Nenhum recurso foi ativado por esta página. Volte ao portal para conferir a contratação ou fale com o suporte.',
  },
  expired: {
    icon: AlertCircle,
    eyebrow: 'Checkout encerrado',
    title: 'O prazo deste checkout expirou',
    text: 'Nenhuma assinatura foi ativada por este retorno. Inicie uma nova contratação para continuar.',
  },
} as const;

export function CheckoutReturnPage() {
  const [params] = useSearchParams();
  const checkoutId = params.get('checkout');
  const { access, refreshAccess } = usePortalAuth();
  const billingSetting = useBillingActive();
  // Cobrança desligada (padrão): não há checkout para acompanhar nem pagamento a prometer.
  const billingOn = access ? access.billingActive : billingSetting;
  const [status, setStatus] = useState<CheckoutState>('checking');

  useEffect(() => {
    if (!billingOn) return;
    if (!checkoutId) {
      setStatus('failed');
      return;
    }
    setStatus('checking');
    let active = true;
    let timeout: number | undefined;
    const portalRpc = supabase.rpc.bind(supabase) as unknown as (
      name: string,
      args: Record<string, unknown>,
    ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

    async function poll() {
      const { data, error } = await portalRpc('portal_get_checkout_status', { p_checkout_id: checkoutId });
      if (!active) return;
      const next = (data as { status?: unknown } | null)?.status;
      if (error || !isCheckoutStatus(next)) {
        setStatus('failed');
        return;
      }
      setStatus(next);
      if (next === 'completed') {
        try {
          await refreshAccess();
        } catch {
          // A confirmação do checkout continua sendo autoritativa mesmo se a
          // atualização local do contexto precisar ser refeita no portal.
        }
      }
      if (next === 'pending') timeout = window.setTimeout(() => void poll(), 2500);
    }

    void poll();
    return () => {
      active = false;
      if (timeout) window.clearTimeout(timeout);
    };
  }, [billingOn, checkoutId, refreshAccess]);

  const portalDestination = access ? portalHome(access.accountKind) : '/entrar';
  const primary = 'h-11 w-full rounded-[10px] text-[15px] font-semibold';

  if (!billingOn) {
    return (
      <EntryFrame width={440} showBack={false}>
        <EntryCard className="text-center" role="status">
          <span className="mx-auto mb-4 grid h-[52px] w-[52px] place-items-center rounded-xl bg-muted-foreground text-background" aria-hidden="true"><ReceiptText className="h-6 w-6" /></span>
          <h1 className="text-[22px] font-bold leading-7">Cobrança desativada</h1>
          <p className="mt-2 text-[15px] leading-[21px] text-muted-foreground">
            Faturas, comprovantes e checkout estão desligados. Nenhuma fatura é gerada e nenhum
            acesso é bloqueado por assinatura. Os dados já registrados foram preservados.
          </p>
          <Button asChild className={`mt-5 ${primary}`}><Link to={portalDestination}>Ir para o portal</Link></Button>
        </EntryCard>
      </EntryFrame>
    );
  }

  const content = statusContent[status];
  const Icon = content.icon;
  const isCompleted = status === 'completed';
  const isChecking = status === 'checking';

  return (
    <EntryFrame width={440} showBack={false}>
      <EntryCard className="text-center" aria-live="polite">
        <section role="status">
          <span className={`mx-auto mb-4 grid h-[52px] w-[52px] place-items-center rounded-xl ${isCompleted ? 'bg-success text-success-foreground' : isChecking ? 'bg-primary text-primary-foreground' : 'bg-muted-foreground text-background'}`} aria-hidden="true">
            <Icon className={`h-6 w-6 ${isChecking ? 'animate-spin motion-reduce:animate-none' : ''}`} />
          </span>
          <p className="text-xs font-semibold text-muted-foreground">{content.eyebrow}</p>
          <h1 className="mt-1 text-[22px] font-bold leading-7">{content.title}</h1>
          <p className="mt-2 text-[15px] leading-[21px] text-muted-foreground">{content.text}</p>
          <div className="mt-5 text-left">
            <EntryFacts rows={[{ label: 'Referência do checkout', value: <span className="break-all font-mono text-[13px]">{checkoutId || 'Não informada'}</span> }]} />
          </div>
          {status === 'pending' && <p className="mt-3 text-xs leading-5 text-muted-foreground">A consulta será repetida automaticamente enquanto esta página permanecer aberta.</p>}
        </section>
        {!isChecking && (
          <div className="mt-5">
            {status === 'expired' ? (
              <Button asChild className={primary}><Link to="/planos">Ver planos</Link></Button>
            ) : (
              <Button asChild className={primary} variant={isCompleted ? 'default' : 'outline'}><Link to={portalDestination}>{isCompleted ? 'Abrir portal' : 'Voltar ao portal'}</Link></Button>
            )}
            {(status === 'failed' || status === 'expired') && (
              <a className="mt-2 inline-flex min-h-11 items-center rounded-md px-2 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:min-h-9" href="mailto:suporte@tcs.app?subject=Ajuda%20com%20checkout">Falar com o suporte</a>
            )}
          </div>
        )}
      </EntryCard>
    </EntryFrame>
  );
}

function isCheckoutStatus(value: unknown): value is CheckoutStatus {
  return value === 'pending' || value === 'completed' || value === 'failed' || value === 'expired';
}
