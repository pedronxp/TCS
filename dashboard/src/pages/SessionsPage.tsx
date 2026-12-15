import { useDeferredValue, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, AlertTriangle, Clock, LogOut, Search, Smartphone } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { ConsoleKpi, ConsoleKpiGrid, ConsoleSectionHeader, ConsoleStatus } from '@/components/console/ConsoleKpi';
import { SessionsDevicesHeader } from '@/components/console/SessionsDevicesHeader';
import { HighAssuranceDialog } from '@/components/security/HighAssuranceDialog';
import { AsyncBoundary } from '@/components/states/AsyncBoundary';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Inspector, InspectorField, InspectorSection } from '@/components/ui/Inspector';
import { Segmented } from '@/components/ui/Segmented';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/Table';
import { useAuth } from '@/contexts/AuthContext';
import { useAdministrativeMutation } from '@/hooks/useAdministrativeMutation';
import { ptBrLabel } from '@/lib/ptBrLabels';
import { supabase } from '@/lib/supabase';

interface SessionOrganization {
  display_name: string;
  session_policy: string;
  session_timeout_minutes: number;
  offline_tolerance_minutes: number;
}

interface SessionRow {
  id: string;
  user_id: string;
  organization_id: string | null;
  device_id: string;
  device_name: string | null;
  platform: string;
  status: string;
  started_at: string;
  last_heartbeat_at: string;
  ended_at?: string | null;
  end_reason?: string | null;
  organizations: SessionOrganization | null;
}

interface SessionDetail {
  session: SessionRow;
  same_device_sessions: Array<Pick<SessionRow, 'id' | 'status' | 'started_at' | 'last_heartbeat_at'>>;
}

interface SessionOverview {
  items: SessionRow[];
  total: number;
  platforms: Record<'web' | 'android' | 'ios', number>;
}

interface SessionWorkspace {
  items: SessionRow[];
  total: number;
  overview: { active_total: number; platforms: Record<'web' | 'android' | 'ios', number> };
}

type SessionFilter = 'all' | 'active' | 'alert' | 'ended';
const sessionFilters: ReadonlyArray<{ value: SessionFilter; label: string }> = [
  { value: 'all', label: 'Todas' },
  { value: 'active', label: 'Ativas' },
  { value: 'alert', label: 'Com alerta' },
  { value: 'ended', label: 'Encerradas' },
];

export function SessionsPage() {
  const [urlParams] = useSearchParams();
  const [filter, setFilter] = useState<SessionFilter>('active');
  const [search, setSearch] = useState(() => urlParams.get('busca') || '');
  const deferredSearch = useDeferredValue(search);
  const [selected, setSelected] = useState<SessionRow | null>(null);
  const [reviewed, setReviewed] = useState<SessionDetail | null>(null);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const { can, user, profile } = useAuth();
  const rpcStatus = filter === 'active' || filter === 'alert' ? 'active' : 'all';
  const query = useQuery({
    queryKey: ['internal-sessions', user?.id, profile?.role, rpcStatus, deferredSearch],
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    queryFn: () => loadSessionWorkspace(rpcStatus, 'all', deferredSearch),
  });
  const overview = useQuery({
    queryKey: ['internal-sessions-overview', user?.id, profile?.role],
    queryFn: () => loadSessionOverview(),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
  const terminate = useAdministrativeMutation<{ id: string; reason: string }, boolean>({
    mutationFn: async ({ id, reason }) => {
      const { data, error } = await supabase.rpc('end_active_session', {
        p_session_id: id,
        p_reason: reason,
      });
      if (error) throw error;
      return data;
    },
    invalidate: [['internal-sessions'], ['internal-sessions-overview']],
  });

  const overviewItems = useMemo(() => overview.data?.items ?? [], [overview.data?.items]);
  const anomalies = useMemo(() => findSessionAnomalies(overviewItems), [overviewItems]);
  const listItems = useMemo(() => query.data?.items ?? [], [query.data?.items]);
  const listAnomalies = useMemo(() => new Map(findSessionAnomalies(listItems.filter((item) => item.status === 'active')).map((item) => [item.session.id, item])), [listItems]);
  const rows = useMemo(() => listItems.filter((item) => {
    if (filter === 'alert') return listAnomalies.has(item.id);
    if (filter === 'ended') return item.status !== 'active';
    return true;
  }), [filter, listAnomalies, listItems]);
  const policy = useMemo(() => summarizePolicy(overviewItems, can('session.terminate')), [overviewItems, can]);
  const platformTotal = overview.data ? overview.data.platforms.web + overview.data.platforms.android + overview.data.platforms.ios : 0;
  const androidShare = platformTotal && overview.data ? Math.round((overview.data.platforms.android * 100) / platformTotal) : 0;
  const reviewedRisk = reviewed ? findSessionAnomalies([reviewed.session])[0] : undefined;

  return (
    <div className="page-stack">
      <SessionsDevicesHeader
        view="sessions"
        refreshing={query.isFetching || overview.isFetching}
        onRefresh={() => { void query.refetch(); void overview.refetch(); }}
      />

      <AsyncBoundary
        loading={overview.isLoading}
        error={overview.error}
        onRetry={() => void overview.refetch()}
        loadingLabel="Carregando panorama de sessões…"
      >
        {overview.data ? (
          <ConsoleKpiGrid label="Resumo das sessões">
            <ConsoleKpi label="Sessões ativas" value={overview.data.total} hint="Agora" icon={Activity} tone="success" />
            <ConsoleKpi label="Android" value={overview.data.platforms.android} hint={platformTotal ? `${androidShare}% dos acessos` : 'Sem acessos ativos'} icon={Smartphone} tone="info" />
            <ConsoleKpi label="Alertas" value={anomalies.length} hint={anomalies.length ? 'Revisar agora' : 'Nenhum acesso fora do padrão'} icon={AlertTriangle} tone={anomalies.length ? 'warning' : 'neutral'} />
            <ConsoleKpi label="Expiração mediana" value={policy.timeout === null ? '—' : formatMinutes(policy.timeout)} hint={`Política predominante: ${policyLabel(policy.policy)}`} icon={Clock} tone="neutral" />
          </ConsoleKpiGrid>
        ) : null}
      </AsyncBoundary>

      {reviewError ? (
        <div role="alert" className="flex flex-col gap-3 rounded-lg border border-destructive/30 bg-destructive-soft p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="font-medium text-foreground">{reviewError}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => setReviewError(null)}>
            Fechar aviso
          </Button>
        </div>
      ) : null}

      <div className="flex flex-col items-start gap-5 xl:flex-row">
        <div className="w-full min-w-0 flex-1 space-y-3">
          <ConsoleSectionHeader title="Sessões recentes">
            <label className="relative sm:w-60">
              <span className="sr-only">Pesquisar sessões</span>
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input type="search" value={search} onChange={(event) => setSearch(event.target.value)} className="h-[30px] border-0 bg-fill/[0.12] pl-8" placeholder="Usuário, organização ou dispositivo" />
            </label>
            <Segmented label="Filtrar sessões" value={filter} options={sessionFilters} onChange={setFilter} />
          </ConsoleSectionHeader>

          <div className="overflow-hidden rounded-lg bg-card shadow-card">
            <AsyncBoundary
              loading={query.isLoading}
              error={query.error}
              onRetry={() => void query.refetch()}
              empty={Boolean(query.data && !rows.length)}
              emptyTitle="Nenhuma sessão encontrada"
              emptyDescription="Ajuste os filtros ou aguarde um novo acesso registrado."
            >
              {rows.length ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="h-[34px] pl-4">Usuário</TableHead>
                      <TableHead className="hidden h-[34px] lg:table-cell">Organização</TableHead>
                      <TableHead className="hidden h-[34px] md:table-cell">Dispositivo</TableHead>
                      <TableHead className="hidden h-[34px] xl:table-cell">Início</TableHead>
                      <TableHead className="hidden h-[34px] whitespace-nowrap sm:table-cell">Última atividade</TableHead>
                      <TableHead className="h-[34px] pr-4">Estado</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((session) => {
                      const risk = listAnomalies.get(session.id);
                      const isSelected = reviewed?.session.id === session.id;
                      return (
                        <TableRow
                          key={session.id}
                          data-state={isSelected ? 'selected' : undefined}
                          className="cursor-pointer data-[state=selected]:bg-accent"
                          onClick={() => void openReview(session)}
                        >
                          <TableCell className="w-full max-w-0 py-[6.5px] pl-4">
                            <Button
                              type="button"
                              variant="link"
                              className="block h-auto min-h-0 max-w-full truncate p-0 text-left font-medium text-foreground max-lg:min-h-0"
                              disabled={reviewingId === session.id}
                              aria-pressed={isSelected}
                              onClick={(event) => { event.stopPropagation(); void openReview(session); }}
                            >
                              {reviewingId === session.id ? 'Carregando…' : `Conta ${shortId(session.user_id)}`}
                            </Button>
                            <p className="truncate text-[13px] leading-[18px] text-muted-foreground">
                              <span className="lg:hidden">{session.organizations?.display_name || 'Sem organização'}</span>
                              <span className="hidden lg:inline">{platformLabel(session.platform)}</span>
                            </p>
                          </TableCell>
                          <TableCell className="hidden max-w-[11rem] truncate py-[6.5px] lg:table-cell">
                            {session.organizations?.display_name || <span className="text-muted-foreground">Sem organização</span>}
                          </TableCell>
                          <TableCell className="hidden whitespace-nowrap py-[6.5px] md:table-cell">
                            <p>{session.device_name || 'Dispositivo genérico'}</p>
                            <p className="text-[13px] text-muted-foreground">{platformLabel(session.platform)}</p>
                          </TableCell>
                          <TableCell className="hidden whitespace-nowrap py-[6.5px] tabular-nums xl:table-cell">{formatShort(session.started_at)}</TableCell>
                          <TableCell className="hidden whitespace-nowrap py-[6.5px] tabular-nums sm:table-cell">{relativeActivity(session.last_heartbeat_at)}</TableCell>
                          <TableCell className="py-[6.5px] pr-4">
                            <ConsoleStatus tone={risk ? 'red' : session.status === 'active' ? 'green' : 'gray'}>
                              {risk ? 'Alerta' : sessionStatusLabel(session.status)}
                            </ConsoleStatus>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              ) : null}
            </AsyncBoundary>
            <p className="border-t border-hairline px-4 py-2.5 text-[13px] text-muted-foreground">
              Exibindo {rows.length.toLocaleString('pt-BR')} de {(query.data?.total ?? 0).toLocaleString('pt-BR')} sessões · atualização automática a cada 30 segundos.
            </p>
          </div>
        </div>

        {reviewed && (
          <Inspector
            title="Detalhes da sessão"
            onClose={() => setReviewed(null)}
            footer={can('session.terminate') && reviewed.session.status === 'active' ? (
              <div className="w-full space-y-2">
                <Button size="sm" variant="outline" onClick={() => setSelected(reviewed.session)}>
                  <LogOut />
                  Encerrar sessão
                </Button>
                <p className="text-[13px] text-muted-foreground">Revogação remota exige motivo registrado na auditoria.</p>
              </div>
            ) : undefined}
          >
            <InspectorSection>
              <ConsoleStatus tone={reviewedRisk ? 'red' : reviewed.session.status === 'active' ? 'green' : 'gray'}>
                {reviewedRisk ? 'Alerta' : sessionStatusLabel(reviewed.session.status)}
              </ConsoleStatus>
              <p className="text-[17px] font-semibold">Conta {shortId(reviewed.session.user_id)}</p>
              {reviewedRisk && <p className="rounded-md bg-warning-soft px-3 py-2 text-[13px] text-warning-foreground">{reviewedRisk.reason}</p>}
            </InspectorSection>
            <InspectorSection>
              <dl className="space-y-2">
                <InspectorField label="Organização">{reviewed.session.organizations?.display_name || 'Não vinculada'}</InspectorField>
                <InspectorField label="Dispositivo">{reviewed.session.device_name || 'Dispositivo genérico'}</InspectorField>
                <InspectorField label="Sistema">{platformLabel(reviewed.session.platform)}</InspectorField>
                <InspectorField label="Início da sessão">{formatTimestamp(reviewed.session.started_at)}</InspectorField>
                <InspectorField label="Última atividade">{relativeActivity(reviewed.session.last_heartbeat_at)}</InspectorField>
                {reviewed.session.ended_at ? <InspectorField label="Encerrada em">{formatTimestamp(reviewed.session.ended_at)}</InspectorField> : null}
                {reviewed.session.end_reason ? <InspectorField label="Motivo">{reviewed.session.end_reason}</InspectorField> : null}
              </dl>
            </InspectorSection>
            <InspectorSection title="Histórico deste dispositivo">
              {reviewed.same_device_sessions.length ? (
                <ul className="space-y-1.5 text-sm">
                  {reviewed.same_device_sessions.slice(0, 5).map((item) => (
                    <li key={item.id} className="flex items-baseline gap-3">
                      <span className="w-24 shrink-0 tabular-nums text-muted-foreground">{formatShort(item.started_at)}</span>
                      <span className="min-w-0">Sessão {sessionStatusLabel(item.status).toLowerCase()}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-muted-foreground">Sem outras sessões neste dispositivo.</p>}
              <p className="text-[13px] text-muted-foreground">Esta consulta fica registrada na auditoria.</p>
            </InspectorSection>
          </Inspector>
        )}
      </div>

      <HighAssuranceDialog
        open={Boolean(selected)}
        title="Encerrar sessão remotamente?"
        impact={selected ? `A conta ${shortId(selected.user_id)} sai em ${selected.device_name || platformLabel(selected.platform)} agora e perde o acesso imediatamente. O encerramento exige motivo e fica registrado na auditoria.` : ''}
        confirmLabel="Encerrar sessão"
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        onConfirm={async (reason) => {
          if (!selected) return;
          const result = await terminate.mutateAsync({ id: selected.id, reason });
          if (!result.ok) throw new Error(result.error);
          setSelected(null);
          setReviewed(null);
        }}
      />
    </div>
  );

  async function openReview(session: SessionRow) {
    if (reviewingId) return;
    setReviewError(null);
    setReviewingId(session.id);
    try {
      const { data, error } = await (supabase.rpc as (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: Error | null }>)('get_internal_session_detail', { p_session_id: session.id });
      if (error || !isSessionDetail(data)) throw new Error(error?.message ?? 'session_detail_invalid');
      setReviewed(data);
    } catch {
      setReviewError('Não foi possível registrar esta revisão na auditoria. Tente novamente.');
    } finally {
      setReviewingId(null);
    }
  }
}

async function loadSessionOverview(): Promise<SessionOverview> {
  const workspace = await loadSessionWorkspace('active', 'all', '');
  return {
    items: workspace.items,
    total: workspace.overview.active_total,
    platforms: workspace.overview.platforms,
  };
}

async function loadSessionWorkspace(status: string, platform: string, search: string): Promise<SessionWorkspace> {
  const { data, error } = await (supabase.rpc as (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: Error | null }>)('get_internal_session_workspace', {
    p_status: status === 'all' ? null : status,
    p_platform: platform === 'all' ? null : platform,
    p_search: search.trim() || null,
    p_limit: 200,
  });
  if (error) throw error;
  if (!data || typeof data !== 'object') throw new Error('session_workspace_invalid');
  return data as SessionWorkspace;
}

interface SessionAnomaly {
  session: SessionRow;
  reason: string;
  severity: 'medium' | 'high';
}

function findSessionAnomalies(sessions: SessionRow[]): SessionAnomaly[] {
  const result: SessionAnomaly[] = [];
  sessions.forEach((session) => {
    if (session.platform === 'unknown') {
      result.push({ session, reason: 'Plataforma não identificada', severity: 'medium' });
      return;
    }
    if (!session.organization_id) {
      result.push({ session, reason: 'Sessão ativa sem organização vinculada', severity: 'medium' });
    }
  });
  return result;
}

interface PolicySummary {
  policy: string;
  timeout: number | null;
  tolerance: number | null;
  remoteRevocation: boolean;
}

function summarizePolicy(sessions: SessionRow[], remoteRevocation: boolean): PolicySummary {
  const organizations = sessions.map((item) => item.organizations).filter((item): item is SessionOrganization => Boolean(item));
  return {
    policy: mostCommon(organizations.map((item) => item.session_policy)) || 'não informada',
    timeout: median(organizations.map((item) => item.session_timeout_minutes)),
    tolerance: median(organizations.map((item) => item.offline_tolerance_minutes)),
    remoteRevocation,
  };
}

function isSessionDetail(value: unknown): value is SessionDetail {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const detail = value as Record<string, unknown>;
  return Boolean(detail.session && typeof detail.session === 'object' && Array.isArray(detail.same_device_sessions));
}

function mostCommon(values: string[]) {
  const counts = new Map<string, number>();
  values.forEach((value) => counts.set(value, (counts.get(value) ?? 0) + 1));
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}

function median(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function formatMinutes(minutes: number) {
  if (minutes % 60 === 0) return `${minutes / 60} h`;
  return `${minutes} min`;
}

function platformLabel(platform: string) {
  const value = platform.toLowerCase();
  if (value === 'android') return 'Android';
  if (value === 'ios') return 'iOS';
  if (value === 'web') return 'Painel web';
  return 'Não identificada';
}

function sessionStatusLabel(status: string) {
  const labels: Record<string, string> = { active: 'Ativa', ended: 'Encerrada', expired: 'Expirada', revoked: 'Revogada', replaced: 'Substituída' };
  return labels[status] ?? ptBrLabel(status);
}

function policyLabel(policy: string) {
  if (policy === 'replace') return 'substituir';
  if (policy === 'block') return 'bloquear';
  return policy;
}

function formatShort(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(date);
}

function shortId(value: string) {
  return value.length > 12 ? `${value.slice(0, 8)}…` : value;
}

function formatTimestamp(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Data não informada' : date.toLocaleString('pt-BR');
}

function relativeActivity(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const minutes = Math.max(0, Math.round((Date.now() - date.getTime()) / 60_000));
  if (minutes < 1) return 'Agora';
  if (minutes < 60) return `há ${minutes} min`;
  if (minutes < 24 * 60) return `há ${Math.floor(minutes / 60)} h`;
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}
