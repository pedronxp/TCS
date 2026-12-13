import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Pencil, Plus, Search, X } from 'lucide-react';
import { toDateTimeInput } from '@/lib/dateInput';
import { StatusBadge } from '@/components/domain/Badges';
import { AsyncBoundary } from '@/components/states/AsyncBoundary';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { DataTable } from '@/components/ui/AsyncState';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import { HighRiskDialog } from '@/components/ui/HighRiskDialog';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/Select';
import { useBillingActive } from '@/hooks/useBillingActive';
import { useAuth } from '@/contexts/AuthContext';
import { useCustomers } from '@/hooks/useCustomers';
import { useSubscriptionMutation } from '@/hooks/useSubscriptionMutation';
import { jsonNumber, jsonObject } from '@/lib/json';
import { ptBrLabel } from '@/lib/ptBrLabels';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import type { CustomerRecord } from '@/types/domain';
import type { Json } from '@/types/supabase';

const statuses = ['trial', 'active', 'grace', 'past_due', 'suspended', 'canceled', 'expired'];

/**
 * Legenda de transição da assinatura em PT: descreve o próximo passo para cada
 * mudança de status/plano em vez de apenas trocar a situação silenciosamente.
 * Apresentação apenas — não autoriza nada que o backend não valide.
 */
function transitionCaption(status: string, planChanged: boolean): { tone: 'info' | 'warning' | 'danger'; text: string } | null {
  if (planChanged) {
    return {
      tone: 'info',
      text: 'Mudança de plano: trocar o plano aplica a nova configuração a partir do próximo ciclo e registra o plano anterior na auditoria.',
    };
  }
  switch (status) {
    case 'trial':
      return { tone: 'info', text: 'Período de teste: o cliente avalia o plano até a data final. A ativação definitiva acontece ao confirmar o status ativo.' };
    case 'grace':
      return { tone: 'warning', text: 'Carência ativa: o acesso continua, mas a renovação precisa ser regularizada até a data limite.' };
    case 'past_due':
      return { tone: 'warning', text: 'Pagamento pendente: o acesso de consulta permanece, mas novas operações ficam pausadas até a regularização.' };
    case 'suspended':
      return { tone: 'danger', text: 'Acesso suspenso: nenhuma operação é permitida. Reative a assinatura para restaurar o acesso completo.' };
    case 'canceled':
      return { tone: 'danger', text: 'Cancelamento registrado: a data é preservada na auditoria. Para retomar, abra uma nova assinatura ou reative dentro do ciclo.' };
    case 'expired':
      return { tone: 'danger', text: 'Assinatura expirada: inicie uma nova contratação para restaurar o acesso.' };
    default:
      return null;
  }
}

const captionToneClass: Record<'info' | 'warning' | 'danger', string> = {
  info: 'border-info/30 bg-info-soft text-foreground',
  warning: 'border-warning/30 bg-warning-soft text-foreground',
  danger: 'border-destructive/30 bg-destructive-soft text-foreground',
};

interface SubscriptionRow {
  id: string;
  plan_id: string;
  organization_id: string | null;
  user_id: string | null;
  status: string;
  starts_at: string;
  trial_ends_at: string | null;
  current_period_start: string;
  current_period_end: string | null;
  grace_ends_at: string | null;
  canceled_at: string | null;
  overrides: Json;
  created_at: string;
  plans: {
    name: string;
    audience: string;
    current_version: number;
    plan_versions: { version: number; configuration: Json }[];
  } | null;
  organizations: { display_name: string } | null;
}

const PRIORITY_PREVIEW = 4;

export function SubscriptionsPage() {
  const billingActive = useBillingActive();
  const [editing, setEditing] = useState<SubscriptionRow | 'new' | null>(null);
  const [activating, setActivating] = useState<SubscriptionRow | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const { can } = useAuth();
  const customers = useCustomers('', '', 0, Number.MAX_SAFE_INTEGER);
  const activation = useSubscriptionMutation();
  const plans = useQuery({
    queryKey: ['commercial-plans-options'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('plans')
        .select('id,name,audience,status')
        .neq('audience', 'compatibility')
        .neq('status', 'retired')
        .order('name');
      if (error) throw error;
      return data;
    },
  });
  const query = useQuery({
    queryKey: ['internal-subscriptions'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('subscriptions')
        .select('id,plan_id,organization_id,user_id,status,starts_at,trial_ends_at,current_period_start,current_period_end,grace_ends_at,canceled_at,overrides,created_at,plans(name,audience,current_version,plan_versions(version,configuration)),organizations(display_name)')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as SubscriptionRow[];
    },
  });
  const customerMap = useMemo(
    () => new Map(customers.data?.items.map((customer) => [customer.subject_id, customer]) ?? []),
    [customers.data],
  );
  const rows = useMemo(() => query.data ?? [], [query.data]);
  const metrics = useMemo(() => subscriptionMetrics(rows), [rows]);
  const [showAll, setShowAll] = useState(false);
  const filteredRows = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('pt-BR');
    return rows.filter((subscription) => {
      if (statusFilter !== 'all' && subscription.status !== statusFilter) return false;
      if (!term) return true;
      const customer = customerMap.get(subscription.organization_id || subscription.user_id || '');
      return [
        subscription.organizations?.display_name,
        customer?.display_name,
        subscription.plans?.name,
        subscription.status,
      ].some((value) => value?.toLocaleLowerCase('pt-BR').includes(term));
    });
  }, [customerMap, rows, search, statusFilter]);
  const tableMetrics = useMemo(() => subscriptionMetrics(filteredRows), [filteredRows]);

  function openNewSubscription() {
    setEditing('new');
  }

  return (
    <section className="page-stack max-w-[1094px]">
      <form
        id="subscription-create-form"
        className="hidden"
        onSubmit={(event) => {
          event.preventDefault();
          openNewSubscription();
        }}
      />

      <div>
        <p className="text-[10px] font-bold uppercase tracking-wide text-primary">Receita recorrente</p>
        <h1 className="mt-2 text-[30px] font-bold leading-9 tracking-[-0.025em]">Assinaturas</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Acompanhe ativação, renovação, carência e risco financeiro ao longo do ciclo. Toda alteração em um plano, período ou status é registrada com motivo e horário.
        </p>
        {can('commercial.write') && (
          <Button className="mt-4 sm:hidden" onClick={openNewSubscription}>
            <Plus />
            Nova assinatura
          </Button>
        )}
      </div>

      <AsyncBoundary
        loading={query.isLoading || customers.isLoading || plans.isLoading}
        error={query.error || customers.error || plans.error}
        onRetry={() => void query.refetch()}
        empty={Boolean(query.data && !query.data.length)}
        emptyTitle="Nenhuma assinatura"
        emptyDescription="Atribua um plano ao primeiro cliente."
      >
        <RevenuePortfolio metrics={metrics} />

        <div className="flex flex-col gap-3 rounded-xl border bg-card p-3 sm:flex-row sm:items-center">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Buscar assinatura</span>
            <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} className="h-11 pl-9 pr-10" placeholder="Cliente, plano ou situação" />
            {search && <Button type="button" variant="ghost" size="icon" onClick={() => setSearch('')} className="absolute right-2 top-1.5 h-8 w-8 text-muted-foreground" aria-label="Limpar busca"><X className="h-4 w-4" /></Button>}
          </label>
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <span>Situação</span>
            <Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger aria-label="Filtrar assinaturas por situação" className="h-11 min-w-40 text-sm text-foreground"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todas</SelectItem>{statuses.map((status) => <SelectItem key={status} value={status}>{ptBrLabel(status)}</SelectItem>)}</SelectContent></Select>
          </div>
          {(search || statusFilter !== 'all') && <Button variant="ghost" size="sm" onClick={() => { setSearch(''); setStatusFilter('all'); }}>Limpar filtros</Button>}
        </div>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,822px)_248px]">
          <Card className="min-w-0 shadow-none">
            <CardHeader><h2 className="text-[17px] font-semibold">Ciclos prioritários</h2></CardHeader>
            <CardContent className="px-0 pb-4">
              <DataTable headers={['Cliente', 'Plano', 'Renovação', ...(billingActive ? ['Valor'] : []), 'Status']} minWidth={680}>
                {(showAll ? tableMetrics.priorityRows : tableMetrics.priorityRows.slice(0, PRIORITY_PREVIEW)).map((subscription) => {
                  const customer = customerMap.get(subscription.organization_id || subscription.user_id || '');
                  return (
                    <tr key={subscription.id} className="border-t">
                      <td className="p-3 pl-6">
                        <strong>{subscription.organizations?.display_name || customer?.display_name || subscription.user_id?.slice(0, 8) || '—'}</strong>
                      </td>
                      <td className="p-3 text-muted-foreground">{subscription.plans?.name || '—'}</td>
                      <td className="p-3">{subscription.current_period_end ? formatShortDate(subscription.current_period_end) : '—'}</td>
                      {billingActive && <td className="p-3 font-semibold">{formatCurrency(monthlyPriceCents(subscription))}</td>}
                      <td className="p-3 pr-6">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge value={subscription.status} />
                          {trialOverdueDays(subscription) !== null && (
                            <span className="text-[11px] font-semibold text-destructive">
                              vencido há {trialOverdueDays(subscription)}d
                            </span>
                          )}
                          {can('commercial.write') && subscription.status === 'trial' && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={activation.isPending}
                              onClick={() => setActivating(subscription)}
                            >
                              Encerrar teste
                              <ArrowRight aria-hidden="true" />
                              Ativar
                            </Button>
                          )}
                          {can('commercial.write') && (
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Editar assinatura de ${subscription.organizations?.display_name || customer?.display_name || 'cliente'}`}
                              onClick={() => setEditing(subscription)}
                            >
                              <Pencil />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </DataTable>
              {filteredRows.length === 0 && <p className="px-6 py-8 text-center text-sm text-muted-foreground">Nenhuma assinatura corresponde aos filtros.</p>}
              {tableMetrics.priorityRows.length > PRIORITY_PREVIEW && (
                <Button variant="link" size="sm" className="ml-3 mt-2" onClick={() => setShowAll((current) => !current)}>
                  {showAll ? 'Mostrar só os prioritários' : `Mostrar todos os ${tableMetrics.priorityRows.length} ciclos`}
                </Button>
              )}
            </CardContent>
          </Card>

          <RenewalRadar metrics={metrics} />
        </div>
      </AsyncBoundary>

      <SubscriptionDialog
        open={Boolean(editing)}
        subscription={editing === 'new' ? undefined : editing ?? undefined}
        customers={customers.data?.items ?? []}
        plans={plans.data ?? []}
        onClose={() => setEditing(null)}
      />

      <HighRiskDialog
        open={Boolean(activating)}
        title="Encerrar período de teste"
        description="A assinatura passa ao status ativo mantendo o ciclo de cobrança atual. A decisão fica registrada na auditoria com motivo e horário."
        confirmLabel="Ativar assinatura"
        onClose={() => setActivating(null)}
        onConfirm={async (reason) => {
          const target = activating;
          const customer = target
            ? customerMap.get(target.organization_id || target.user_id || '')
            : undefined;
          if (!target || !customer) throw new Error('Assinatura sem cliente vinculado.');
          const result = await activation.mutateAsync({
            customerId: customer.customer_id,
            subscriptionId: target.id,
            action: 'update',
            payload: { status: 'active' },
            reason,
          });
          if (!result.ok) throw new Error(result.error);
          setActivating(null);
        }}
      />
    </section>
  );
}

function RevenuePortfolio({ metrics }: { metrics: ReturnType<typeof subscriptionMetrics> }) {
  const billingActive = useBillingActive();
  const signals = [
    ['Renovações próximas', metrics.renewals.length, billingActive ? formatCompactCurrency(metrics.renewalCents) : 'nos próximos 30 dias'],
    ['Base saudável', `${metrics.healthyPercent}%`, `${metrics.healthy} ciclos sem risco`],
    ['Exigem atenção', metrics.atRisk.length, metrics.atRisk.length ? 'priorize antes do vencimento' : 'nenhum ciclo crítico'],
  ] as const;
  return (
    <section className="overflow-hidden rounded-2xl border border-border/80 bg-card px-6 py-7 sm:px-8 shadow-sm">
      <div className="grid gap-7 xl:grid-cols-[minmax(240px,1.25fr)_repeat(3,minmax(0,1fr))] xl:items-end">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Carteira recorrente</p>
          <p className="mt-3 text-sm text-muted-foreground">{billingActive ? 'Receita contratada e decisões' : 'Decisões'} que precisam acontecer antes do próximo ciclo.</p>
          <strong className="mt-5 block text-4xl font-bold tracking-[-0.045em] tabular-nums">{billingActive ? formatCompactCurrency(metrics.mrrCents) : metrics.recurring}</strong>
          <p className="mt-1 text-xs font-medium text-muted-foreground">{billingActive ? `MRR em ${metrics.recurring} ` : ''}{metrics.recurring === 1 ? 'assinatura vigente' : 'assinaturas vigentes'}</p>
        </div>
        {signals.map(([label, value, detail]) => (
          <div key={label} className="border-l border-border/80 pl-5">
            <p className="text-[11px] font-semibold text-foreground">{label}</p>
            <strong className="mt-3 block text-2xl font-bold tracking-[-0.03em] tabular-nums">{value}</strong>
            <p className="mt-1 text-[11px] leading-5 text-muted-foreground">{detail}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function RenewalRadar({ metrics }: { metrics: ReturnType<typeof subscriptionMetrics> }) {
  const billingActive = useBillingActive();
  const total = Math.max(1, metrics.renewals.length);
  const buckets = [
    ['Seguro', metrics.safe.length, 'bg-success', 'text-success'],
    ['Acompanhar', metrics.watch.length, 'bg-warning', 'text-warning'],
    ['Em risco', metrics.atRisk.length, 'bg-destructive', 'text-destructive'],
  ] as const;
  return (
    <aside className="rounded-2xl border border-border/80 bg-muted/70 p-6">
      <p className="text-[10px] font-bold uppercase tracking-wider text-primary">Radar de renovação</p>
      <strong className="mt-4 block text-[24px]">{billingActive ? formatCompactCurrency(metrics.renewalCents) : metrics.renewals.length}</strong>
      <p className="mt-1 text-[11px] text-muted-foreground">em ciclos nos próximos 30 dias</p>
      <div className="mt-8 space-y-7">
        {buckets.map(([label, value, bar]) => {
          const pct = total ? Math.min(100, Math.round(value * 100 / total)) : 0;
          return (
            <div key={label}>
              <div className="flex justify-between text-[11px] font-semibold">
                <span>{label}</span>
                <span className="text-foreground">{value} · {pct}%</span>
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-card">
                <div className={cn('h-full rounded-full', bar)} style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-7 text-[11px] text-muted-foreground">Partição sobre {metrics.renewals.length} {metrics.renewals.length === 1 ? 'ciclo próximo' : 'ciclos próximos'} · sem estimativas inferidas</p>
    </aside>
  );
}

function SubscriptionDialog({
  open,
  subscription,
  customers,
  plans,
  onClose,
}: {
  open: boolean;
  subscription?: SubscriptionRow;
  customers: CustomerRecord[];
  plans: { id: string; name: string; audience: string; status: string }[];
  onClose: () => void;
}) {
  const [customerId, setCustomerId] = useState('');
  const [planId, setPlanId] = useState('');
  const [status, setStatus] = useState('trial');
  const [startsAt, setStartsAt] = useState('');
  const [trialEndsAt, setTrialEndsAt] = useState('');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [graceEndsAt, setGraceEndsAt] = useState('');
  const [inspectionLimit, setInspectionLimit] = useState('');
  const [storageLimitGb, setStorageLimitGb] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mutation = useSubscriptionMutation();

  useEffect(() => {
    if (!open) return;
    const subjectId = subscription?.organization_id || subscription?.user_id;
    const customer = customers.find((item) => item.subject_id === subjectId);
    setCustomerId(customer?.customer_id || customers[0]?.customer_id || '');
    setPlanId(subscription?.plan_id || '');
    setStatus(subscription?.status || 'trial');
    setStartsAt(toDateTimeInput(subscription?.starts_at) || toDateTimeInput(new Date().toISOString()));
    setTrialEndsAt(toDateTimeInput(subscription?.trial_ends_at));
    setPeriodStart(toDateTimeInput(subscription?.current_period_start) || toDateTimeInput(new Date().toISOString()));
    setPeriodEnd(toDateTimeInput(subscription?.current_period_end));
    setGraceEndsAt(toDateTimeInput(subscription?.grace_ends_at));
    const existingOverrides = jsonObject(subscription?.overrides);
    setInspectionLimit(numberFieldValue(jsonNumber(existingOverrides?.inspections_limit)));
    setStorageLimitGb(numberFieldValue(jsonNumber(existingOverrides?.storage_limit_gb)));
    setError(null);
  }, [customers, open, subscription]);

  const customer = customers.find((item) => item.customer_id === customerId);
  const compatiblePlans = plans.filter((plan) => plan.audience === (customer?.kind === 'organization' ? 'organization' : 'individual'));
  const selectedPlan = plans.find((plan) => plan.id === planId);
  const planChanged = Boolean(subscription) && subscription?.plan_id !== planId && Boolean(planId);
  const transition = transitionCaption(status, planChanged);
  const billingActive = useBillingActive();
  const calculatedMrr = useMemo(() => {
    if (!subscription) return null;
    return monthlyPriceCents(subscription);
  }, [subscription]);

  useEffect(() => {
    if (!compatiblePlans.some((plan) => plan.id === planId)) setPlanId(compatiblePlans[0]?.id || '');
  }, [compatiblePlans, planId]);

  const daysToRenewal = useMemo(() => {
    if (!periodEnd) return null;
    return daysUntil(periodEnd);
  }, [periodEnd]);

  const riskLevel = useMemo(() => {
    if (!daysToRenewal || daysToRenewal < 0) return null;
    if (['grace', 'past_due', 'suspended'].includes(status)) return 'high';
    if (daysToRenewal <= 7) return 'high';
    if (daysToRenewal <= 14) return 'medium';
    return 'low';
  }, [daysToRenewal, status]);

  function requestSave() {
    if (!customerId || !planId) {
      setError('Selecione cliente e plano.');
      return;
    }
    if (!startsAt || !periodStart) {
      setError('Informe as datas de início.');
      return;
    }
    if (status === 'trial' && !trialEndsAt) {
      setError('Status trial exige data de término do trial.');
      return;
    }
    if (!buildResourceOverrides(inspectionLimit, storageLimitGb)) {
      setError('Informe limites inteiros não negativos ou deixe os campos vazios para seguir o plano.');
      return;
    }
    setError(null);
    setConfirming(true);
  }

  if (!open) return null;

  return (
    <>
      <Dialog open={!confirming} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{subscription ? 'Editar assinatura' : 'Nova assinatura'}</DialogTitle>
            <DialogDescription>
              {subscription ? 'Todas as alterações exigem MFA e justificativa auditável.' : 'Crie uma nova assinatura atribuindo um plano ao cliente.'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-6">
            {/* Cliente e Plano */}
            <section>
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Cliente e Plano</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField label="Cliente" value={customerId} disabled={Boolean(subscription)} onChange={setCustomerId} required>
                  {customers.map((item) => (
                    <SelectItem key={item.customer_id} value={item.customer_id}>
                      {item.display_name} · {ptBrLabel(item.kind)}
                    </SelectItem>
                  ))}
                </SelectField>
                <SelectField label="Plano" value={planId} onChange={setPlanId} required>
                  {compatiblePlans.map((plan) => (
                    <SelectItem key={plan.id} value={plan.id}>
                      {plan.name}
                      {plan.status === 'draft' ? ' (rascunho)' : ''}
                    </SelectItem>
                  ))}
                </SelectField>
              </div>
              {selectedPlan?.status === 'draft' && (
                <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-foreground">
                  <Badge variant="warning">Atenção</Badge>
                  Este plano está em rascunho e pode não estar pronto para produção.
                </p>
              )}
            </section>

            {/* Status e Datas Críticas */}
            <section>
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Status e Ciclo</h3>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <SelectField label="Status" value={status} onChange={setStatus} required>
                  {statuses.map((item) => (
                    <SelectItem key={item} value={item}>
                      {ptBrLabel(item)}
                    </SelectItem>
                  ))}
                </SelectField>
                <DateField label="Início da assinatura" value={startsAt} onChange={setStartsAt} required />
                {status === 'trial' && <DateField label="Fim do trial" value={trialEndsAt} onChange={setTrialEndsAt} required />}
              </div>
              {transition && (
                <p className={cn('mt-3 rounded-lg border px-3 py-2 text-xs leading-5', captionToneClass[transition.tone])} role="status">
                  {transition.text}
                </p>
              )}
            </section>

            {/* Período de Cobrança */}
            <section>
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Período de Cobrança Atual</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <DateField label="Início do período" value={periodStart} onChange={setPeriodStart} required />
                <DateField label="Fim do período" value={periodEnd} onChange={setPeriodEnd} />
              </div>
              {daysToRenewal !== null && daysToRenewal >= 0 && (
                <div className="mt-3 flex items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-sm">
                  <span
                    className={cn(
                      'inline-block h-2 w-2 rounded-full',
                      riskLevel === 'high' && 'bg-destructive',
                      riskLevel === 'medium' && 'bg-warning',
                      riskLevel === 'low' && 'bg-success',
                    )}
                  />
                  <span className="text-muted-foreground">
                    Renovação em <strong className="text-foreground">{daysToRenewal} dias</strong>
                    {riskLevel === 'high' && ' — atenção necessária'}
                    {riskLevel === 'medium' && ' — acompanhar de perto'}
                  </span>
                </div>
              )}
            </section>

            {/* Carência e Cancelamento */}
            <section>
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Carência e Cancelamento</h3>
              <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
                <DateField label="Carência até" value={graceEndsAt} onChange={setGraceEndsAt} />
                <p className="rounded-lg border bg-muted/30 px-3 py-2 text-xs leading-5 text-muted-foreground">Ao confirmar o status cancelado, o servidor registra automaticamente a data e preserva o estado anterior na auditoria. {subscription?.canceled_at && <>Cancelado em {new Date(subscription.canceled_at).toLocaleDateString('pt-BR')}; reative dentro do ciclo para restaurar o acesso.</>}</p>
              </div>
            </section>

            {/* Consume / limites do plano */}
            {selectedPlan && (
              <section>
                <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Consumo e limites do plano</h3>
                <p className="rounded-lg border bg-muted/30 px-3 py-2 text-xs leading-5 text-muted-foreground">
                  Os limites de vistorias, armazenamento e sessões seguem o plano <strong className="text-foreground">{selectedPlan.name}</strong>. Acompanhe o consumo real no painel do cliente (aba Consumo) e use os overrides abaixo somente para ajustes pontuais.
                </p>
              </section>
            )}

            {/* MRR e Indicadores */}
            {subscription && (
              <section className="rounded-lg border bg-muted/30 p-4">
                <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Indicadores</h3>
                <div className="grid gap-4 sm:grid-cols-3">
                  {billingActive && <div>
                    <p className="text-xs text-muted-foreground">MRR Calculado</p>
                    <p className="mt-1 text-lg font-semibold">{formatCurrency(calculatedMrr)}</p>
                  </div>}
                  <div>
                    <p className="text-xs text-muted-foreground">Criado em</p>
                    <p className="mt-1 text-sm">{new Date(subscription.created_at).toLocaleDateString('pt-BR')}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">ID da Assinatura</p>
                    <p className="mt-1 font-mono text-xs text-muted-foreground">{subscription.id.slice(0, 8)}</p>
                  </div>
                </div>
              </section>
            )}

            {/* Overrides */}
            <section>
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Limites personalizados</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="subscription-inspections-limit">Limite adicional de vistorias</Label>
                  <Input id="subscription-inspections-limit" type="number" min="0" step="1" inputMode="numeric" value={inspectionLimit} onChange={(event) => setInspectionLimit(event.target.value)} placeholder="Seguir o plano" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="subscription-storage-limit">Armazenamento adicional (GB)</Label>
                  <Input id="subscription-storage-limit" type="number" min="0" step="1" inputMode="numeric" value={storageLimitGb} onChange={(event) => setStorageLimitGb(event.target.value)} placeholder="Seguir o plano" />
                </div>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">Registro do que foi combinado em contrato. O servidor ainda aplica somente os limites do plano.</p>
            </section>
          </div>

          {error && (
            <div className="rounded-lg border border-destructive/20 bg-destructive-soft px-3 py-2.5 text-sm text-destructive" role="alert">
              {error}
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button onClick={requestSave} disabled={mutation.isPending}>
              {subscription ? 'Salvar alterações' : 'Criar assinatura'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <HighRiskDialog
        open={confirming}
        title="Confirmar alteração comercial"
        description="Plano, período, status e overrides serão preservados na auditoria. A alteração fica registrada com motivo e horário, e o estado anterior permanece disponível."
        confirmLabel="Salvar assinatura"
        onClose={() => setConfirming(false)}
        onConfirm={async (reason) => {
          const result = await mutation.mutateAsync({
            customerId,
            subscriptionId: subscription?.id ?? null,
            action: subscription ? 'update' : 'create',
            payload: {
              plan_id: planId,
              status,
              starts_at: isoOrEmpty(startsAt),
              trial_ends_at: isoOrEmpty(trialEndsAt),
              current_period_start: isoOrEmpty(periodStart),
              current_period_end: isoOrEmpty(periodEnd),
              grace_ends_at: isoOrEmpty(graceEndsAt),
              overrides: mergeResourceOverrides(jsonObject(subscription?.overrides), buildResourceOverrides(inspectionLimit, storageLimitGb) ?? {}),
            },
            reason,
          });
          if (!result.ok) throw new Error(result.error);
          setConfirming(false);
          onClose();
        }}
      />
    </>
  );
}

function numberFieldValue(value: number | null): string {
  return value === null ? '' : String(value);
}

function buildResourceOverrides(inspections: string, storage: string): Record<string, number> | null {
  const values = [
    ['inspections_limit', inspections],
    ['storage_limit_gb', storage],
  ] as const;
  const overrides: Record<string, number> = {};

  for (const [key, rawValue] of values) {
    const value = rawValue.trim();
    if (!value) continue;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 0) return null;
    overrides[key] = parsed;
  }

  return overrides;
}

/** O payload substitui a coluna inteira: preserva o que esta tela não edita (ex.: billing_cycle). */
function mergeResourceOverrides(existing: ReturnType<typeof jsonObject>, custom: Record<string, number>) {
  const kept = Object.fromEntries(Object.entries(existing ?? {}).filter(([key]) => key !== 'inspections_limit' && key !== 'storage_limit_gb'));
  return { ...kept, ...custom };
}

function DateField({
  label,
  value,
  onChange,
  required,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  const id = `subscription-${label.toLowerCase().replace(/\s+/g, '-')}`;
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>
        {label}
        {required && <span className="ml-0.5 text-destructive">*</span>}
      </Label>
      <Input id={id} type="datetime-local" value={value} onChange={(event) => onChange(event.target.value)} required={required} />
    </div>
  );
}

function SelectField({
  label,
  value,
  disabled,
  onChange,
  required,
  children,
}: {
  label: string;
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
  required?: boolean;
  children: ReactNode;
}) {
  const id = `subscription-${label.toLowerCase().replace(/\s+/g, '-')}`;
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>
        {label}
        {required && <span className="ml-0.5 text-destructive">*</span>}
      </Label>
      <Select value={value} onValueChange={onChange} disabled={disabled} required={required}>
        <SelectTrigger id={id} className="h-11 w-full text-sm">
          <SelectValue placeholder="Selecione" />
        </SelectTrigger>
        <SelectContent>{children}</SelectContent>
      </Select>
    </div>
  );
}

function subscriptionMetrics(rows: SubscriptionRow[]) {
  const now = Date.now();
  const inThirtyDays = now + 30 * 24 * 60 * 60 * 1000;
  const renewals = rows.filter((row) => {
    if (!row.current_period_end || ['canceled', 'expired'].includes(row.status)) return false;
    const end = new Date(row.current_period_end).getTime();
    return end >= now && end <= inThirtyDays;
  });
  const healthy = rows.filter((row) => ['trial', 'active'].includes(row.status)).length;
  const safe = renewals.filter((row) => daysUntil(row.current_period_end) > 14 && !['grace', 'past_due', 'suspended'].includes(row.status));
  const watch = renewals.filter((row) => {
    const days = daysUntil(row.current_period_end);
    return days > 7 && days <= 14 && !['grace', 'past_due', 'suspended'].includes(row.status);
  });
  const atRisk = renewals.filter((row) => !safe.includes(row) && !watch.includes(row));
  // Vencimento mais próximo primeiro; ciclos sem data ficam no fim, mas continuam na lista.
  const endOf = (row: SubscriptionRow) => row.current_period_end ? new Date(row.current_period_end).getTime() : Number.MAX_SAFE_INTEGER;
  const priorityRows = [...rows].sort((left, right) => endOf(left) - endOf(right));
  // Receita recorrente: só contratos pagantes (teste e suspensão ficam fora).
  const paying = rows.filter((row) => ['active', 'grace', 'past_due'].includes(row.status));
  return {
    trial: rows.filter((row) => ['trial', 'trialing'].includes(row.status)).length,
    active: rows.filter((row) => row.status === 'active').length,
    grace: rows.filter((row) => row.status === 'grace').length,
    pastDue: rows.filter((row) => ['past_due', 'suspended'].includes(row.status)).length,
    recurring: paying.length,
    healthy,
    healthyPercent: rows.length ? Math.round(healthy * 100 / rows.length) : 100,
    renewals,
    safe,
    watch,
    atRisk,
    priorityRows,
    mrrCents: paying.reduce((total, row) => total + (monthlyPriceCents(row) || 0), 0),
    renewalCents: renewals.reduce((total, row) => total + (monthlyPriceCents(row) || 0), 0),
  };
}

function monthlyPriceCents(subscription: SubscriptionRow) {
  const plan = subscription.plans;
  const version = plan?.plan_versions.find((item) => item.version === plan.current_version)
    || [...(plan?.plan_versions ?? [])].sort((left, right) => right.version - left.version)[0];
  const configuration = jsonObject(version?.configuration);
  const commercial = jsonObject(configuration?.commercial);
  const cycle = jsonObject(subscription.overrides)?.billing_cycle;
  const annual = cycle === 'annual' || cycle === 'yearly' ? jsonNumber(commercial?.annual_price_cents) : null;
  return annual === null ? jsonNumber(commercial?.monthly_price_cents) : Math.round(annual / 12);
}

function daysUntil(value: string | null) {
  return value ? Math.ceil((new Date(value).getTime() - Date.now()) / (24 * 60 * 60 * 1000)) : Number.POSITIVE_INFINITY;
}

/** Dias de atraso do fim do trial quando o ciclo continua no status 'trial'. */
function trialOverdueDays(subscription: SubscriptionRow): number | null {
  if (subscription.status !== 'trial' || !subscription.trial_ends_at) return null;
  const end = new Date(subscription.trial_ends_at).getTime();
  const days = Math.floor((Date.now() - end) / (24 * 60 * 60 * 1000));
  return days >= 0 ? days : null;
}

function formatCompactCurrency(cents: number) {
  if (!cents) return 'R$ 0';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(cents / 100);
}

function formatCurrency(cents: number | null) {
  if (cents === null) return 'Personalizado';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(cents / 100);
}

function formatShortDate(value: string) {
  return new Date(value).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}

function isoOrEmpty(value: string) {
  return value ? new Date(value).toISOString() : '';
}
