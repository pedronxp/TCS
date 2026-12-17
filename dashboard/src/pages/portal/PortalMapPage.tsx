import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarPlus, List, MapPin, Search, SlidersHorizontal, X } from 'lucide-react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { FilterSelect as SharedFilterSelect } from '@/components/ui/FilterSelect';
import { Skeleton } from '@/components/ui/Skeleton';
import { ToolbarActions } from '@/components/layout/Toolbar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/Popover';
import { PortalMap, type PortalMapPoint } from '@/components/portal/PortalMap';
import { TypeFilter } from '@/components/maps/TypeFilter';
import { TypeSymbol } from '@/components/maps/TypeSymbol';
import { fetchFormCodes } from '@/lib/formCodes';
import { countTypes, INSPECTION_TYPES, inspectionType, type InspectionTypeKey } from '@/lib/inspectionTypes';
import { usePortalAuth } from '@/contexts/PortalAuthContext';
import { fetchPortalWorkspace, portalHome } from '@/lib/portal';
import { cn } from '@/lib/utils';
import { useAsyncTimeout } from '@/pages/portal/useAsyncTimeout';
import { fetchInspectionFacts, isUuid } from '@/pages/portal/portalInspectionReads';
import { PortalState, RetryButton, RiskTag, StatusPill } from '@/pages/portal/PortalParts';
import { RISK_CODES, RISK_LABELS, normalizeRisk, officialProtocol, shortDate, shortTime, statusLabel, type RiskCode } from '@/pages/portal/portalPresentation';

function coordinateOrNull(value: unknown, minimum: number, maximum: number) {
  return typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum ? value : null;
}

type FilterableMapPoint = PortalMapPoint & { type: InspectionTypeKey; risk: RiskCode | null; agentUserId: string | null; agentName: string | null; occurredAt: string | null; municipality: string };

export function PortalMapPage() {
  const { access } = usePortalAuth();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ['portal', 'workspace', 'mapa', access?.userId, access?.accountKind, access?.organizationId, access?.role],
    queryFn: () => fetchPortalWorkspace('mapa'),
    enabled: Boolean(access),
  });
  const root = portalHome(access?.accountKind);
  const search = searchParams.get('busca') ?? '';
  const status = searchParams.get('status') ?? 'all';
  const typeParam = searchParams.get('tipo') ?? '';
  const types = useMemo(() => new Set(typeParam.split(',').filter(Boolean) as InspectionTypeKey[]), [typeParam]);
  const risk = searchParams.get('risco') ?? 'all';
  const agent = searchParams.get('usuario') ?? 'all';
  const from = searchParams.get('de') ?? '';
  const to = searchParams.get('ate') ?? '';
  const formIds = useMemo(() => (query.data?.items ?? []).map((item) => (typeof item.formulario_id === 'string' ? item.formulario_id : null)), [query.data?.items]);
  const formCodes = useQuery({
    queryKey: ['portal', 'form-codes', access?.userId, formIds],
    queryFn: () => fetchFormCodes(formIds),
    enabled: Boolean(access && formIds.length),
  });
  const codes = formCodes.data instanceof Map ? formCodes.data : undefined;
  const points: FilterableMapPoint[] = useMemo(() => (query.data?.items ?? []).map((item) => ({
    id: String(item.id),
    protocol: officialProtocol(item.protocol ?? item.title),
    status: String(item.status ?? ''),
    address: String(item.address ?? item.subtitle ?? 'Endereço não informado'),
    formularioId: typeof item.formulario_id === 'string' ? item.formulario_id : null,
    type: inspectionType(typeof item.formulario_id === 'string' ? item.formulario_id : null, codes),
    date: typeof item.occurred_at === 'string' ? item.occurred_at : null,
    risk: normalizeRisk(item.risk_level),
    agentUserId: typeof item.agent_user_id === 'string' ? item.agent_user_id : null,
    agentName: typeof item.agent_name === 'string' && item.agent_name ? item.agent_name : null,
    occurredAt: typeof item.occurred_at === 'string' ? item.occurred_at : null,
    municipality: String(item.municipality ?? ''),
    latitude: coordinateOrNull(item.latitude, -90, 90),
    longitude: coordinateOrNull(item.longitude, -180, 180),
  })), [codes, query.data?.items]);
  const statusOptions = useMemo(() => Array.from(new Set(points.map((point) => point.status))).filter(Boolean), [points]);
  const agentOptions = useMemo(() => Array.from(new Map(points.filter((point) => point.agentUserId).map((point) => [point.agentUserId as string, point.agentName ?? 'Usuário não identificado'])).entries()), [points]);
  const term = search.trim().toLocaleLowerCase('pt-BR');
  const matchesOtherFilters = (point: FilterableMapPoint) => {
    const date = point.occurredAt?.slice(0, 10) ?? '';
    return `${point.protocol} ${point.address} ${point.municipality} ${point.agentName ?? ''}`.toLocaleLowerCase('pt-BR').includes(term)
      && (status === 'all' || point.status === status)
      && (agent === 'all' || point.agentUserId === agent)
      && (!from || Boolean(date && date >= from))
      && (!to || Boolean(date && date <= to));
  };
  const matchesType = (point: FilterableMapPoint) => !types.size || types.has(point.type);
  const riskCounts = RISK_CODES.map((code) => [code, points.filter((point) => point.risk === code && matchesType(point) && matchesOtherFilters(point)).length] as const);
  const typeCounts = countTypes(points.filter((point) => matchesOtherFilters(point) && (risk === 'all' || point.risk === risk)).map((point) => point.type));
  const visiblePoints = points.filter((point) => matchesType(point) && matchesOtherFilters(point) && (risk === 'all' || point.risk === risk));
  const locatedCount = visiblePoints.filter((point) => point.latitude !== null && point.longitude !== null).length;
  const selected = visiblePoints.find((point) => point.id === selectedId) ?? null;
  // Bairro do ponto selecionado: leitura direta de `vistorias` pela RLS do portal (sem ela, fica fora).
  const selectedFactsQuery = useQuery({
    queryKey: ['portal', 'inspection-facts', access?.userId, access?.organizationId ?? null, selected?.id ?? ''],
    queryFn: () => fetchInspectionFacts(selected ? [selected.id] : []),
    enabled: Boolean(access && selected && isUuid(selected.id)),
  });
  const selectedNeighborhood = selected && selectedFactsQuery.data instanceof Map ? selectedFactsQuery.data.get(selected.id)?.neighborhood ?? null : null;
  const timedOut = useAsyncTimeout(query.isLoading);
  const moreFilters = [status !== 'all', Boolean(from), Boolean(to)].filter(Boolean).length || null;
  const hasFilters = Boolean(location.search && Array.from(searchParams.keys()).some((key) => ['busca', 'status', 'tipo', 'risco', 'usuario', 'de', 'ate'].includes(key)));
  const returnTo = `${location.pathname}${location.search}`;
  const canSchedule = access?.creationAllowed === true;

  function updateFilter(key: 'busca' | 'status' | 'tipo' | 'risco' | 'usuario' | 'de' | 'ate', value: string) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (!value || (['status', 'risco', 'usuario'].includes(key) && value === 'all')) next.delete(key);
      else next.set(key, value);
      return next;
    }, { replace: true });
  }

  const description = query.data && points.length > 0
    ? `${locatedCount} de ${visiblePoints.length} ${visiblePoints.length === 1 ? 'vistoria possui' : 'vistorias possuem'} coordenadas disponíveis.`
    : 'Localize os registros autorizados para o seu escopo.';

  const filtersPanel = (
    <div className="space-y-2.5 border-b-[0.5px] border-hairline px-4 pb-3" role="group" aria-label="Filtros do mapa">
      <label className="relative block">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <span className="sr-only">Buscar vistoria ou endereço</span>
        <Input type="search" className="border-0 bg-fill/[0.12] pl-8" placeholder="Buscar vistoria ou endereço" value={search} onChange={(event) => updateFilter('busca', event.target.value)} />
      </label>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar mapa por risco">
        {[...riskCounts].reverse().map(([code, count]) => {
          const active = risk === code;
          return (
            <button
              key={code}
              type="button"
              aria-pressed={active}
              onClick={() => updateFilter('risco', active ? 'all' : code)}
              className={cn(
                'inline-flex min-h-7 items-center gap-1.5 rounded-full px-2.5 text-[13px] tabular-nums transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-lg:min-h-11',
                RISK_COUNT_CHIP[code],
                active ? 'ring-2 ring-foreground ring-offset-1 ring-offset-card' : risk !== 'all' && 'opacity-60',
              )}
            >
              <span className={cn('h-2 w-2 rounded-full', RISK_DOT[code])} aria-hidden="true" />
              <span className="font-bold">{code}</span>
              <span className="sr-only">{RISK_LABELS[code]}</span>
              <span>{count}</span>
            </button>
          );
        })}
      </div>
      <TypeFilter counts={typeCounts} value={types} onChange={(value) => updateFilter('tipo', value.join(','))} className="h-[30px] w-full text-[13px] max-lg:h-11" />
      <div className="flex items-center gap-1.5">
        <MapSelect label="Filtrar mapa por agente" value={agent} onChange={(value) => updateFilter('usuario', value)}>
          <option value="all">Agente</option>
          {agentOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </MapSelect>
        <Popover>
          <PopoverTrigger asChild>
            <Button type="button" variant="ghost" size="icon" className="relative h-[30px] w-[30px] max-lg:h-11 max-lg:w-11" aria-label={moreFilters ? `Mais filtros, ${moreFilters} ativos` : 'Mais filtros'} title="Mais filtros">
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              {moreFilters && <span className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-primary" aria-hidden="true" />}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" collisionPadding={8} className="w-[280px] space-y-3">
            <MapSelect label="Filtrar mapa por status" value={status} onChange={(value) => updateFilter('status', value)} className="w-full">
              <option value="all">Todas as situações</option>
              {statusOptions.map((option) => <option key={option} value={option}>{statusLabel(option)}</option>)}
            </MapSelect>
            <label className="block text-xs text-muted-foreground">De<Input type="date" className="mt-1" value={from} onChange={(event) => updateFilter('de', event.target.value)} /></label>
            <label className="block text-xs text-muted-foreground">Até<Input type="date" className="mt-1" value={to} onChange={(event) => updateFilter('ate', event.target.value)} /></label>
          </PopoverContent>
        </Popover>
        {hasFilters && <Button type="button" variant="ghost" size="sm" className="h-[30px] px-2 text-[13px] max-lg:h-11" onClick={() => setSearchParams({}, { replace: true })}><X aria-hidden="true" />Limpar</Button>}
      </div>
    </div>
  );

  const selectedCard = selected ? (
    <section className="absolute inset-x-3 bottom-3 z-10 rounded-lg bg-card p-3.5 shadow-card sm:left-auto sm:w-[340px]" aria-label={`Detalhe: ${selected.address}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <RiskTag risk={selected.risk} />
            {selected.status && <StatusPill value={selected.status} />}
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-[13px] font-medium"><TypeSymbol type={selected.type} />{INSPECTION_TYPES[selected.type]}</p>
          <p className="mt-1 text-xs text-muted-foreground">{selected.protocol}</p>
          <h3 className="text-[17px] font-semibold leading-[22px]">{selected.address}</h3>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {selectedNeighborhood}
          </p>
          <p className="text-[13px] text-muted-foreground">
            {[selected.agentName, selected.occurredAt ? `${shortDate(selected.occurredAt)} às ${shortTime(selected.occurredAt)}` : null].filter(Boolean).join(' · ')}
          </p>
        </div>
        <Button type="button" variant="ghost" size="icon" className="-mr-1.5 h-8 w-8 shrink-0" onClick={() => setSelectedId(null)} aria-label="Fechar detalhe"><X className="h-4 w-4" aria-hidden="true" /></Button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button asChild size="sm"><Link to={`${root}/vistorias/${encodeURIComponent(selected.id)}?returnTo=${encodeURIComponent(returnTo)}`}>Abrir vistoria</Link></Button>
        {canSchedule && <Button asChild size="sm" variant="secondary"><Link to={`${root}/agenda?novo=1`}><CalendarPlus aria-hidden="true" />Agendar retorno</Link></Button>}
      </div>
    </section>
  ) : null;

  return (
    <div className="flex flex-col lg:h-[calc(100dvh-52px)] lg:min-h-[520px] lg:flex-row">
      <ToolbarActions>
        <Button asChild variant="secondary"><Link to={`${root}/vistorias`}><List aria-hidden="true" />Ver em lista</Link></Button>
      </ToolbarActions>
      <aside className="flex min-h-0 flex-col border-b-[0.5px] border-hairline bg-card lg:w-[340px] lg:shrink-0 lg:border-b-0 lg:border-r-[0.5px]">
        <header className="px-4 pb-2 pt-5">
          <h1 className="text-[28px] font-bold leading-[34px] tracking-[-0.01em]">Mapa</h1>
          <p className="text-[13px] text-muted-foreground">{description}</p>
        </header>
        {filtersPanel}
        {query.isLoading && !timedOut ? (
          <div role="status" aria-label="Carregando mapa" className="space-y-2 p-3"><span className="sr-only">Carregando mapa…</span><Skeleton className="h-12 rounded-md motion-reduce:animate-none" /><Skeleton className="h-12 rounded-md motion-reduce:animate-none" /></div>
        ) : query.isError || (query.isLoading && timedOut) ? (
          <PortalState kind="error" title="Não foi possível carregar as vistorias do mapa" description="Nenhum ponto foi estimado ou exibido fora do seu escopo." action={<RetryButton onRetry={() => void query.refetch()} />} />
        ) : visiblePoints.length === 0 ? (
          <PortalState
            icon={MapPin}
            title={points.length === 0 ? 'Nenhuma vistoria no mapa' : 'Nenhum ponto corresponde aos filtros'}
            description={points.length === 0 ? 'Quando houver registros no seu escopo, eles aparecerão aqui.' : 'Ative outros níveis de risco ou limpe a busca.'}
            action={points.length > 0 ? <Button variant="secondary" onClick={() => setSearchParams({}, { replace: true })}>Limpar filtros</Button> : undefined}
          />
        ) : (
          <section className="flex min-h-0 flex-1 flex-col" aria-labelledby="map-list-title">
            <h2 id="map-list-title" className="sr-only">Lista das vistorias exibidas</h2>
            <ul className="relative max-h-[420px] min-h-0 flex-1 divide-y divide-hairline overflow-y-auto lg:max-h-none">
              {visiblePoints.map((point) => {
                const located = point.latitude !== null && point.longitude !== null;
                const active = point.id === selected?.id;
                return (
                  <li key={point.id}>
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedId(active ? null : point.id)}
                      className={cn('flex min-h-[60px] w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-fill/[0.07] focus-visible:bg-fill/[0.12] focus-visible:outline-none', active && 'bg-fill/[0.12] hover:bg-fill/[0.12]')}
                    >
                      <RiskTag risk={point.risk} showLabel={false} tile />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{point.address}</span>
                        <span className="flex items-center gap-1 text-xs text-muted-foreground"><TypeSymbol type={point.type} className="h-3.5 w-3.5" /><span className="truncate">{INSPECTION_TYPES[point.type]}</span></span>
                        <span className="block truncate text-xs text-muted-foreground">{[point.protocol, point.agentName].filter(Boolean).join(' · ')}</span>
                        {!located && <span className="block text-xs text-warning-foreground">Sem coordenadas · aparece só na lista</span>}
                      </span>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{shortDate(point.occurredAt) ?? ''}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </aside>
      <div className="relative h-[420px] min-w-0 lg:h-auto lg:flex-1">
        {query.isLoading && !timedOut
          ? <Skeleton className="h-full rounded-none motion-reduce:animate-none" />
          : <PortalMap points={visiblePoints} selectedId={selected?.id ?? null} onSelect={(id) => setSelectedId(id)} fill />}
        {selectedCard}
      </div>
    </div>
  );
}

// Contagem por faixa: fundo claro e bolinha na cor oficial, mesmas cores AA do selo de risco.
const RISK_COUNT_CHIP: Record<RiskCode, string> = {
  R1: 'bg-risk-r1/[0.12] text-tile-green',
  R2: 'bg-risk-r2/20 text-warning',
  R3: 'bg-risk-r3/[0.10] text-[color:color-mix(in_srgb,var(--tile-orange)_75%,hsl(var(--foreground)))]',
  R4: 'bg-risk-r4/[0.12] text-destructive-ink',
};
const RISK_DOT: Record<RiskCode, string> = { R1: 'bg-risk-r1', R2: 'bg-risk-r2', R3: 'bg-risk-r3', R4: 'bg-risk-r4' };

function MapSelect({ label, value, onChange, children, className }: { label: string; value: string; onChange: (value: string) => void; children: ReactNode; className?: string }) {
  return <SharedFilterSelect label={label} value={value} onChange={onChange} className={className}>{children}</SharedFilterSelect>;
}
