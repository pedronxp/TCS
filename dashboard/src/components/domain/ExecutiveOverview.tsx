import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Building2, ClipboardCheck, Headphones, Info, Link2, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, Cell, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent } from '@/components/ui/Card';
import { useAccountLinksOverview, COUNTED_SITUATIONS } from '@/hooks/useAccountLinks';
import { supabase } from '@/lib/supabase';
import type { InternalPermission } from '@/types/internal';

type Metric = { key: string; label: string; value: number };
type SeriesPoint = { mes: string; vistorias: number };

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const monthLabel = (value: string) => MONTHS[Number(value.split('-')[1]) - 1] ?? value;

function parseSeries(value: unknown): SeriesPoint[] {
  const raw = (value as { series_6m?: unknown } | null | undefined)?.series_6m;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => item as { mes?: unknown; vistorias?: unknown })
    .filter((item): item is SeriesPoint => typeof item.mes === 'string' && typeof item.vistorias === 'number');
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? one : many}`;
const isCurrentMonth = (value: string) => value === new Date().toISOString().slice(0, 7);
const find = (metrics: Metric[], key: string) => metrics.find((metric) => metric.key === key)?.value;

/**
 * Visão geral do owner (prancha Web-Console-Inicio). Cada bloco só aparece quando há dado
 * real para ele: nada é estimado e o que a tela não tem fica de fora.
 */
export function ExecutiveOverview({ metrics, can, billingActive }: {
  metrics: Metric[];
  can: (permission: InternalPermission) => boolean;
  billingActive: boolean;
}) {
  const canLinks = can('customer.read');
  const canAnalytics = can('commercial.read');
  const links = useAccountLinksOverview({ enabled: canLinks, staleTime: 60_000 });
  const analytics = useQuery({
    queryKey: ['owner-analytics-home'],
    enabled: canAnalytics,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_owner_analytics');
      if (error) throw error;
      return data;
    },
  });

  const accounts = Array.isArray(links.data?.accounts) ? links.data.accounts : [];
  const toDistribute = accounts.filter((account) => COUNTED_SITUATIONS.includes(account.situation));
  const orphanInspections = toDistribute.reduce((sum, account) => sum + (account.orphan_count ?? 0), 0);
  const duplicated = [...new Set(accounts.filter((account) => account.duplicate_ids.length > 0).map((account) => account.name))];
  const hasLinks = Array.isArray(links.data?.accounts);

  const series = parseSeries(analytics.data);
  const current = series[series.length - 1];
  const previous = series[series.length - 2];

  const customers = find(metrics, 'customers');
  const support = find(metrics, 'support');
  const sla = find(metrics, 'sla') ?? 0;
  const onboarding = find(metrics, 'onboarding');
  const pastDue = find(metrics, 'past_due') ?? 0;
  const renewals = find(metrics, 'renewals') ?? 0;

  const steps: Array<{ key: string; title: string; detail: string; to: string; allowed: boolean }> = [
    { key: 'sla', title: 'Tratar SLAs violados', detail: `${plural(sla, 'chamado passou', 'chamados passaram')} do prazo`, to: '/app/suporte', allowed: can('support.read') && sla > 0 },
    { key: 'orphans', title: 'Distribuir contas sem organização', detail: `${plural(toDistribute.length, 'conta', 'contas')} e ${plural(orphanInspections, 'vistoria', 'vistorias')} fora de organização`, to: '/app/vinculos', allowed: canLinks && toDistribute.length > 0 },
    { key: 'duplicates', title: 'Conferir nomes repetidos', detail: `${duplicated.slice(0, 2).join(', ')} ${duplicated.length === 1 ? 'aparece' : 'aparecem'} em mais de uma conta`, to: '/app/vinculos', allowed: canLinks && duplicated.length > 0 },
    { key: 'past_due', title: 'Abrir contas em risco', detail: plural(pastDue, 'assinatura em risco', 'assinaturas em risco'), to: '/app/assinaturas', allowed: billingActive && can('commercial.read') && pastDue > 0 },
    { key: 'renewals', title: 'Planejar renovações', detail: `${plural(renewals, 'renovação', 'renovações')} nos próximos 30 dias`, to: '/app/assinaturas', allowed: billingActive && can('commercial.read') && renewals > 0 },
  ].filter((step) => step.allowed);

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" role="group" aria-label="Indicadores principais">
        {hasLinks && canLinks && (
          <Kpi to="/app/vinculos" icon={Link2} tone="warning" label="Fora de organização" value={orphanInspections} unit={orphanInspections === 1 ? 'vistoria' : 'vistorias'} hint={`${plural(toDistribute.length, 'conta', 'contas')} para distribuir em Vínculos`} />
        )}
        {customers !== undefined && (
          <Kpi to="/app/clientes" icon={Building2} tone="primary" label="Clientes cadastrados" value={customers} hint="Base cadastrada no painel" />
        )}
        {current && (
          <Kpi to="/app/negocio/indicadores" icon={ClipboardCheck} tone="success" label={isCurrentMonth(current.mes) ? 'Vistorias no mês' : `Vistorias em ${monthLabel(current.mes)}/${current.mes.slice(0, 4)}`} value={current.vistorias}
            hint={previous ? `${monthLabel(previous.mes)} fechou com ${previous.vistorias.toLocaleString('pt-BR')}` : 'Último mês com dados'} />
        )}
        {support !== undefined && (
          <Kpi to="/app/suporte" icon={Headphones} tone="warning" label="Chamados abertos" value={support} hint={sla > 0 ? `${sla} com SLA violado` : 'Nenhum SLA violado retornado'} urgent={sla > 0} />
        )}
      </div>

      {!billingActive && (
        <div role="note" className="flex items-start gap-3 rounded-lg border border-border bg-card p-4">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold">Cobrança desativada</p>
            <p className="mt-1 text-sm text-muted-foreground">Faturas, comprovantes e checkout estão desligados. Nenhuma fatura é gerada e nenhum acesso é bloqueado por assinatura. Os dados já registrados foram preservados.</p>
          </div>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)]">
        {series.length > 0 && (
          <Card className="shadow-none">
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-[17px] font-semibold">Vistorias por mês</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">Todas as organizações · últimos {series.length} meses</p>
                </div>
                {canAnalytics && <Link to="/app/negocio/indicadores" className="text-sm font-medium text-primary hover:underline">Indicadores</Link>}
              </div>
              <div className="mt-4 h-56" role="img" aria-label={`Vistorias por mês: ${series.map((point) => `${monthLabel(point.mes)} ${point.vistorias}`).join(', ')}`}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={series.map((point) => ({ mes: monthLabel(point.mes), vistorias: point.vistorias }))}>
                    <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="mes" tickLine={false} axisLine={false} tick={{ fontSize: 12 }} />
                    <YAxis tickLine={false} axisLine={false} width={40} tick={{ fontSize: 12 }} />
                    <Tooltip cursor={{ fill: 'hsl(var(--muted))' }} />
                    <Bar dataKey="vistorias" name="Vistorias" radius={[6, 6, 0, 0]}>
                      {series.map((point, index) => <Cell key={point.mes} fill={index === series.length - 1 ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground) / 0.35)'} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        )}

        <Card className="shadow-none">
          <CardContent className="p-5">
            <h2 className="text-[17px] font-semibold">Resumo para decisão</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Próximos passos ordenados por impacto</p>
            {steps.length === 0 ? (
              <p className="mt-4 rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">Nenhuma decisão pendente retornada pelos serviços. Isso não confirma ausência de risco fora deste painel.</p>
            ) : (
              <ol className="mt-3 divide-y divide-border">
                {steps.map((step, index) => (
                  <li key={step.key}>
                    <Link to={step.to} className="group flex items-start gap-3 py-3 outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary" aria-hidden="true">{index + 1}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold">{step.title}</span>
                        <span className="block text-xs text-muted-foreground">{step.detail}</span>
                      </span>
                      <ArrowRight className="mt-1 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ol>
            )}
            {onboarding !== undefined && (
              <Link to="/app/clientes" className="mt-3 flex items-center justify-between rounded-lg bg-muted px-3 py-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <span><span className="font-semibold">Implantação</span> <span className="text-muted-foreground">· {plural(onboarding, 'em jornada de ativação', 'em jornada de ativação')}</span></span>
                <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </Link>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

const KPI_TONE = {
  primary: 'bg-primary/10 text-primary',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
} as const;

function Kpi({ to, icon: Icon, tone, label, value, unit, hint, urgent }: { to: string; icon: LucideIcon; tone: keyof typeof KPI_TONE; label: string; value: number; unit?: string; hint: string; urgent?: boolean }) {
  return (
    <Link to={to} className="rounded-lg border border-border bg-card p-5 outline-none transition-colors hover:border-foreground/20 focus-visible:ring-2 focus-visible:ring-ring">
      <span className={`grid h-9 w-9 place-items-center rounded-lg ${KPI_TONE[tone]}`}><Icon className="h-[18px] w-[18px]" aria-hidden="true" /></span>
      <p className="mt-4 text-xs font-semibold text-muted-foreground">{label}</p>
      <p className="mt-1 flex items-baseline gap-1.5">
        <span className="text-3xl font-bold tabular-nums tracking-[-0.02em]">{value.toLocaleString('pt-BR')}</span>
        {unit && <span className="text-sm text-muted-foreground">{unit}</span>}
      </p>
      <p className={urgent ? 'mt-1 text-xs font-medium text-risk-r4' : 'mt-1 text-xs text-muted-foreground'}>{hint}</p>
    </Link>
  );
}
