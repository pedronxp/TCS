import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarPlus, List, MapPin, Search, X } from 'lucide-react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';
import { PageHeader } from '@/components/domain/PageHeader';
import { PortalMap, type PortalMapPoint } from '@/components/portal/PortalMap';
import { usePortalAuth } from '@/contexts/PortalAuthContext';
import { fetchPortalWorkspace, portalHome } from '@/lib/portal';
import { cn } from '@/lib/utils';
import { useAsyncTimeout } from '@/pages/portal/useAsyncTimeout';
import { fetchInspectionFacts, isUuid } from '@/pages/portal/portalInspectionReads';
import { PortalState, RetryButton, RiskTag, StatusPill } from '@/pages/portal/PortalParts';
import { RISK_CODES, formularioLabel, normalizeRisk, officialProtocol, shortDate, shortTime, statusLabel, type RiskCode } from '@/pages/portal/portalPresentation';

function coordinateOrNull(value: unknown, minimum: number, maximum: number) {
  return typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum ? value : null;
}

type FilterableMapPoint = PortalMapPoint & { risk: RiskCode | null; agentUserId: string | null; agentName: string | null; occurredAt: string | null; municipality: string };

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
  const formulario = searchParams.get('formulario') ?? 'all';
  const risk = searchParams.get('risco') ?? 'all';
  const agent = searchParams.get('usuario') ?? 'all';
  const from = searchParams.get('de') ?? '';
  const to = searchParams.get('ate') ?? '';
  const points: FilterableMapPoint[] = useMemo(() => (query.data?.items ?? []).map((item) => ({
    id: String(item.id),
    protocol: officialProtocol(item.protocol ?? item.title),
    status: String(item.status ?? ''),
    address: String(item.address ?? item.subtitle ?? 'Endereço não informado'),
    formularioId: typeof item.formulario_id === 'string' ? item.formulario_id : null,
    risk: normalizeRisk(item.risk_level),
    agentUserId: typeof item.agent_user_id === 'string' ? item.agent_user_id : null,
    agentName: typeof item.agent_name === 'string' && item.agent_name ? item.agent_name : null,
    occurredAt: typeof item.occurred_at === 'string' ? item.occurred_at : null,
    municipality: String(item.municipality ?? ''),
    latitude: coordinateOrNull(item.latitude, -90, 90),
    longitude: coordinateOrNull(item.longitude, -180, 180),
  })), [query.data?.items]);
  const statusOptions = useMemo(() => Array.from(new Set(points.map((point) => point.status))).filter(Boolean), [points]);
  const formularioOptions = useMemo(() => Array.from(new Set(points.map((point) => point.formularioId).filter((value): value is string => Boolean(value)))), [points]);
  const agentOptions = useMemo(() => Array.from(new Map(points.filter((point) => point.agentUserId).map((point) => [point.agentUserId as string, point.agentName ?? 'Usuário não identificado'])).entries()), [points]);
  const term = search.trim().toLocaleLowerCase('pt-BR');
  const matchesOtherFilters = (point: FilterableMapPoint) => {
    const date = point.occurredAt?.slice(0, 10) ?? '';
    return `${point.protocol} ${point.address} ${point.municipality} ${point.agentName ?? ''}`.toLocaleLowerCase('pt-BR').includes(term)
      && (status === 'all' || point.status === status)
      && (formulario === 'all' || point.formularioId === formulario)
      && (agent === 'all' || point.agentUserId === agent)
      && (!from || Boolean(date && date >= from))
      && (!to || Boolean(date && date <= to));
  };
  const riskCounts = RISK_CODES.map((code) => [code, points.filter((point) => point.risk === code && matchesOtherFilters(point)).length] as const);
  const visiblePoints = points.filter((point) => matchesOtherFilters(point) && (risk === 'all' || point.risk === risk));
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
  const hasFilters = Boolean(location.search && Array.from(searchParams.keys()).some((key) => ['busca', 'status', 'formulario', 'risco', 'usuario', 'de', 'ate'].includes(key)));
  const returnTo = `${location.pathname}${location.search}`;
  const canSchedule = access?.creationAllowed === true;

  function updateFilter(key: 'busca' | 'status' | 'formulario' | 'risco' | 'usuario' | 'de' | 'ate', value: string) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (!value || (['status', 'formulario', 'risco', 'usuario'].includes(key) && value === 'all')) next.delete(key);
      else next.set(key, value);
      return next;
    }, { replace: true });
  }

  const description = query.data && points.length > 0
    ? `${locatedCount} de ${visiblePoints.length} ${visiblePoints.length === 1 ? 'vistoria possui' : 'vistorias possuem'} coordenadas disponíveis.`
    : 'Localize os registros autorizados para o seu escopo.';

  return (
    <div className="page-stack">
      <PageHeader
        title="Mapa"
        description={description}
        actions={<Button asChild variant="outline"><Link to={`${root}/vistorias`}><List aria-hidden="true" />Ver em lista</Link></Button>}
      />

      <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3" aria-label="Filtros do mapa" role="group">
        <div className="flex flex-col gap-2 2xl:flex-row 2xl:items-center">
          <label className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <span className="sr-only">Buscar vistoria ou endereço</span>
            <Input className="h-10 pl-9" placeholder="Buscar vistoria ou endereço" value={search} onChange={(event) => updateFilter('busca', event.target.value)} />
          </label>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar mapa por risco">
            {riskCounts.map(([code, count]) => {
              const active = risk === code;
              return (
                <button
                  key={code}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateFilter('risco', active ? 'all' : code)}
                  className={cn(
                    'inline-flex min-h-10 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    active ? 'border-foreground bg-muted' : 'border-border bg-card hover:bg-muted/60',
                  )}
                >
                  <RiskTag risk={code} />
                  <span className="tabular-nums text-muted-foreground">{count}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 xl:grid-cols-3 2xl:grid-cols-[repeat(3,minmax(0,1fr))_repeat(2,minmax(0,0.8fr))_auto]">
          <MapSelect className="col-span-2 sm:col-span-1" label="Filtrar mapa por formulário" value={formulario} onChange={(value) => updateFilter('formulario', value)}>
            <option value="all">Todos os formulários</option>
            {formularioOptions.map((option) => <option key={option} value={option}>{formularioLabel(option)}</option>)}
          </MapSelect>
          <MapSelect label="Filtrar mapa por status" value={status} onChange={(value) => updateFilter('status', value)}>
            <option value="all">Todas as situações</option>
            {statusOptions.map((option) => <option key={option} value={option}>{statusLabel(option)}</option>)}
          </MapSelect>
          <MapSelect label="Filtrar mapa por agente" value={agent} onChange={(value) => updateFilter('usuario', value)}>
            <option value="all">Todos os agentes</option>
            {agentOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </MapSelect>
          <label><span className="sr-only">Data inicial</span><Input type="date" className="h-10 px-2" value={from} onChange={(event) => updateFilter('de', event.target.value)} /></label>
          <label><span className="sr-only">Data final</span><Input type="date" className="h-10 px-2" value={to} onChange={(event) => updateFilter('ate', event.target.value)} /></label>
          <Button type="button" variant="ghost" className="col-span-2 h-10 sm:col-span-1" disabled={!hasFilters} onClick={() => setSearchParams({}, { replace: true })}><X aria-hidden="true" />Limpar</Button>
        </div>
      </div>

      {query.isLoading && !timedOut ? (
        <div role="status" aria-label="Carregando mapa" className="grid gap-4 xl:grid-cols-[320px_minmax(0,1fr)]"><span className="sr-only">Carregando mapa…</span><Skeleton className="h-[520px] rounded-xl motion-reduce:animate-none" /><Skeleton className="h-[520px] rounded-xl motion-reduce:animate-none" /></div>
      ) : query.isError || (query.isLoading && timedOut) ? (
        <div className="rounded-xl border border-border bg-card">
          <PortalState kind="error" title="Não foi possível carregar as vistorias do mapa" description="Nenhum ponto foi estimado ou exibido fora do seu escopo." action={<RetryButton onRetry={() => void query.refetch()} />} />
        </div>
      ) : visiblePoints.length === 0 ? (
        <div className="rounded-xl border border-border bg-card">
          <PortalState
            icon={MapPin}
            title={points.length === 0 ? 'Nenhuma vistoria no mapa' : 'Nenhum ponto corresponde aos filtros'}
            description={points.length === 0 ? 'Quando houver registros no seu escopo, eles aparecerão aqui.' : 'Ative outros níveis de risco ou limpe a busca.'}
            action={points.length > 0 ? <Button variant="outline" onClick={() => setSearchParams({}, { replace: true })}>Limpar filtros</Button> : undefined}
          />
        </div>
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
          <section className="order-2 overflow-hidden rounded-xl border border-border bg-card xl:order-1" aria-labelledby="map-list-title">
            <h2 id="map-list-title" className="border-b border-border px-4 py-2.5 text-[13px] font-semibold text-muted-foreground">Lista das vistorias exibidas</h2>
            <ul className="max-h-[520px] divide-y divide-border overflow-y-auto">
              {visiblePoints.map((point) => {
                const located = point.latitude !== null && point.longitude !== null;
                const active = point.id === selected?.id;
                return (
                  <li key={point.id}>
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedId(active ? null : point.id)}
                      className={cn('flex w-full items-start gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted focus-visible:outline-none', active && 'bg-primary/10 hover:bg-primary/10')}
                    >
                      <span className="pt-0.5"><RiskTag risk={point.risk} showLabel={false} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{point.address}</span>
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
          <div className="order-1 space-y-3 xl:order-2">
            <PortalMap points={visiblePoints} selectedId={selected?.id ?? null} onSelect={(id) => setSelectedId(id)} />
            {selected ? (
              <section className="rounded-xl border border-border bg-card p-4" aria-label={`Detalhe: ${selected.address}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <RiskTag risk={selected.risk} />
                      {selected.status && <StatusPill value={selected.status} />}
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">{selected.protocol}</p>
                    <h3 className="text-[17px] font-semibold leading-[22px]">{selected.address}</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {[selectedNeighborhood, selected.formularioId ? formularioLabel(selected.formularioId) : null].filter(Boolean).join(' · ') || null}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {[selected.agentName, selected.occurredAt ? `${shortDate(selected.occurredAt)} às ${shortTime(selected.occurredAt)}` : null].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <Button type="button" variant="ghost" size="icon" className="-mr-2 h-8 w-8 shrink-0" onClick={() => setSelectedId(null)} aria-label="Fechar detalhe"><X className="h-4 w-4" aria-hidden="true" /></Button>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button asChild size="sm"><Link to={`${root}/vistorias/${encodeURIComponent(selected.id)}?returnTo=${encodeURIComponent(returnTo)}`}>Abrir vistoria</Link></Button>
                  {canSchedule && <Button asChild size="sm" variant="outline"><Link to={`${root}/agenda?novo=1`}><CalendarPlus aria-hidden="true" />Agendar retorno</Link></Button>}
                </div>
              </section>
            ) : (
              <p className="px-1 text-xs text-muted-foreground">Selecione um marcador ou uma linha da lista para ver os detalhes.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function MapSelect({ label, value, onChange, children, className }: { label: string; value: string; onChange: (value: string) => void; children: ReactNode; className?: string }) {
  return (
    <label className={className}>
      <select aria-label={label} className="h-10 w-full rounded-md border border-border bg-card px-3 pr-8 text-sm" value={value} onChange={(event) => onChange(event.target.value)}>
        {children}
      </select>
    </label>
  );
}
