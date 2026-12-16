import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AsyncBoundary } from '@/components/states/AsyncBoundary';
import { Card, CardContent } from '@/components/ui/Card';
import { KpiCard, KpiGrid, type KpiTone } from '@/components/ui/KpiCard';
import { Sym, type IconComponent } from '@/components/icons/TcsSymbols';
import { PageHeader } from '@/components/domain/PageHeader';
import { BlockError, BlockLoading } from '@/components/domain/QueryBlock';
import { MonthlyInspectionsChart, parseInspectionSeries } from '@/components/domain/MonthlyInspectionsChart';
import { useAuth } from '@/contexts/AuthContext';
import { useBillingActive } from '@/hooks/useBillingActive';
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
  // Falha de indicadores ou de vínculos vira aviso no lugar do bloco, nunca ausência.
  const hasAnalytics = Array.isArray((analytics.data as { series_6m?: unknown } | null | undefined)?.series_6m);
  const analyticsFailed = !hasAnalytics && (analytics.isError || analytics.data !== undefined);
  const analyticsLoading = Boolean(profile) && !hasAnalytics && !analyticsFailed;
  const canLinks = can('customer.read');
  const linksFailed = canLinks && !Array.isArray(links.data?.accounts) && (links.isError || links.data !== undefined);
  const linksLoading = canLinks && !Array.isArray(links.data?.accounts) && !linksFailed;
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
  const orphanInspections = unlinked?.reduce((sum, account) => sum + (account.orphan_count ?? 0), 0) ?? 0;
  const updatedAt = Math.max(query.dataUpdatedAt ?? 0, analytics.dataUpdatedAt ?? 0);
  const portfolio: PortfolioRow[] = [
    ...(unlinked && unlinked.length > 0 ? [{
      key: 'unlinked', icon: Sym.person_badge, tone: 'orange' as const, title: 'Contas sem organização',
      detail: `${orphanInspections.toLocaleString('pt-BR')} ${orphanInspections === 1 ? 'vistoria fora' : 'vistorias fora'} de organização`,
      count: unlinked.length, to: '/app/vinculos', action: 'Abrir Vínculos',
    }] : []),
    ...(breachedSla > 0 ? [{
      key: 'sla', icon: Sym.clock, tone: 'red' as const, title: 'SLAs violados',
      detail: `${support.toLocaleString('pt-BR')} ${support === 1 ? 'chamado aberto' : 'chamados abertos'} no suporte`,
      count: breachedSla, to: '/app/suporte', action: 'Atender suporte',
    }] : []),
    ...(billingActive && (metrics.find((metric) => metric.key === 'past_due')?.value ?? 0) > 0 ? [{
      key: 'past_due', icon: Sym.card, tone: 'indigo' as const, title: 'Assinaturas em risco',
      detail: 'Contas com pagamento vencido', count: metrics.find((metric) => metric.key === 'past_due')?.value ?? 0,
      to: '/app/assinaturas', action: 'Revisar assinaturas',
    }] : []),
    ...priorities.map((item, index) => ({
      key: `${item.type}-${item.customerId ?? item.label}-${index}`, icon: item.type === 'support' ? Sym.help : Sym.building, tone: (item.status === 'past_due' || item.status === 'critical' ? 'red' : 'blue') as KpiTone,
      title: item.label, detail: [item.detail, item.dueAt ? `prazo ${formatDate(item.dueAt)}` : null].filter(Boolean).join(' · ') || null,
      count: null, to: item.customerId ? (item.type === 'support' ? '/app/suporte' : customerDetailPath(item.customerId)) : null, action: 'Abrir',
    })),
  ];

  return (
    <div className="page-stack">
      <PageHeader
        title="Indicadores"
        description={updatedAt > 0 ? `Carteira e operação · atualizado ${formatUpdated(updatedAt)}` : 'Carteira e operação'}
      />

      <AsyncBoundary
        loading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        empty={false}
      >
        <KpiGrid label="Panorama comercial" className={businessMetrics.length + (canLinks ? 1 : 0) + 1 === 3 ? 'lg:grid-cols-3' : undefined}>
          {businessMetrics.map((metric) => (
            <KpiCard key={metric.key} icon={metric.key === 'customers' ? Sym.building : Sym.card} tone={metric.key === 'customers' ? 'blue' : 'indigo'} label={metric.key === 'customers' ? 'Clientes cadastrados' : metric.label} value={metric.value} foot={metric.key === 'customers' ? 'Base cadastrada no painel' : undefined} />
          ))}
          {linksLoading && <BlockLoading label="Carregando contas sem organização" className="min-h-[124px]" />}
          {linksFailed && <BlockError message="Não foi possível carregar as contas sem organização." onRetry={() => void links.refetch()} busy={links.isFetching} className="min-h-[124px]" />}
          {unlinked && <KpiCard icon={Sym.person_badge} tone="orange" label="Sem organização" value={unlinked.length} unit={unlinked.length === 1 ? 'conta' : 'contas'} foot={`${orphanInspections.toLocaleString('pt-BR')} ${orphanInspections === 1 ? 'vistoria' : 'vistorias'} para distribuir`} to="/app/vinculos" />}
          <KpiCard icon={Sym.help} tone="red" label="Chamados abertos" value={support} foot={breachedSla > 0 ? `${breachedSla} com SLA violado` : 'Nenhum SLA violado'} to="/app/suporte" />
        </KpiGrid>

        {analyticsLoading && <BlockLoading label="Carregando vistorias por mês e qualidade" className="min-h-[300px]" />}
        {analyticsFailed && <BlockError message="Não foi possível carregar as vistorias por mês e a qualidade." onRetry={() => void analytics.refetch()} busy={analytics.isFetching} className="min-h-[300px]" />}

        {(series.length > 0 || quality) && (
          <div className={series.length > 0 && quality ? 'grid gap-4 xl:grid-cols-[minmax(0,1.48fr)_minmax(320px,1fr)]' : 'grid gap-4'}>
            {series.length > 0 && (
              <Card><CardContent className="p-5">
                <h2 className="text-[17px] font-semibold leading-[22px]">Vistorias por mês</h2>
                <p className="mb-4 mt-0.5 text-[13px] text-muted-foreground">Todas as organizações · últimos {series.length} meses</p>
                <MonthlyInspectionsChart series={series} />
              </CardContent></Card>
            )}
            {quality && (
              <Card><CardContent className="p-5">
                <h2 className="text-[17px] font-semibold leading-[22px]">Qualidade (QE)</h2>
                <p className="mb-3 mt-0.5 text-[13px] text-muted-foreground">Últimos 30 dias</p>
                <dl className="divide-y divide-hairline text-sm">
                  {quality.map(([label, value]) => <div key={label} className="flex items-center justify-between py-2.5"><dt className="text-muted-foreground">{label}</dt><dd className="font-semibold tabular-nums">{value}</dd></div>)}
                </dl>
              </CardContent></Card>
            )}
          </div>
        )}

        <section aria-labelledby="portfolio-title">
          <h2 id="portfolio-title" className="text-[17px] font-semibold leading-[22px]">Prioridades da carteira</h2>
          <p className="mb-2.5 mt-0.5 text-[13px] text-muted-foreground">{billingActive ? 'Vínculos, renovações e SLAs que pedem decisão.' : 'Vínculos e SLAs que pedem decisão.'}</p>
          {linksFailed && <p className="mb-2.5 text-[13px] text-muted-foreground" role="status">As contas sem organização não carregaram; a lista pode estar incompleta.</p>}
          <Card>
            {portfolio.length ? (
              <ul className="divide-y divide-hairline">
                {portfolio.map((row) => (
                  <li key={row.key} className="flex items-center gap-3 px-4 py-3">
                    <Tile icon={row.icon} tone={row.tone} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{row.title}</p>
                      {row.detail && <p className="truncate text-[13px] text-muted-foreground">{row.detail}</p>}
                    </div>
                    {row.count !== null && <span className="w-12 shrink-0 text-right font-rounded text-xl font-bold tabular-nums">{row.count.toLocaleString('pt-BR')}</span>}
                    {row.to && <Link to={row.to} className="flex min-h-11 w-32 shrink-0 items-center justify-end text-right text-sm font-medium text-accent-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring max-sm:w-auto">{row.action}</Link>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">{linksFailed || linksLoading ? 'A lista ainda não está completa.' : 'Nenhuma prioridade na carteira agora.'}</p>
            )}
          </Card>
        </section>
      </AsyncBoundary>
    </div>
  );
}

type PortfolioRow = { key: string; icon: IconComponent; tone: KpiTone; title: string; detail: string | null; count: number | null; to: string | null; action: string };

const TILE_BG: Record<KpiTone, string> = {
  blue: 'bg-tile-blue', indigo: 'bg-tile-indigo', purple: 'bg-tile-purple', teal: 'bg-tile-teal', green: 'bg-tile-green',
  orange: 'bg-tile-orange', red: 'bg-tile-red', pink: 'bg-tile-pink', gray: 'bg-tile-gray',
};

function Tile({ icon: Icon, tone }: { icon: IconComponent; tone: KpiTone }) {
  return (
    <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-[8px] text-white dark:text-black ${TILE_BG[tone]}`} aria-hidden="true">
      <Icon className="!size-[18px]" strokeWidth={2} />
    </span>
  );
}

function formatUpdated(value: number) {
  return new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(value)).replace(' às ', ', ');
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





function labelFor(key: string) {
  return ({ customers: 'Clientes', subscriptions: 'Assinaturas vigentes', renewals: 'Renovações em 30 dias', past_due: 'Assinaturas em risco' } as Record<string, string>)[key] ?? 'Indicador';
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'não informado' : new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}
