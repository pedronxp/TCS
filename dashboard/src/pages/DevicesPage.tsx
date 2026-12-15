import { useDeferredValue, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, AlertTriangle, Laptop, Search, Smartphone, Tablet } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { ConsoleKpi, ConsoleKpiGrid, ConsoleSectionHeader, ConsoleStatus } from '@/components/console/ConsoleKpi';
import { SessionsDevicesHeader } from '@/components/console/SessionsDevicesHeader';
import { AsyncBoundary } from '@/components/states/AsyncBoundary';
import { Input } from '@/components/ui/Input';
import { Segmented } from '@/components/ui/Segmented';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/Table';
import { supabase } from '@/lib/supabase';

type DeviceRow = {
  deviceKey: string;
  deviceName: string;
  platform: string;
  active: boolean;
  attention: boolean;
  latestStatus: string;
  lastSeenAt: string;
  firstSeenAt: string;
  sessionCount: number;
  activeSessions: number;
  userCount: number;
  organizationCount: number;
  organizationName: string | null;
};

type DeviceWorkspace = {
  items: DeviceRow[];
  summary: { total: number; active: number; attention: number; platforms: Record<string, number> };
  generatedAt: string | null;
};

const stateFilters = [
  { value: 'all', label: 'Todos' },
  { value: 'active', label: 'Ativos' },
  { value: 'inactive', label: 'Inativos' },
] as const;
type StateFilter = (typeof stateFilters)[number]['value'];

export function DevicesPage() {
  const navigate = useNavigate();
  const [state, setState] = useState<StateFilter>('active');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const query = useQuery({
    queryKey: ['internal-devices', state, 'all', deferredSearch],
    queryFn: () => loadDevices(state, 'all', deferredSearch),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
  const summary = query.data?.summary;
  const mobileDevices = useMemo(() => (summary?.platforms.android ?? 0) + (summary?.platforms.ios ?? 0), [summary]);
  const openSessions = (device: DeviceRow) => navigate(`/app/sessoes?busca=${encodeURIComponent(device.deviceName)}`);

  return (
    <div className="page-stack">
      <SessionsDevicesHeader view="devices" refreshing={query.isFetching} onRefresh={() => void query.refetch()} />

      <AsyncBoundary loading={query.isLoading} error={query.error} onRetry={() => void query.refetch()} loadingLabel="Carregando inventário de dispositivos…">
        {query.data && summary && <>
          <ConsoleKpiGrid label="Resumo de dispositivos">
            <ConsoleKpi label="Registrados" value={summary.total} hint="Aparelhos com acesso registrado" icon={Laptop} tone="info" />
            <ConsoleKpi label="Ativos agora" value={summary.active} hint="Sinal recente" icon={Activity} tone="success" />
            <ConsoleKpi label="Precisam de sinal" value={summary.attention} hint="Sem sinal há 30 min" icon={AlertTriangle} tone={summary.attention > 0 ? 'warning' : 'neutral'} />
            <ConsoleKpi label="Celulares e tablets" value={mobileDevices} hint="Android e iOS" icon={Smartphone} tone="neutral" />
          </ConsoleKpiGrid>

          <div className="space-y-3">
            <ConsoleSectionHeader title="Inventário de dispositivos">
              <label className="relative sm:w-60">
                <span className="sr-only">Pesquisar dispositivos</span>
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input type="search" value={search} onChange={(event) => setSearch(event.target.value)} className="h-[30px] border-0 bg-fill/[0.12] pl-8" placeholder="Nome ou organização" />
              </label>
              <Segmented label="Filtrar estado" value={state} options={stateFilters} onChange={setState} />
            </ConsoleSectionHeader>

            <div className="overflow-hidden rounded-lg bg-card shadow-card">
              {query.data.items.length ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="h-[34px] pl-4">Dispositivo</TableHead>
                      <TableHead className="hidden h-[34px] md:table-cell">Organização</TableHead>
                      <TableHead className="hidden h-[34px] lg:table-cell">Uso</TableHead>
                      <TableHead className="hidden h-[34px] sm:table-cell">Último sinal</TableHead>
                      <TableHead className="h-[34px] pr-4">Estado</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {query.data.items.map((device) => (
                      <TableRow key={device.deviceKey} className="cursor-pointer" onClick={() => openSessions(device)}>
                        <TableCell className="w-full max-w-0 py-[6.5px] pl-4">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground" aria-hidden="true"><PlatformIcon platform={device.platform} /></span>
                            <div className="min-w-0">
                              <Link
                                to={`/app/sessoes?busca=${encodeURIComponent(device.deviceName)}`}
                                className="block truncate font-medium outline-none hover:underline focus-visible:underline"
                                onClick={(event) => event.stopPropagation()}
                              >
                                {device.deviceName}
                              </Link>
                              <p className="truncate text-[13px] leading-[18px] text-muted-foreground">
                                {platformLabel(device.platform)} · {device.userCount} {device.userCount === 1 ? 'conta' : 'contas'}
                              </p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="hidden max-w-[14rem] truncate py-[6.5px] md:table-cell">{device.organizationName || <span className="text-muted-foreground">Sem organização</span>}</TableCell>
                        <TableCell className="hidden whitespace-nowrap py-[6.5px] lg:table-cell">
                          <p className="tabular-nums">{device.activeSessions} {device.activeSessions === 1 ? 'ativa' : 'ativas'}</p>
                          <p className="text-[13px] text-muted-foreground">{device.sessionCount} {device.sessionCount === 1 ? 'sessão' : 'sessões'}</p>
                        </TableCell>
                        <TableCell className="hidden whitespace-nowrap py-[6.5px] tabular-nums sm:table-cell">{relativeActivity(device.lastSeenAt)}</TableCell>
                        <TableCell className="py-[6.5px] pr-4"><DeviceStatus device={device} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="px-6 py-10 text-center">
                  <p className="font-semibold">Nenhum dispositivo encontrado</p>
                  <p className="mt-1 text-sm text-muted-foreground">Ajuste os filtros ou aguarde um novo acesso registrado.</p>
                </div>
              )}
              <p className="border-t border-hairline px-4 py-2.5 text-[13px] text-muted-foreground">
                Clique em um dispositivo para ver as sessões dele. Atualização automática a cada 30 segundos · consultado em {formatDateTime(query.data.generatedAt)}. IPs, MACs e identificadores brutos não são exibidos.
              </p>
            </div>
          </div>
        </>}
      </AsyncBoundary>
    </div>
  );
}

function DeviceStatus({ device }: { device: DeviceRow }) {
  if (device.attention) return <ConsoleStatus tone="amber">Sem sinal há 30 min</ConsoleStatus>;
  if (device.active) return <ConsoleStatus tone="green">Sinal recente</ConsoleStatus>;
  return <ConsoleStatus tone="gray">Inativo</ConsoleStatus>;
}

function PlatformIcon({ platform }: { platform: string }) {
  if (platform === 'web') return <Laptop className="h-4 w-4" />;
  if (platform === 'ios') return <Tablet className="h-4 w-4" />;
  return <Smartphone className="h-4 w-4" />;
}

function platformLabel(platform: string) {
  if (platform === 'ios') return 'iOS';
  if (platform === 'web') return 'Web';
  if (platform === 'android') return 'Android';
  return 'Não identificada';
}

function relativeActivity(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Sem sinal';
  const minutes = Math.max(0, Math.round((Date.now() - date.getTime()) / 60_000));
  if (minutes < 1) return 'Agora';
  if (minutes < 60) return `há ${minutes} min`;
  if (minutes < 24 * 60) return `há ${Math.floor(minutes / 60)} h`;
  return formatDate(value);
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Não informado' : new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

function formatDateTime(value: string | null) {
  if (!value) return 'agora';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'agora' : date.toLocaleString('pt-BR');
}

async function loadDevices(state: string, platform: string, search: string): Promise<DeviceWorkspace> {
  const { data, error } = await (supabase.rpc as (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: Error | null }>)('get_internal_device_workspace', {
    p_state: state === 'all' ? null : state,
    p_platform: platform === 'all' ? null : platform,
    p_search: search.trim() || null,
    p_limit: 200,
  });
  if (error) throw error;
  if (!data || typeof data !== 'object') throw new Error('device_workspace_invalid');
  const root = data as Record<string, unknown>;
  const summary = (root.summary && typeof root.summary === 'object' ? root.summary : {}) as Record<string, unknown>;
  const platforms = (summary.platforms && typeof summary.platforms === 'object' ? summary.platforms : {}) as Record<string, unknown>;
  const count = (value: unknown) => typeof value === 'number' ? value : 0;
  const items = Array.isArray(root.items) ? root.items.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object').map((item) => ({
    deviceKey: typeof item.device_key === 'string' ? item.device_key : crypto.randomUUID(),
    deviceName: typeof item.device_name === 'string' ? item.device_name : 'Dispositivo não identificado',
    platform: typeof item.platform === 'string' ? item.platform : 'unknown',
    active: item.active === true,
    attention: item.attention === true,
    latestStatus: typeof item.latest_status === 'string' ? item.latest_status : 'unknown',
    lastSeenAt: typeof item.last_seen_at === 'string' ? item.last_seen_at : '',
    firstSeenAt: typeof item.first_seen_at === 'string' ? item.first_seen_at : '',
    sessionCount: count(item.session_count), activeSessions: count(item.active_sessions), userCount: count(item.user_count), organizationCount: count(item.organization_count),
    organizationName: typeof item.organization_name === 'string' ? item.organization_name : null,
  })) : [];
  return { items, summary: { total: count(summary.total), active: count(summary.active), attention: count(summary.attention), platforms: Object.fromEntries(Object.entries(platforms).map(([key, value]) => [key, count(value)])) }, generatedAt: typeof root.generated_at === 'string' ? root.generated_at : null };
}
