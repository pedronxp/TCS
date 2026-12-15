import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Building2,
  CalendarClock,
  CircleAlert,
  CircleDollarSign,
  CreditCard,
  FileClock,
  GitBranch,
  Headphones,
  History,
  ListTodo,
  RefreshCw,
  ServerCog,
  TimerReset,
  TrendingUp,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { useBillingActive } from '@/hooks/useBillingActive';
import { jsonArray, jsonNumber, jsonObject, jsonString } from '@/lib/json';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { customerDetailPath } from '@/lib/customerRoutes';
import type { InternalPermission } from '@/types/internal';
import { ExecutiveOverview } from '@/components/domain/ExecutiveOverview';
import { BotServiceStatus } from '@/components/bot/BotServiceStatus';

export interface DashboardMetric {
  key: string;
  label: string;
  value: number;
}

export interface DashboardAttention {
  type: string;
  label: string;
  detail: string | null;
  status: string | null;
  customerId: string | null;
  dueAt: string | null;
}

export interface DashboardData {
  kind: 'executive' | 'technical';
  metrics: DashboardMetric[];
  attention: DashboardAttention[];
  release: { published: string; minimum: string; development: string } | null;
}

type ConsoleAction = {
  label: string;
  description: string;
  to: string;
  permission: InternalPermission;
  icon: LucideIcon;
};

type CanAccess = (permission: InternalPermission) => boolean;

type AttentionAction = {
  destination: string | null;
  unavailableReason: string | null;
};

const executiveActions: ConsoleAction[] = [
  { label: 'Abrir clientes', description: 'Carteira, implantação e acesso.', to: '/app/clientes', permission: 'customer.read', icon: Building2 },
  { label: 'Revisar assinaturas', description: 'Ciclos, renovações e pendências.', to: '/app/assinaturas', permission: 'commercial.read', icon: CreditCard },
  { label: 'Atender suporte', description: 'Fila, prioridade e SLA.', to: '/app/suporte', permission: 'support.read', icon: Headphones },
  { label: 'Consultar auditoria', description: 'Eventos e decisões registradas.', to: '/app/auditoria', permission: 'audit.read', icon: History },
];

const technicalActions: ConsoleAction[] = [
  { label: 'Abrir builds', description: 'Fila, execução e falhas recentes.', to: '/app/desenvolvimento/builds', permission: 'build.request', icon: Boxes },
  { label: 'Revisar versões', description: 'Publicada, mínima e desenvolvimento.', to: '/app/desenvolvimento/versoes', permission: 'technical.read', icon: GitBranch },
  { label: 'Investigar logs', description: 'Erros e eventos técnicos.', to: '/app/desenvolvimento/logs', permission: 'technical.read', icon: ServerCog },
  { label: 'Consultar auditoria', description: 'Rastreabilidade das operações.', to: '/app/auditoria', permission: 'audit.read', icon: History },
];

function parseDashboard(value: import('@/types/supabase').Json | null): DashboardData {
  const root = jsonObject(value);
  const kind = jsonString(root?.kind) === 'technical' ? 'technical' : 'executive';
  const metrics = jsonArray(root?.metrics)
    .map(jsonObject)
    .filter(Boolean)
    .map((item) => ({
      key: jsonString(item?.key) || 'metric',
      label: jsonString(item?.label) || 'Indicador',
      value: jsonNumber(item?.value) || 0,
    }));
  const attention = jsonArray(root?.attention)
    .map(jsonObject)
    .filter(Boolean)
    .map((item) => ({
      type: jsonString(item?.type) || 'event',
      label: jsonString(item?.label) || 'Evento',
      detail: jsonString(item?.detail),
      status: jsonString(item?.status),
      customerId: jsonString(item?.customer_id),
      dueAt: jsonString(item?.due_at),
    }));
  const rawRelease = jsonObject(root?.release);

  return {
    kind,
    metrics,
    attention,
    release: rawRelease
      ? {
          published: jsonString(rawRelease?.published_version) || '—',
          minimum: jsonString(rawRelease?.minimum_version) || '—',
          development: jsonString(rawRelease?.development_version) || '—',
        }
      : null,
  };
}

async function fetchDashboard(): Promise<DashboardData> {
  const { data, error } = await supabase.rpc('get_internal_dashboard');
  if (error) throw error;
  return parseDashboard(data ?? null);
}

export function DashboardHome() {
  const { profile, can } = useAuth();
  const billingActive = useBillingActive();
  const query = useQuery({
    queryKey: ['internal-dashboard', profile?.userId, profile?.role],
    queryFn: fetchDashboard,
    enabled: Boolean(profile),
  });

  if (!profile) return null;
  if (query.isLoading) return <DashboardSkeleton technical={profile.role === 'developer'} />;
  if (query.isError) return <DashboardError retrying={query.isFetching} onRetry={() => void query.refetch()} />;

  const data = query.data;
  const technical = data?.kind === 'technical';
  // Cobrança desligada: sem avisos de vencimento/renovação no painel.
  const isBillingSignal = (key: string) => key === 'past_due' || key === 'renewals' || key === 'renewal';
  const metrics = (data?.metrics ?? []).filter((metric) => billingActive || !isBillingSignal(metric.key));
  const attention = (data?.attention ?? []).filter((item) => billingActive || !isBillingSignal(item.type));
  const actions = (technical ? technicalActions : executiveActions).filter((action) => can(action.permission));
  const updatedLabel = query.dataUpdatedAt ? new Date(query.dataUpdatedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
  const todayLabel = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

  return (
    <div className="space-y-4 pb-8">
      <header className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-3xl">
          <h1 className="text-[28px] font-bold leading-[34px] tracking-[0.36px]">
            {technical ? 'O que exige investigação agora' : 'Visão geral'}
          </h1>
          <p className="mt-0.5 text-[15px] leading-5 text-muted-foreground">
            {technical
              ? `${capitalize(todayLabel)}. Acompanhe builds, falhas recentes e versões ativas sem misturar indicadores comerciais.`
              : `${capitalize(todayLabel)}${updatedLabel ? ` · dados até ${updatedLabel}` : ''}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => void query.refetch()} disabled={query.isFetching}>
            <RefreshCw className={cn(query.isFetching && 'animate-spin motion-reduce:animate-none')} aria-hidden="true" />
            {query.isFetching ? 'Atualizando…' : 'Atualizar dados'}
          </Button>
        </div>
      </header>

      <BotServiceStatus workspace="internal" hideWhenHealthy />

      {metrics.length > 0 ? (
        technical ? <MetricGrid metrics={metrics} technical /> : <ExecutiveOverview metrics={metrics} can={can} billingActive={billingActive} />
      ) : (
        <EmptyPanel
          icon={CircleAlert}
          title="Indicadores ainda não disponíveis"
          description="O serviço não retornou métricas para este perfil. Nenhum valor foi estimado."
        />
      )}

      {technical && <ReleasePanel release={data?.release ?? null} />}

      {technical ? (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.48fr)_minmax(320px,1fr)]">
          <AttentionPanel items={attention} technical={technical} can={can} />
          <ActionsPanel actions={actions} technical={technical} />
        </div>
      ) : (
        // Executiva: os atalhos de "Próximo passo" repetiam o menu e saíram (prancha). As
        // prioridades por cliente ficam só quando existem: é a lista nominal que o resumo não traz.
        attention.length > 0 && <AttentionPanel items={attention} technical={technical} can={can} />
      )}
    </div>
  );
}

function MetricGrid({ metrics, technical }: { metrics: DashboardMetric[]; technical: boolean }) {
  return (
    <section aria-labelledby="dashboard-metrics-title">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 id="dashboard-metrics-title" className="text-lg font-semibold">
            {technical ? 'Sinais das últimas 24 horas e 7 dias' : 'Panorama da operação'}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">Valores fornecidos pelo painel interno.</p>
        </div>
      </div>
      <div className={cn(
        'mt-5 grid gap-3',
        technical ? 'sm:grid-cols-2 xl:grid-cols-5' : 'sm:grid-cols-2 xl:grid-cols-12',
      )}>
        {metrics.map((metric) => {
          const urgent = isUrgentMetric(metric);
          const config = metricPresentation(metric);
          return (
            <article key={metric.key} className={cn(
              'min-w-0 rounded-lg border border-border/75 bg-card p-5 shadow-sm transition-all duration-200 motion-reduce:transition-none hover:-translate-y-0.5 hover:border-foreground/15 hover:shadow-md',
              technical ? 'xl:col-span-1' : metricSpan(metric.key),
              urgent && 'border-warning/35 bg-warning-soft/35',
            )}>
              <div className="flex items-start justify-between gap-3">
                <span className={cn('grid h-10 w-10 place-items-center rounded-xl', config.iconClassName)}>
                  <config.icon className="h-5 w-5" aria-hidden="true" />
                </span>
                {urgent && <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-1 text-xs font-semibold text-warning"><AlertTriangle className="h-3 w-3" aria-hidden="true" />Revisar</span>}
              </div>
              <p className="mt-5 max-w-[24ch] text-xs font-semibold text-muted-foreground">{metric.label}</p>
              <p className="mt-2 text-3xl font-bold tabular-nums tracking-[-0.04em]">{metric.value.toLocaleString('pt-BR')}</p>
              <p className="mt-1 text-xs text-muted-foreground">{metricHint(metric, technical)}</p>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function metricPresentation(metric: DashboardMetric): { icon: LucideIcon; iconClassName: string } {
  switch (metric.key) {
    case 'customers': return { icon: UsersRound, iconClassName: 'bg-primary/10 text-primary' };
    case 'subscriptions': return { icon: CircleDollarSign, iconClassName: 'bg-success-soft text-success' };
    case 'renewals': return { icon: CalendarClock, iconClassName: 'bg-info-soft text-info' };
    case 'past_due': return { icon: AlertTriangle, iconClassName: 'bg-warning-soft text-warning' };
    case 'support': return { icon: Headphones, iconClassName: 'bg-muted text-muted-foreground' };
    case 'sla': return { icon: TimerReset, iconClassName: 'bg-warning-soft text-warning' };
    case 'onboarding': return { icon: TrendingUp, iconClassName: 'bg-primary/10 text-primary' };
    default: return { icon: ListTodo, iconClassName: 'bg-muted text-muted-foreground' };
  }
}

function metricSpan(key: string) {
  if (key === 'customers' || key === 'subscriptions' || key === 'renewals') return 'xl:col-span-4';
  return 'xl:col-span-3';
}

function metricHint(metric: DashboardMetric, technical: boolean) {
  if (technical) return 'Atualização conforme o serviço interno';
  switch (metric.key) {
    case 'customers': return 'Base cadastrada no painel';
    case 'subscriptions': return 'Ciclos ativos, trial ou carência';
    case 'renewals': return 'Vencimento nos próximos 30 dias';
    case 'past_due': return metric.value > 0 ? 'Necessita revisão comercial' : 'Nenhum registro retornado';
    case 'support': return 'Fila ainda não resolvida';
    case 'sla': return metric.value > 0 ? 'Necessita resposta imediata' : 'Sem violação retornada';
    case 'onboarding': return 'Organizações em onboarding ou piloto';
    default: return 'Dado fornecido pelo painel';
  }
}

function ReleasePanel({ release }: { release: DashboardData['release'] }) {
  return (
    <section aria-labelledby="release-title">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle id="release-title" className="text-lg">Referência de versões</CardTitle>
        </CardHeader>
        <CardContent>
          {release ? (
            <dl className="grid gap-3 sm:grid-cols-3">
              {[
                ['Publicada', release.published],
                ['Mínima suportada', release.minimum],
                ['Em desenvolvimento', release.development],
              ].map(([label, value]) => (
                <div key={label} className="rounded-md border border-border bg-secondary/45 p-4">
                  <dt className="text-xs font-semibold text-muted-foreground">{label}</dt>
                  <dd className="mt-2 font-mono text-sm font-semibold text-foreground">{value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">Nenhuma configuração de release foi retornada.</p>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

function AttentionPanel({ items, technical, can }: { items: DashboardAttention[]; technical: boolean; can: CanAccess }) {
  return (
    <Card className={cn('shadow-none', items.length > 0 && 'border-warning/20')}>
      <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
        <div>
          <CardTitle className="text-lg">{technical ? 'Eventos para investigar' : 'Prioridades operacionais'}</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">
            {technical ? 'Alertas técnicos recentes retornados pelo serviço.' : 'Renovações, pendências e SLAs retornados pelo serviço.'}
          </p>
        </div>
        <Badge variant="secondary">{items.length}</Badge>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="rounded-md border border-dashed border-border p-5 text-sm leading-6 text-muted-foreground">
            Nenhuma prioridade foi retornada. Isso não confirma ausência de risco fora deste painel.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {items.map((item, index) => {
              const action = attentionAction(item, technical, can);
              const tone = item.status ? attentionTone(item.status) : null;
              const tile = tone === 'destructive'
                ? 'bg-destructive-soft text-destructive'
                : tone === 'warning'
                  ? 'bg-warning-soft text-warning'
                  : 'bg-muted text-muted-foreground';
              return (
                <li key={`${item.type}-${item.customerId ?? item.label}-${index}`} className="py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3.5">
                      <span className={cn('mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl', tile)}>
                        <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-foreground">{item.label}</p>
                          {item.status && <Badge variant={tone ?? 'secondary'} className={tone === 'warning' ? 'text-foreground' : undefined}>{item.status}</Badge>}
                        </div>
                        {item.detail && <p className="mt-1 text-sm leading-6 text-muted-foreground">{item.detail}</p>}
                        {item.dueAt && (
                          <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                            <FileClock className="h-3.5 w-3.5" aria-hidden="true" />
                            <time dateTime={item.dueAt}>{formatDateTime(item.dueAt)}</time>
                          </p>
                        )}
                      </div>
                    </div>
                    {action.destination ? (
                      <Button asChild variant="outline" size="sm" className="self-start">
                        <Link to={action.destination}>Abrir <ArrowRight aria-hidden="true" /></Link>
                      </Button>
                    ) : (
                      <p className="max-w-[24ch] text-xs leading-5 text-muted-foreground">
                        {action.unavailableReason}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function ActionsPanel({ actions, technical }: { actions: ConsoleAction[]; technical: boolean }) {
  return (
    <Card className="bg-muted/45 shadow-none">
      <CardHeader>
        <CardTitle className="text-lg">Próximo passo</CardTitle>
        <p className="text-sm text-muted-foreground">
          {technical ? 'Atalhos técnicos liberados para seu perfil.' : 'Atalhos operacionais liberados para seu perfil.'}
        </p>
      </CardHeader>
      <CardContent>
        {actions.length === 0 ? (
          <p className="text-sm leading-6 text-muted-foreground">Seu perfil não possui outro módulo disponível neste contexto.</p>
        ) : (
          <div className="space-y-2">
            {actions.map((action, index) => (
              <Link
                key={action.to}
                to={action.to}
                className={cn(
                  'group flex min-h-16 items-center gap-3.5 rounded-xl border px-4 py-3 outline-none transition-all duration-200 motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-ring hover:-translate-y-0.5 hover:shadow-md',
                  index === 0 ? 'border-success/40 bg-card shadow-sm hover:border-success' : 'border-border/70 bg-card/60 hover:border-border',
                )}
              >
                <span className={cn(
                  'grid h-9 w-9 shrink-0 place-items-center rounded-lg',
                  index === 0 ? 'bg-success-soft text-success' : 'bg-muted text-muted-foreground',
                )}>
                  <action.icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-foreground">{action.label}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{action.description}</span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
              </Link>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function DashboardSkeleton({ technical }: { technical: boolean }) {
  return (
    <div className="mx-auto max-w-[1440px] space-y-8" role="status" aria-label="Carregando painel interno">
      <span className="sr-only">Carregando painel interno…</span>
      <div className="border-b border-border pb-7">
        <Skeleton className="h-3 w-32 motion-reduce:animate-none" />
        <Skeleton className="mt-4 h-10 w-full max-w-xl motion-reduce:animate-none" />
        <Skeleton className="mt-3 h-5 w-full max-w-2xl motion-reduce:animate-none" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: technical ? 5 : 7 }, (_, index) => (
          <Skeleton key={index} className="h-[148px] motion-reduce:animate-none" />
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)]">
        <Skeleton className="h-[320px] motion-reduce:animate-none" />
        <Skeleton className="h-[320px] motion-reduce:animate-none" />
      </div>
    </div>
  );
}

function DashboardError({ retrying, onRetry }: { retrying: boolean; onRetry: () => void }) {
  return (
    <Card className="mx-auto max-w-2xl" role="alert">
      <CardContent className="flex min-h-[280px] flex-col items-center justify-center p-8 text-center">
        <span className="grid h-11 w-11 place-items-center rounded-full bg-destructive-soft text-destructive">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </span>
        <h1 className="mt-5 text-xl font-semibold">Não foi possível carregar o painel</h1>
        <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
          Os indicadores não foram substituídos por estimativas. Tente consultar o serviço novamente.
        </p>
        <Button className="mt-5" variant="outline" onClick={onRetry} disabled={retrying}>
          <RefreshCw className={cn('h-4 w-4', retrying && 'animate-spin motion-reduce:animate-none')} aria-hidden="true" />
          {retrying ? 'Consultando…' : 'Tentar novamente'}
        </Button>
      </CardContent>
    </Card>
  );
}

function EmptyPanel({ icon: Icon, title, description }: { icon: LucideIcon; title: string; description: string }) {
  return (
    <Card>
      <CardContent className="flex min-h-[180px] flex-col items-center justify-center p-8 text-center">
        <Icon className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
        <h2 className="mt-4 font-semibold">{title}</h2>
        <p className="mt-2 max-w-lg text-sm leading-6 text-muted-foreground">{description}</p>
      </CardContent>
    </Card>
  );
}

function isUrgentMetric(metric: DashboardMetric) {
  return metric.value > 0 && ['past_due', 'sla', 'builds_failed', 'sync', 'storage', 'errors'].includes(metric.key);
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function attentionAction(item: DashboardAttention, technical: boolean, can: CanAccess): AttentionAction {
  let destination: string | null = null;
  let permission: InternalPermission | null = null;

  if (technical) {
    destination = '/app/desenvolvimento/logs';
    permission = 'technical.read';
  } else if (item.type === 'support') {
    destination = '/app/suporte';
    permission = 'support.read';
  } else if (item.customerId) {
    destination = customerDetailPath(item.customerId);
    permission = 'customer.read';
  } else if (item.type === 'renewal') {
    destination = '/app/assinaturas';
    permission = 'commercial.read';
  }

  if (!destination || !permission) {
    return {
      destination: null,
      unavailableReason: 'Este tipo de alerta não possui um módulo de destino.',
    };
  }

  if (!can(permission)) {
    return {
      destination: null,
      unavailableReason: 'Seu perfil pode acompanhar este alerta, mas não tem acesso ao módulo correspondente.',
    };
  }

  return { destination, unavailableReason: null };
}

function attentionTone(status: string): 'secondary' | 'warning' | 'destructive' {
  if (['critical', 'error', 'failed'].includes(status)) return 'destructive';
  if (['warning', 'high', 'past_due'].includes(status)) return 'warning';
  return 'secondary';
}

function formatDateTime(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'Data não informada';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}
