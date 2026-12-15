import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Building2, CircleAlert, CreditCard, Headphones, Link2, Sparkles, UsersRound, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AsyncBoundary } from '@/components/states/AsyncBoundary';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { PageHeader } from '@/components/domain/PageHeader';
import { MonthlyInspectionsChart, parseInspectionSeries } from '@/components/domain/MonthlyInspectionsChart';
import { useAuth } from '@/contexts/AuthContext';
import { useBillingActive } from '@/hooks/useBillingActive';
import { cn } from '@/lib/utils';
import { useAccountLinksOverview, COUNTED_SITUATIONS } from '@/hooks/useAccountLinks';
import { jsonArray, jsonNumber, jsonObject, jsonString } from '@/lib/json';
import { supabase } from '@/lib/supabase';
import { customerDetailPath } from '@/lib/customerRoutes';
import type { Json } from '@/types/supabase';

type Metric = { key: string; label: string; value: number };
type Priority = { type: string; label: string; detail: string | null; status: string | null; customerId: string | null; dueAt: string | null };

function parseBusiness(value: Json | null) {
  const root = jsonObject(value);
  return {
    metrics: jsonArray(root?.metrics).map(jsonObject).filter(Boolean).map((row) => ({
      key: jsonString(row?.key) || 'metric',
      label: jsonString(row?.label) || 'Indicador',
      value: jsonNumber(row?.value) || 0,
    })) as Metric[],
    priorities: jsonArray(root?.attention).map(jsonObject).filter(Boolean).map((row) => ({
      type: jsonString(row?.type) || 'event',
      label: jsonString(row?.label) || 'Evento',
      detail: jsonString(row?.detail),
      status: jsonString(row?.status),
      customerId: jsonString(row?.customer_id),
      dueAt: jsonString(row?.due_at),
    })) as Priority[],
  };
}

export function CommercialMetricsPage() {
  const { profile, can } = useAuth();
  const billingActive = useBillingActive();
  const analytics = useQuery({
    queryKey: ['owner-analytics-home'],
    enabled: Boolean(profile),
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_owner_analytics');
      if (error) throw error;
      return data;
    },
  });
  const links = useAccountLinksOverview({ enabled: can('customer.read'), staleTime: 60_000 });
  const series = parseInspectionSeries(analytics.data);
  const quality = parseQuality(analytics.data);
  const unlinked = Array.isArray(links.data?.accounts) ? links.data.accounts.filter((account) => COUNTED_SITUATIONS.includes(account.situation)) : null;
  const query = useQuery({
    queryKey: ['commercial-metrics', profile?.userId, profile?.role],
    enabled: Boolean(profile),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_internal_dashboard');
      if (error) throw error;
      return parseBusiness(data);
    },
  });
  const metrics = query.data?.metrics ?? [];
  const priorities = query.data?.priorities ?? [];
  const businessMetrics = ['customers', ...(billingActive ? ['subscriptions', 'renewals', 'past_due'] : [])].map((key) => (
    metrics.find((metric) => metric.key === key) ?? { key, label: labelFor(key), value: 0 }
  ));
  const support = metrics.find((metric) => metric.key === 'support')?.value ?? 0;
  const breachedSla = metrics.find((metric) => metric.key === 'sla')?.value ?? 0;
  const kpiCount = businessMetrics.length + (unlinked ? 1 : 0) + 1;

  return (
    <div className="page-stack">
      <PageHeader
        title="Indicadores"
        description={billingActive ? 'Acompanhe carteira, renovações e suporte usando os dados operacionais do console.' : 'Acompanhe carteira e suporte usando os dados operacionais do console.'}
      />

      <AsyncBoundary
        loading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        empty={false}
      >
        <section className={cn('grid grid-cols-2 gap-3', kpiCount >= 4 ? 'xl:grid-cols-4' : 'xl:grid-cols-3')} aria-label="Panorama comercial">
          {businessMetrics.map((metric) => (
            <KpiCard key={metric.key} icon={metric.key === 'customers' ? UsersRound : CreditCard} label={metric.key === 'customers' ? 'Clientes cadastrados' : metric.label} value={metric.value} hint={metric.key === 'customers' ? 'Base cadastrada no painel' : undefined} />
          ))}
          {unlinked && <KpiCard icon={Link2} label="Sem organização" value={unlinked.length} unit={unlinked.length === 1 ? 'conta' : 'contas'} hint={(() => { const total = unlinked.reduce((sum, account) => sum + (account.orphan_count ?? 0), 0); return `${total.toLocaleString('pt-BR')} ${total === 1 ? 'vistoria' : 'vistorias'} para distribuir`; })()} to="/app/vinculos" />}
          <KpiCard icon={Headphones} label="Chamados abertos" value={support} hint={breachedSla > 0 ? `${breachedSla} com SLA violado` : 'Nenhum SLA violado retornado'} to="/app/suporte" />
        </section>

        {(series.length > 0 || quality) && (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)]">
            {series.length > 0 && (
              <Card className="shadow-none"><CardContent className="p-5">
                <h2 className="text-[17px] font-semibold">Vistorias por mês</h2>
                <p className="mb-4 mt-0.5 text-xs text-muted-foreground">Todas as organizações · últimos {series.length} meses</p>
                <MonthlyInspectionsChart series={series} />
              </CardContent></Card>
            )}
            {quality && (
              <Card className="shadow-none"><CardContent className="p-5">
                <h2 className="text-[17px] font-semibold">Qualidade (QE)</h2>
                <p className="mb-3 mt-0.5 text-xs text-muted-foreground">Últimos 30 dias</p>
                <dl className="divide-y divide-border text-sm">
                  {quality.map(([label, value]) => <div key={label} className="flex items-center justify-between py-2.5"><dt className="text-muted-foreground">{label}</dt><dd className="font-semibold tabular-nums">{value}</dd></div>)}
                </dl>
              </CardContent></Card>
            )}
          </div>
        )}

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
          <Card className="border-warning/15 bg-muted/30 shadow-none">
            <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
              <div>
                <CardTitle>Prioridades da carteira</CardTitle>
                <p className="mt-1 text-sm text-muted-foreground">{billingActive ? 'Renovações, pendências e SLAs que pedem decisão.' : 'Pendências e SLAs que pedem decisão.'}</p>
              </div>
              <Badge variant="secondary">{priorities.length}</Badge>
            </CardHeader>
            <CardContent>
              {priorities.length ? (
                <ul className="divide-y divide-border">
                  {priorities.map((item, index) => (
                    <li key={`${item.type}-${item.customerId ?? item.label}-${index}`} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2"><p className="font-semibold">{item.label}</p>{item.status && <Badge variant={item.status === 'past_due' || item.status === 'critical' ? 'destructive' : 'secondary'}>{item.status}</Badge>}</div>
                        {item.detail && <p className="mt-1 text-sm text-muted-foreground">{item.detail}</p>}
                        {item.dueAt && <p className="mt-2 text-xs text-muted-foreground">Prazo: {formatDate(item.dueAt)}</p>}
                      </div>
                      {item.customerId ? <Link className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-primary hover:underline" to={item.type === 'support' ? '/app/suporte' : customerDetailPath(item.customerId)}>Abrir <ArrowRight className="h-4 w-4" /></Link> : null}
                    </li>
                  ))}
                </ul>
              ) : <EmptyPriorities />}
            </CardContent>
          </Card>

          <Card className="bg-card shadow-sm">
            <CardContent className="p-6">
              <p className="text-xs font-semibold text-muted-foreground">Operação conectada</p>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">O indicador não substitui o trabalho da equipe: ele aponta a próxima área para agir.</p>
              <dl className="mt-6 space-y-4 border-t border-border/80 pt-5">
                <MetricLine icon={Headphones} label="Chamados abertos" value={support} />
                <MetricLine icon={CircleAlert} label="SLAs violados" value={breachedSla} danger={breachedSla > 0} />
              </dl>
              <div className="mt-6 space-y-2">
                <QuickLink to="/app/clientes" icon={Building2} label="Abrir clientes" />
                {billingActive && <QuickLink to="/app/assinaturas" icon={CreditCard} label="Revisar assinaturas" />}
                <QuickLink to="/app/suporte" icon={Headphones} label="Atender suporte" />
              </div>
            </CardContent>
          </Card>
        </div>
      </AsyncBoundary>
    </div>
  );
}

function parseQuality(value: unknown): Array<[string, string]> | null {
  const qe = (value as { qe?: Record<string, unknown> } | null | undefined)?.qe;
  if (!qe || typeof qe !== 'object') return null;
  const num = (key: string) => (typeof qe[key] === 'number' ? (qe[key] as number) : null);
  const rated = num('avaliadas_30d');
  const approved = num('aprovadas_30d');
  const rows: Array<[string, string]> = [];
  if (rated !== null && approved !== null && rated > 0) rows.push(['Taxa de aprovação', `${Math.round((approved / rated) * 100)}%`]);
  if (num('pendentes') !== null) rows.push(['Aguardando revisão', String(num('pendentes'))]);
  if (num('tempo_medio_horas') !== null) rows.push(['Tempo médio de revisão', `${(num('tempo_medio_horas') as number).toLocaleString('pt-BR')} h`]);
  if (num('nota_media') !== null) rows.push(['Nota média', (num('nota_media') as number).toLocaleString('pt-BR')]);
  return rows.length ? rows : null;
}

function KpiCard({ icon: Icon, label, value, unit, hint, to }: { icon: LucideIcon; label: string; value: number; unit?: string; hint?: string; to?: string }) {
  const body = (
    <>
      <span className="grid h-9 w-9 place-items-center rounded-lg bg-primary/10 text-primary"><Icon className="h-[18px] w-[18px]" aria-hidden="true" /></span>
      <p className="mt-4 text-xs font-semibold text-muted-foreground">{label}</p>
      <p className="mt-1 flex items-baseline gap-1.5"><span className="text-3xl font-bold tabular-nums tracking-[-0.02em]">{value.toLocaleString('pt-BR')}</span>{unit && <span className="text-sm text-muted-foreground">{unit}</span>}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </>
  );
  const classes = 'rounded-lg border border-border bg-card p-5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring';
  return to ? <Link to={to} className={`${classes} hover:border-foreground/20`}>{body}</Link> : <div className={classes}>{body}</div>;
}

function MetricLine({ icon: Icon, label, value, danger = false }: { icon: typeof Sparkles; label: string; value: number; danger?: boolean }) {
  return <div className="flex items-center justify-between gap-3"><dt className="flex items-center gap-2 text-sm text-muted-foreground"><Icon className="h-4 w-4 text-primary" />{label}</dt><dd className={danger ? 'font-semibold tabular-nums text-destructive' : 'font-semibold tabular-nums'}>{value}</dd></div>;
}

function QuickLink({ to, icon: Icon, label }: { to: string; icon: typeof Sparkles; label: string }) {
  return <Link to={to} className="flex items-center justify-between rounded-xl border border-primary/10 bg-card px-3 py-2.5 text-sm font-semibold transition-colors hover:bg-secondary"><span className="flex items-center gap-2"><Icon className="h-4 w-4 text-primary" />{label}</span><ArrowRight className="h-4 w-4 text-muted-foreground" /></Link>;
}

function EmptyPriorities() {
  return <div className="rounded-lg border border-dashed border-border p-8 text-center"><Sparkles className="mx-auto h-6 w-6 text-primary" /><p className="mt-3 font-semibold">Nenhuma prioridade retornada</p><p className="mt-1 text-sm text-muted-foreground">Acompanhe as rotas operacionais para confirmar a situação.</p></div>;
}

function labelFor(key: string) {
  return ({ customers: 'Clientes', subscriptions: 'Assinaturas vigentes', renewals: 'Renovações em 30 dias', past_due: 'Assinaturas em risco' } as Record<string, string>)[key] ?? 'Indicador';
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'não informado' : new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}
