import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { MonthlyInspectionsChart, monthLabel, parseInspectionSeries } from '@/components/domain/MonthlyInspectionsChart';
import { BlockError, BlockLoading } from '@/components/domain/QueryBlock';
import { Card, CardContent } from '@/components/ui/Card';
import { KpiCard, KpiGrid, type KpiTone } from '@/components/ui/KpiCard';
import { Sym, type IconComponent } from '@/components/icons/TcsSymbols';
import { useAccountLinksOverview, COUNTED_SITUATIONS } from '@/hooks/useAccountLinks';
import { cn } from '@/lib/utils';
import { supabase } from '@/lib/supabase';
import type { InternalPermission } from '@/types/internal';

type Metric = { key: string; label: string; value: number };
const plural = (n: number, one: string, many: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? one : many}`;
const isCurrentMonth = (value: string) => value === new Date().toISOString().slice(0, 7);
const find = (metrics: Metric[], key: string) => metrics.find((metric) => metric.key === key)?.value;

/**
 * Visão geral do owner (prancha Web-Console-Inicio). Nada é estimado e o que a tela não tem
 * fica de fora. Falha de consulta nunca some em silêncio: o bloco vira aviso com nova tentativa.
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
  const linksFailed = canLinks && !hasLinks && (links.isError || links.data !== undefined);
  const linksLoading = canLinks && !hasLinks && !linksFailed;

  const hasSeries = Array.isArray((analytics.data as { series_6m?: unknown } | null | undefined)?.series_6m);
  const analyticsFailed = canAnalytics && !hasSeries && (analytics.isError || analytics.data !== undefined);
  const analyticsLoading = canAnalytics && !hasSeries && !analyticsFailed;

  const series = parseInspectionSeries(analytics.data);
  const current = series[series.length - 1];
  const previous = series[series.length - 2];

  const customers = find(metrics, 'customers');
  const support = find(metrics, 'support');
  const sla = find(metrics, 'sla') ?? 0;
  const onboarding = find(metrics, 'onboarding');
  const pastDue = find(metrics, 'past_due') ?? 0;
  const renewals = find(metrics, 'renewals') ?? 0;

  const steps: Array<{ key: string; title: string; detail: string; to: string; allowed: boolean; icon: IconComponent; tone: KpiTone }> = [
    { key: 'sla', icon: Sym.warn, tone: 'red' as const, title: 'Tratar SLAs violados', detail: `${plural(sla, 'chamado passou', 'chamados passaram')} do prazo`, to: '/app/suporte', allowed: can('support.read') && sla > 0 },
    { key: 'orphans', icon: Sym.person_badge, tone: 'orange' as const, title: 'Distribuir contas sem organização', detail: `${plural(toDistribute.length, 'conta', 'contas')} e ${plural(orphanInspections, 'vistoria', 'vistorias')} fora de organização`, to: '/app/vinculos', allowed: canLinks && toDistribute.length > 0 },
    { key: 'duplicates', icon: Sym.person2, tone: 'indigo' as const, title: 'Conferir nomes repetidos', detail: `${duplicated.slice(0, 2).join(', ')} ${duplicated.length === 1 ? 'aparece' : 'aparecem'} em mais de uma conta`, to: '/app/vinculos', allowed: canLinks && duplicated.length > 0 },
    { key: 'past_due', icon: Sym.building, tone: 'blue' as const, title: 'Abrir contas em risco', detail: plural(pastDue, 'assinatura em risco', 'assinaturas em risco'), to: '/app/assinaturas', allowed: billingActive && can('commercial.read') && pastDue > 0 },
    { key: 'renewals', icon: Sym.calendar, tone: 'teal' as const, title: 'Planejar renovações', detail: `${plural(renewals, 'renovação', 'renovações')} nos próximos 30 dias`, to: '/app/assinaturas', allowed: billingActive && can('commercial.read') && renewals > 0 },
  ].filter((step) => step.allowed);

  const monthDelta = current && previous && previous.vistorias > 0
    ? Math.round(((current.vistorias - previous.vistorias) / previous.vistorias) * 100)
    : null;

  const retryAnalytics = () => void analytics.refetch();
  const retryLinks = () => void links.refetch();
  const hasChartBlock = series.length > 0 || analyticsFailed || analyticsLoading;
  const cardCount = [
    canLinks,
    customers !== undefined,
    Boolean(current) || analyticsFailed || analyticsLoading,
    support !== undefined,
  ].filter(Boolean).length;
  const twoColumns = 'xl:grid-cols-[minmax(0,1.48fr)_minmax(320px,1fr)]';

  return (
    <div className="space-y-4">
      <KpiGrid label="Indicadores principais" className={cn(KPI_COLUMNS[cardCount], 'max-lg:[&>*:last-child:nth-child(odd)]:col-span-2')}>
        {linksLoading && <BlockLoading label="Carregando vistorias fora de organização" className="min-h-[124px]" />}
        {linksFailed && <BlockError message="Não foi possível carregar as vistorias fora de organização." onRetry={retryLinks} busy={links.isFetching} className="min-h-[124px]" />}
        {hasLinks && canLinks && (
          <KpiCard to="/app/vinculos" icon={Sym.person_badge} tone="orange" label="Fora de organização" value={orphanInspections.toLocaleString('pt-BR')} unit={orphanInspections === 1 ? 'vistoria' : 'vistorias'} foot={`${plural(toDistribute.length, 'conta', 'contas')} para distribuir em Vínculos`} />
        )}
        {customers !== undefined && (
          <KpiCard to="/app/clientes" icon={Sym.building} tone="blue" label="Clientes cadastrados" value={customers.toLocaleString('pt-BR')} foot="Base cadastrada no painel" />
        )}
        {analyticsLoading && <BlockLoading label="Carregando vistorias no mês" className="min-h-[124px]" />}
        {analyticsFailed && <BlockError message="Não foi possível carregar as vistorias no mês." onRetry={retryAnalytics} busy={analytics.isFetching} className="min-h-[124px]" />}
        {current && (
          <KpiCard
            to="/app/negocio/indicadores"
            icon={Sym.doc_check}
            tone="green"
            label={isCurrentMonth(current.mes) ? 'Vistorias no mês' : `Vistorias em ${monthLabel(current.mes)}/${current.mes.slice(0, 4)}`}
            value={current.vistorias.toLocaleString('pt-BR')}
            delta={monthDelta !== null && monthDelta !== 0 ? `${monthDelta > 0 ? '+' : '−'}${Math.abs(monthDelta)}%` : undefined}
            deltaTone={monthDelta !== null && monthDelta < 0 ? 'red' : 'green'}
            foot={previous ? `${monthLabel(previous.mes)} fechou com ${previous.vistorias.toLocaleString('pt-BR')}` : 'Último mês com dados'}
          />
        )}
        {support !== undefined && (
          <KpiCard
            to="/app/suporte"
            icon={Sym.help}
            tone="red"
            label="Chamados abertos"
            value={support.toLocaleString('pt-BR')}
            delta={sla > 0 ? plural(sla, 'violado', 'violados') : undefined}
            deltaTone="red"
            foot={sla > 0 ? `${sla} com SLA violado` : 'Nenhum SLA violado retornado'}
          />
        )}
      </KpiGrid>

      <div className={cn('grid gap-4', hasChartBlock && twoColumns)}>
        {analyticsLoading && <BlockLoading label="Carregando o gráfico de vistorias por mês" className="min-h-[330px]" />}
        {analyticsFailed && <BlockError message="Não foi possível carregar o gráfico de vistorias por mês." onRetry={retryAnalytics} busy={analytics.isFetching} className="min-h-[330px]" />}
        {series.length > 0 && (
          <Card>
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-[17px] font-semibold leading-[22px]">Vistorias por mês</h2>
                  <p className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground">Todas as organizações · últimos {series.length} meses</p>
                </div>
                {canAnalytics && <Link to="/app/negocio/indicadores" className="rounded text-sm font-semibold text-accent-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">Indicadores</Link>}
              </div>
              <div className="mt-4"><MonthlyInspectionsChart series={series} /></div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardContent className="p-5 pb-2">
            <h2 className="text-[17px] font-semibold leading-[22px]">Resumo para decisão</h2>
            <p className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground">Próximos passos ordenados por impacto</p>
            {(linksFailed || linksLoading) && (
              <p className="mt-3 text-sm text-muted-foreground">{linksFailed ? 'Os vínculos não carregaram' : 'Os vínculos ainda estão carregando'}; a lista pode estar incompleta.</p>
            )}
            {steps.length === 0 ? (
              linksFailed || linksLoading ? null : (
                <p className="my-4 rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">Nenhuma decisão pendente retornada pelos serviços. Isso não confirma ausência de risco fora deste painel.</p>
              )
            ) : (
              <ol className="mt-3 border-t border-hairline">
                {steps.map((step) => (
                  <li key={step.key} className="border-b border-hairline last:border-b-0">
                    <Link to={step.to} className="group -mx-2 flex min-h-[72px] items-center gap-3 rounded-[8px] px-2 py-3 outline-none transition-colors hover:bg-fill/[0.07] focus-visible:ring-2 focus-visible:ring-ring">
                      <StepTile icon={step.icon} tone={step.tone} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-semibold leading-5">{step.title}</span>
                        <span className="block text-[13px] leading-[18px] text-muted-foreground">{step.detail}</span>
                      </span>
                      <Sym.chev_r className="!size-[14px] shrink-0 text-muted-foreground/70" strokeWidth={2} aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      {(!billingActive || onboarding !== undefined) && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.48fr)_minmax(320px,1fr)]">
          {!billingActive && (
            <Card role="note" aria-label="Cobrança desativada" className={onboarding === undefined ? 'xl:col-span-2' : undefined}>
              <CardContent className="flex items-start gap-3.5 p-5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-tile-gray text-white dark:text-black" aria-hidden="true">
                  <Sym.card className="!size-5" strokeWidth={2} />
                </span>
                <div className="max-w-[460px]">
                  <h2 className="text-[17px] font-semibold leading-[22px]">Cobrança desativada</h2>
                  <p className="mt-1 text-sm leading-5 text-muted-foreground">Faturas, comprovantes e checkout estão desligados. Nenhuma fatura é gerada e nenhum acesso é bloqueado por assinatura. Os dados já registrados foram preservados.</p>
                </div>
              </CardContent>
            </Card>
          )}
          {onboarding !== undefined && (
            <Card className={billingActive ? 'xl:col-span-2' : undefined}>
              <CardContent className="p-5">
                <h2 className="text-[17px] font-semibold leading-[22px]">Implantação</h2>
                <p className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground">{plural(onboarding, 'cliente em jornada de ativação', 'clientes em jornada de ativação')}</p>
                <Link to="/app/clientes" className="mt-3 flex min-h-11 items-center justify-between gap-3 border-t border-hairline pt-3 text-sm font-semibold text-accent-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                  Acompanhar em Clientes
                  <Sym.chev_r className="!size-[14px] shrink-0" strokeWidth={2} aria-hidden="true" />
                </Link>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

const KPI_COLUMNS: Record<number, string> = { 1: 'lg:grid-cols-1', 2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4' };

const TILE_BG: Record<KpiTone, string> = {
  blue: 'bg-tile-blue',
  indigo: 'bg-tile-indigo',
  purple: 'bg-tile-purple',
  teal: 'bg-tile-teal',
  green: 'bg-tile-green',
  orange: 'bg-tile-orange',
  red: 'bg-tile-red',
  pink: 'bg-tile-pink',
  gray: 'bg-tile-gray',
};

/** Quadrado colorido da prancha (28 px, raio 7, ícone branco). */
function StepTile({ icon: Icon, tone }: { icon: IconComponent; tone: KpiTone }) {
  return (
    <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-[7px] text-white dark:text-black ${TILE_BG[tone]}`} aria-hidden="true">
      <Icon className="!size-4" strokeWidth={2} />
    </span>
  );
}
