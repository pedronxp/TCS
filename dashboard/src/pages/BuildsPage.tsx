import { useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  Check,
  Circle,
  ExternalLink,
  LoaderCircle,
  Plus,
  X,
} from 'lucide-react';
import { AsyncBoundary } from '@/components/states/AsyncBoundary';
import { StatusBadge } from '@/components/domain/Badges';
import { DataTable } from '@/components/ui/AsyncState';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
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
import { Textarea } from '@/components/ui/Textarea';
import { useAuth } from '@/contexts/AuthContext';
import { ToolbarActions } from '@/components/layout/Toolbar';
import { useAdministrativeMutation } from '@/hooks/useAdministrativeMutation';
import { jsonArray, jsonObject, jsonString } from '@/lib/json';
import { ptBrLabel } from '@/lib/ptBrLabels';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import type { Database } from '@/types/supabase';

type BuildRow = Database['public']['Tables']['builds']['Row'];
type BuildRequestRow = Database['public']['Tables']['internal_build_requests']['Row'];

interface Draft {
  provider: 'eas' | 'github';
  environment: 'development' | 'preview' | 'production';
  version: string;
  profile: string;
  changelog: string;
}

interface BuildEvent {
  id: string;
  version: string | null;
  severity: string;
  correlation: string | null;
  summary: string;
  occurredAt: string;
}

export function BuildsPage() {
  return <BuildsPanel />;
}

export function BuildsPanel({ embedded = false }: { embedded?: boolean }) {
  const { can, profile, user } = useAuth();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmingRequest, setConfirmingRequest] = useState(false);
  const [decision, setDecision] = useState<{ id: string; approve: boolean } | null>(null);
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [executionError, setExecutionError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['internal-builds', user?.id, profile?.role],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: import('@/types/supabase').Json | null; error: { message: string } | null }>)('get_internal_builds_dashboard', {
        p_request_limit: 100,
        p_event_limit: 50,
      });
      if (error) throw error;
      const root = jsonObject(data);
      return {
        requests: jsonArray(root?.requests) as unknown as BuildRequestRow[],
        builds: jsonArray(root?.builds) as unknown as BuildRow[],
        events: parseBuildEvents(root?.events ?? null),
      };
    },
    refetchInterval: 30000,
  });

  async function execute(requestId: string) {
    const { data, error } = await supabase.functions.invoke('trigger-build', {
      body: { request_id: requestId },
    });
    if (error) throw error;
    const root = jsonObject(data);
    if (!root || root.ok !== true) {
      throw new Error(jsonString(root?.error) || 'Não foi possível iniciar o build.');
    }
    await queryClient.invalidateQueries({ queryKey: ['internal-builds'] });
  }

  const requestMutation = useAdministrativeMutation<{
    draft: Draft;
    reason: string;
  }, { requestId: string; status: string }>({
    mutationFn: async (input, operationId) => {
      const { data, error } = await supabase.rpc('request_internal_build', {
        p_operation_id: operationId,
        p_provider: input.draft.provider,
        p_environment: input.draft.environment,
        p_version: input.draft.version,
        p_profile: input.draft.profile,
        p_changelog: input.draft.changelog,
        p_reason: input.reason,
      });
      if (error) throw error;
      const root = jsonObject(data);
      const requestId = jsonString(root?.request_id);
      const status = jsonString(root?.status);
      if (!requestId || !status) throw new Error('Resposta de build inválida.');
      if (status === 'approved') await execute(requestId);
      return { requestId, status };
    },
    invalidate: [['internal-builds'], ['audit-timeline'], ['internal-dashboard']],
  });

  const decideMutation = useAdministrativeMutation<{
    id: string;
    approve: boolean;
    reason: string;
  }, unknown>({
    mutationFn: async (input) => {
      const { data, error } = await supabase.rpc('decide_internal_build', {
        p_request_id: input.id,
        p_approve: input.approve,
        p_reason: input.reason,
      });
      if (error) throw error;
      if (input.approve) await execute(input.id);
      return data;
    },
    invalidate: [['internal-builds'], ['audit-timeline'], ['internal-dashboard']],
  });

  const requests = useMemo(() => query.data?.requests ?? [], [query.data]);
  const builds = useMemo(() => query.data?.builds ?? [], [query.data]);
  const events = useMemo(() => query.data?.events ?? [], [query.data]);
  const currentBuild = builds.find((build) => build.id === selectedId) || builds.find((build) => build.status === 'building' || build.status === 'queued') || builds[0] || null;
  const currentRequest = currentBuild
    ? requests.find((request) => request.version === currentBuild.version && request.executed_at)
      || requests.find((request) => request.version === currentBuild.version)
      || null
    : requests[0] || null;
  const pendingRequests = requests.filter((request) => request.status === 'pending' || request.status === 'approved');
  const currentEvents = currentBuild
    ? events.filter((event) => !event.version || event.version === currentBuild.version).slice(0, 6)
    : events.slice(0, 6);

  function openDraft() {
    setDraft({
      provider: 'eas',
      environment: 'preview',
      version: currentBuild?.version || '',
      profile: 'preview',
      changelog: '',
    });
    setConfirmingRequest(false);
  }

  async function runExecute(requestId: string) {
    if (executingId) return;
    setExecutionError(null);
    setExecutingId(requestId);
    try {
      await execute(requestId);
    } catch (caught) {
      setExecutionError(caught instanceof Error ? caught.message : 'Não foi possível executar o build aprovado.');
    } finally {
      setExecutingId(null);
    }
  }

  return (
    <section className={embedded ? 'space-y-5' : 'page-stack max-w-[1094px]'} aria-labelledby="builds-title">
      <form
        id="build-request-form"
        className="hidden"
        onSubmit={(event) => {
          event.preventDefault();
          if (can('build.request')) openDraft();
        }}
      />
      {can('build.request') && <ToolbarActions><Button className="max-sm:hidden" onClick={openDraft}><Plus />Solicitar build</Button></ToolbarActions>}

      {embedded ? (
        <header>
          <h2 id="builds-title" className="text-xl font-bold tracking-[-0.01em]">Solicitações e aprovações</h2>
          <p className="mt-1 text-sm text-muted-foreground">Histórico recente. Escolha um build para ver as etapas do pipeline.</p>
        </header>
      ) : (
        <header>
          <h1 id="builds-title" className="mt-1 text-[28px] font-bold leading-[34px] tracking-[-0.01em]">Builds</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Acompanhe filas, artefatos e falhas sem perder o contexto da versão.
          </p>
          {can('build.request') && (
            <Button className="mt-4 sm:hidden" onClick={openDraft}>
              <Plus />
              Solicitar build
            </Button>
          )}
        </header>
      )}

      <AsyncBoundary
        loading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        empty={Boolean(query.data && !builds.length && !requests.length)}
        emptyTitle="Sem builds"
        emptyDescription="Nenhuma solicitação ou execução foi registrada."
      >
        {query.data && (
          <>
            <BuildKpis builds={builds} pending={pendingRequests.length} />

            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
              <div className="min-w-0 space-y-5">
                <BuildHistory builds={builds.slice(0, 8)} selectedId={currentBuild?.id ?? null} onSelect={setSelectedId} />
                <ApprovalQueue
                  requests={pendingRequests}
                  canApprove={can('build.approve')}
                  currentUserId={profile?.userId}
                  onDecision={setDecision}
                  executingId={executingId}
                  onExecute={(id) => void runExecute(id)}
                />
              </div>
              <BuildSidePanel build={currentBuild} request={currentRequest} events={currentEvents} />
            </div>
            {executionError ? (
              <div role="alert" className="flex flex-col gap-3 rounded-lg border border-destructive/30 bg-destructive-soft p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
                <p>{executionError}</p>
                <Button type="button" variant="outline" size="sm" onClick={() => setExecutionError(null)}>Fechar aviso</Button>
              </div>
            ) : null}
          </>
        )}
      </AsyncBoundary>

      <BuildDraftDialog
        draft={draft}
        open={Boolean(draft && !confirmingRequest)}
        onChange={setDraft}
        onClose={() => setDraft(null)}
        onContinue={() => setConfirmingRequest(true)}
      />

      {draft && (
        <HighRiskDialog
          open={confirmingRequest}
          title="Confirmar solicitação de build"
          description="A solicitação exige a sua senha e ficará auditada antes da execução."
          confirmLabel="Solicitar build"
          onClose={() => setConfirmingRequest(false)}
          onConfirm={async (reason) => {
            const result = await requestMutation.mutateAsync({ draft, reason });
            if (!result.ok) throw new Error(result.error);
            setConfirmingRequest(false);
            setDraft(null);
          }}
        />
      )}

      {decision && (
        <HighRiskDialog
          open
          title={decision.approve ? 'Aprovar build de produção' : 'Rejeitar build de produção'}
          description="A decisão exige a sua senha, separação de funções e justificativa."
          confirmLabel={decision.approve ? 'Aprovar e executar' : 'Rejeitar'}
          onClose={() => setDecision(null)}
          onConfirm={async (reason) => {
            const result = await decideMutation.mutateAsync({ ...decision, reason });
            if (!result.ok) throw new Error(result.error);
            setDecision(null);
          }}
        />
      )}
    </section>
  );
}

function PipelineIcon({ state }: { state: 'done' | 'active' | 'waiting' | 'error' }) {
  const classes = {
    done: 'bg-success-soft text-success',
    active: 'bg-info-soft text-info',
    waiting: 'bg-secondary text-muted-foreground',
    error: 'bg-destructive-soft text-destructive',
  };
  const Icon = state === 'done' ? Check : state === 'active' ? LoaderCircle : state === 'error' ? X : Circle;
  return (
    <span className={cn('grid h-7 w-7 shrink-0 place-items-center rounded-full', classes[state])}>
      <Icon className={cn('h-3.5 w-3.5', state === 'active' && 'animate-spin motion-reduce:animate-none')} aria-hidden="true" />
    </span>
  );
}

function BuildKpis({ builds, pending }: { builds: BuildRow[]; pending: number }) {
  const since = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const recent = builds.filter((build) => new Date(build.created_at ?? 0).getTime() >= since);
  const items = [
    { label: 'Executando', value: builds.filter((build) => build.status === 'building' || build.status === 'queued').length, hint: 'No provedor agora' },
    { label: 'Para aprovar', value: pending, hint: 'Aguardando decisão' },
    { label: 'Concluídas', value: recent.filter((build) => build.status === 'succeeded').length, hint: 'Últimos 30 dias' },
    { label: 'Falhas', value: recent.filter((build) => build.status === 'failed').length, hint: 'Últimos 30 dias' },
  ];
  return (
    <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Resumo dos builds">
      {items.map((item) => (
        <div key={item.label} className="rounded-lg border border-border bg-card p-4">
          <p className="text-xs font-semibold text-muted-foreground">{item.label}</p>
          <p className="mt-1 text-2xl font-bold tabular-nums tracking-[-0.02em]">{item.value}</p>
          <p className="mt-1 text-xs text-muted-foreground">{item.hint}</p>
        </div>
      ))}
    </section>
  );
}

function BuildHistory({ builds, selectedId, onSelect }: { builds: BuildRow[]; selectedId: string | null; onSelect: (id: string) => void }) {
  return (
    <Card className="min-w-0 shadow-none">
      <CardContent className="px-0 pb-4 pt-5">
        <h2 className="px-6 text-[17px] font-bold">Histórico de builds</h2>
        {builds.length ? (
          <div className="mt-4">
            <DataTable headers={['Build', 'Versão e perfil', 'Situação', 'Solicitante', 'Criação', 'Duração']} minWidth={720}>
              {builds.map((build, index) => (
                <tr key={build.id} className={cn('border-t', selectedId === build.id && 'bg-accent/60')}>
                  <td className="p-3 pl-6 text-xs">
                    <Button type="button" variant="link" className="h-auto p-0 font-mono text-xs" aria-pressed={selectedId === build.id} aria-label={`Ver etapas do build ${shortBuildId(build, index)}`} onClick={() => onSelect(build.id)}>
                      #{shortBuildId(build, index)}
                    </Button>
                  </td>
                  <td className="p-3"><b>{build.version}</b><p className="text-xs text-muted-foreground">{build.profile}</p></td>
                  <td className="p-3"><StatusBadge value={build.status} /></td>
                  <td className="p-3 text-xs">{build.initiated_by_name || build.initiated_by?.slice(0, 8) || 'Equipe'}</td>
                  <td className="p-3 text-xs text-muted-foreground">{build.created_at ? formatDateTime(build.created_at) : '—'}</td>
                  <td className="p-3 pr-6 text-xs text-muted-foreground">{buildDuration(build)}</td>
                </tr>
              ))}
            </DataTable>
          </div>
        ) : (
          <p className="px-6 py-8 text-sm text-muted-foreground">Nenhuma execução persistida.</p>
        )}
      </CardContent>
    </Card>
  );
}

function BuildSidePanel({ build, request, events }: { build: BuildRow | null; request: BuildRequestRow | null; events: BuildEvent[] }) {
  const progress = buildProgress(build?.status);
  const stages = pipelineState(build, request);
  return (
    <aside className="rounded-lg border border-border bg-card p-5" aria-labelledby="build-panel-title">
      <StatusBadge value={build?.status || request?.status || 'waiting'} />
      <h3 id="build-panel-title" className="mt-3 text-lg font-bold">
        {build ? `Build ${build.version}` : request ? `Solicitação ${request.version}` : 'Nenhum build selecionado'}
      </h3>
      <p className="mt-1 text-xs text-muted-foreground">
        {build
          ? `${build.provider.toUpperCase()} · ${build.profile} · iniciado por ${build.initiated_by_name || build.initiated_by?.slice(0, 8) || 'equipe'} ${formatRelative(build.created_at)}`
          : 'Nenhum build persistido.'}
      </p>
      <div className="mt-4 flex items-center gap-3">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
          <div className={cn('h-full rounded-full', build?.status === 'failed' ? 'bg-destructive' : 'bg-primary')} style={{ width: `${progress}%` }} />
        </div>
        <strong className="text-xs">{progress}%</strong>
      </div>
      <p className="mt-2 text-xs font-semibold">{buildStageLabel(build?.status, request?.status)}</p>

      <h4 className="mt-5 text-sm font-semibold">Etapas persistidas do pipeline</h4>
      <ol className="mt-3 space-y-3">
        {stages.map((stage) => (
          <li key={stage.label} className="flex items-center gap-3">
            <PipelineIcon state={stage.state} />
            <div>
              <p className="text-sm font-medium">{stage.label}</p>
              <p className="text-xs text-muted-foreground">{stage.detail}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-5 border-t border-border pt-4">
        <p className="truncate text-xs font-semibold">{artifactName(build)}</p>
        <div className="mt-2 flex flex-wrap gap-4 text-xs">
          {build?.apk_url && <ArtifactLink href={build.apk_url}>Abrir APK</ArtifactLink>}
          {build?.drive_folder_url && <ArtifactLink href={build.drive_folder_url}>Pasta permitida</ArtifactLink>}
          {!build?.apk_url && !build?.drive_folder_url && <span className="text-muted-foreground">Artefato ainda indisponível</span>}
        </div>
      </div>

      <div className="mt-5 border-t border-border pt-4">
        <h4 className="text-sm font-semibold">Eventos permitidos</h4>
        <div className="mt-3 space-y-3">
          {events.map((event) => (
            <div key={event.id} className="grid grid-cols-[64px_minmax(0,1fr)] gap-3 text-xs">
              <time className="text-muted-foreground">{formatTime(event.occurredAt)}</time>
              <p className={cn(event.severity === 'error' || event.severity === 'critical' ? 'text-destructive' : 'text-foreground')}>{event.summary}</p>
            </div>
          ))}
          {!events.length && <p className="text-xs leading-5 text-muted-foreground">Nenhum evento sanitizado foi retornado para este build.</p>}
        </div>
      </div>
    </aside>
  );
}

function ArtifactLink({ href, children }: { href: string; children: ReactNode }) {
  if (!validArtifactUrl(href)) {
    return <span className="font-semibold text-foreground">Artefato bloqueado</span>;
  }
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold text-primary">
      {children}<ExternalLink className="h-3 w-3" aria-hidden="true" />
    </a>
  );
}

function ApprovalQueue({
  requests,
  canApprove,
  currentUserId,
  executingId,
  onDecision,
  onExecute,
}: {
  requests: BuildRequestRow[];
  canApprove: boolean;
  currentUserId?: string;
  executingId: string | null;
  onDecision: (decision: { id: string; approve: boolean }) => void;
  onExecute: (id: string) => void;
}) {
  if (!requests.length) return null;
  return (
    <Card className="min-w-0 shadow-none">
      <CardContent className="px-0 pb-4 pt-5">
        <div className="flex items-center justify-between gap-4 px-6">
          <div>
            <h2 className="text-[17px] font-bold">Para aprovar</h2>
            <p className="mt-1 text-xs text-muted-foreground">Separação de funções: quem solicitou não pode aprovar. A decisão exige a senha de quem aprova e uma justificativa.</p>
          </div>
          <span className="text-xs text-muted-foreground">{requests.length} pendentes</span>
        </div>
        <div className="mt-4">
          <DataTable headers={['Versão/Ambiente', 'Solicitante', 'Provedor', 'Criação', 'Status', 'Ações']} minWidth={880}>
            {requests.map((request) => (
              <tr key={request.id} className="border-t">
                <td className="p-3 pl-6"><b>{request.version}</b><p className="text-xs text-muted-foreground">{ptBrLabel(request.environment)} · {request.profile}</p></td>
                <td className="p-3 font-mono text-xs">{request.requested_by.slice(0, 8)}</td>
                <td className="p-3">{request.provider}</td>
                <td className="p-3 text-xs">{formatDateTime(request.created_at)}</td>
                <td className="p-3"><StatusBadge value={request.status} /></td>
                <td className="p-3 pr-6">
                  <div className="flex gap-2">
                    {request.status === 'pending' && canApprove && request.requested_by !== currentUserId && (
                      <>
                        <Button size="sm" variant="outline" onClick={() => onDecision({ id: request.id, approve: true })}>Aprovar</Button>
                        <Button size="sm" variant="ghost" className="text-destructive" onClick={() => onDecision({ id: request.id, approve: false })}>Rejeitar</Button>
                      </>
                    )}
                    {request.status === 'approved' && canApprove && (
                      <Button size="sm" variant="outline" disabled={executingId === request.id} onClick={() => onExecute(request.id)}>
                        {executingId === request.id ? 'Executando…' : 'Executar'} <ArrowUpRight />
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </DataTable>
        </div>
      </CardContent>
    </Card>
  );
}

function BuildDraftDialog({
  draft,
  open,
  onChange,
  onClose,
  onContinue,
}: {
  draft: Draft | null;
  open: boolean;
  onChange: (draft: Draft) => void;
  onClose: () => void;
  onContinue: () => void;
}) {
  if (!draft) return null;
  const valid = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(draft.version.trim()) && draft.profile.trim().length > 0;
  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Solicitar build</DialogTitle>
          <DialogDescription>
            Produção exige aprovação de outro owner e todas as ações são auditadas.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Provedor" value={draft.provider} onChange={(value) => onChange({ ...draft, provider: value as Draft['provider'] })}>
            <option value="eas">EAS</option>
            <option value="github">GitHub Actions</option>
          </SelectField>
          <SelectField label="Ambiente" value={draft.environment} onChange={(value) => onChange({ ...draft, environment: value as Draft['environment'] })}>
            <option value="development">Desenvolvimento</option>
            <option value="preview">Preview</option>
            <option value="production">Produção</option>
          </SelectField>
          <Field label="Versão" value={draft.version} onChange={(value) => onChange({ ...draft, version: value })} />
          <Field label="Profile" value={draft.profile} onChange={(value) => onChange({ ...draft, profile: value })} />
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="build-changelog">Changelog</Label>
            <Textarea id="build-changelog" value={draft.changelog} onChange={(event) => onChange({ ...draft, changelog: event.target.value })} rows={5} />
          </div>
        </div>
        {draft.environment === 'production' && (
          <p className="rounded-xl bg-warning-soft p-3 text-sm text-warning-soft-foreground">
            O solicitante não pode aprovar a própria solicitação de produção.
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button disabled={!valid} onClick={onContinue}>Continuar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = `build-${label.toLocaleLowerCase('pt-BR').replace(/\s+/g, '-')}`;
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label><Input id={id} value={value} onChange={(event) => onChange(event.target.value)} /></div>;
}

function SelectField({ label, value, onChange, children }: { label: string; value: string; onChange: (value: string) => void; children: ReactNode }) {
  const id = `build-${label.toLocaleLowerCase('pt-BR').replace(/\s+/g, '-')}`;
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label><select id={id} value={value} onChange={(event) => onChange(event.target.value)} className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/20">{children}</select></div>;
}

function parseBuildEvents(value: import('@/types/supabase').Json | null): BuildEvent[] {
  return jsonArray(value).map(jsonObject).filter(Boolean).map((row) => ({
    id: jsonString(row?.id) || jsonString(row?.event_key) || crypto.randomUUID(),
    version: jsonString(row?.app_version),
    severity: jsonString(row?.severity) || 'info',
    correlation: jsonString(row?.correlation_id),
    summary: jsonString(row?.summary) || 'Evento técnico',
    occurredAt: jsonString(row?.occurred_at) || new Date(0).toISOString(),
  }));
}

function pipelineState(build: BuildRow | null, request: BuildRequestRow | null) {
  const requestRejected = request?.status === 'rejected' || request?.status === 'failed';
  const buildFailed = build?.status === 'failed';
  return [
    { label: 'Solicitação', detail: request ? 'Concluída' : 'Aguardando', state: request ? 'done' : 'waiting' },
    {
      label: 'Aprovação',
      detail: requestRejected ? 'Rejeitada' : request?.status === 'pending' ? 'Em análise' : request ? 'Concluída' : 'Aguardando',
      state: requestRejected ? 'error' : request?.status === 'pending' ? 'active' : request ? 'done' : 'waiting',
    },
    { label: 'Enfileiramento', detail: build ? 'Concluído' : 'Aguardando', state: build ? 'done' : 'waiting' },
    {
      label: 'Execução',
      detail: buildFailed ? 'Falhou' : build?.status === 'building' ? 'Executando' : build?.status === 'succeeded' ? 'Concluída' : 'Aguardando',
      state: buildFailed ? 'error' : build?.status === 'building' ? 'active' : build?.status === 'succeeded' ? 'done' : 'waiting',
    },
    {
      label: 'Artefato',
      detail: buildFailed ? 'Indisponível' : build?.apk_url || build?.drive_folder_url ? 'Disponível' : 'Aguardando',
      state: buildFailed ? 'error' : build?.apk_url || build?.drive_folder_url ? 'done' : 'waiting',
    },
  ] as { label: string; detail: string; state: 'done' | 'active' | 'waiting' | 'error' }[];
}

function buildProgress(status: string | undefined) {
  if (status === 'succeeded' || status === 'failed') return 100;
  if (status === 'building') return 66;
  if (status === 'queued') return 34;
  return 0;
}

function buildStageLabel(buildStatus?: string, requestStatus?: string) {
  if (buildStatus === 'succeeded') return 'Artefato disponível';
  if (buildStatus === 'failed') return 'Execução encerrada com falha';
  if (buildStatus === 'building') return 'Execução no provedor';
  if (buildStatus === 'queued') return 'Aguardando o provedor';
  if (requestStatus === 'pending') return 'Aguardando aprovação';
  return 'Aguardando execução';
}

function shortBuildId(build: BuildRow, index: number) {
  return build.github_run_id || build.eas_build_id?.slice(0, 8) || build.id.slice(0, 8) || String(index + 1);
}

function buildDuration(build: BuildRow) {
  if (!build.created_at) return '—';
  const end = build.completed_at ? new Date(build.completed_at).getTime() : Date.now();
  const minutes = Math.max(0, Math.round((end - new Date(build.created_at).getTime()) / 60000));
  return build.completed_at ? `${minutes} min` : `${minutes} min em curso`;
}

function artifactName(build: BuildRow | null) {
  if (!build) return 'Nenhum artefato';
  return build.apk_url ? `app-${build.profile}-${build.version}.apk` : `${build.profile} · ${build.version}`;
}

function validArtifactUrl(value: string) {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(value));
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
}

function formatRelative(value: string | null) {
  if (!value) return '';
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  return `em ${new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(new Date(value))}`;
}
