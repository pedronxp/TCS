import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { GitBranch, Plus } from 'lucide-react';
import { PageHeader } from '@/components/domain/PageHeader';
import { Sym } from '@/components/icons/TcsSymbols';
import { AsyncBoundary } from '@/components/states/AsyncBoundary';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/Table';
import { useHideGlobalSearch } from '@/components/layout/Toolbar';
import { KpiCard, KpiGrid } from '@/components/ui/KpiCard';
import { Segmented } from '@/components/ui/Segmented';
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
import { useAdministrativeMutation } from '@/hooks/useAdministrativeMutation';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { BuildsPanel } from '@/pages/BuildsPage';
import { LatestApk, ReleaseNotesList, type LatestApkInfo } from '@/components/releases/LatestApk';
import { compareVersions, parseReleaseNotes, type ChangeEntry, type ChangeKind } from '@/lib/releaseNotes';

type VersionRow = {
  version: string;
  status: string;
  changelog: string;
  published_at: string | null;
  updated_at: string;
  adoption: number;
  version_code?: number | null;
  apk_url?: string | null;
  apk_size_bytes?: number | null;
};

/** O que o aplicativo oferece hoje (tabela app_update_config, plataforma Android). */
type UpdateConfig = {
  latest_version: string;
  latest_version_code: number;
  min_required_version_code: number;
  apk_url: string | null;
  mandatory: boolean;
  updated_at: string | null;
};

type ReleaseCatalog = {
  settings: { published_version: string; minimum_version: string; development_version: string; updated_at: string };
  rows: VersionRow[];
  updateConfig: UpdateConfig | null;
};

type ReleaseAction = 'set_development' | 'publish' | 'set_minimum';

export function VersionsPage() {
  const { can, user, profile } = useAuth();
  const canPrepare = can('configuration.prepare') || can('configuration.publish');
  const [editing, setEditing] = useState(false);
  const [notesVersion, setNotesVersion] = useState<VersionRow | null>(null);
  const [version, setVersion] = useState('');
  const [changelog, setChangelog] = useState('');
  const [reason, setReason] = useState('');
  const [action, setAction] = useState<ReleaseAction>('set_development');
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['release-catalog', user?.id, profile?.role],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as (fn: string, args?: Record<string, never>) => PromiseLike<{ data: import('@/types/supabase').Json | null; error: { message: string } | null }>)('get_internal_release_catalog');
      if (error) throw error;
      const root = data && typeof data === 'object' && !Array.isArray(data) ? data as Record<string, unknown> : {};
      const settings = root.settings && typeof root.settings === 'object' && !Array.isArray(root.settings) ? root.settings as Record<string, unknown> : {};
      const config = await supabase
        .from('app_update_config')
        .select('latest_version, latest_version_code, min_required_version_code, apk_url, mandatory, updated_at')
        .eq('platform', 'android')
        .maybeSingle();
      return {
        settings: {
          published_version: typeof settings.published_version === 'string' ? settings.published_version : '',
          minimum_version: typeof settings.minimum_version === 'string' ? settings.minimum_version : '',
          development_version: typeof settings.development_version === 'string' ? settings.development_version : '',
          updated_at: typeof settings.updated_at === 'string' ? settings.updated_at : '',
        },
        rows: Array.isArray(root.rows) ? root.rows as VersionRow[] : [],
        // Sem a configuração do aplicativo a tela continua com o catálogo interno.
        updateConfig: config.error ? null : (config.data as UpdateConfig | null),
      } satisfies ReleaseCatalog;
    },
  });

  const mutation = useAdministrativeMutation<{
    action: ReleaseAction;
    version: string;
    changelog: string;
    reason: string;
  }, unknown>({
    mutationFn: async (input, operationId) => {
      const { data, error: rpcError } = await supabase.rpc('mutate_internal_release', {
        p_action: input.action,
        p_version: input.version,
        p_changelog: input.changelog,
        p_reason: input.reason,
        p_operation_id: operationId,
      });
      if (rpcError) throw rpcError;
      return data;
    },
    invalidate: [['release-catalog'], ['internal-dashboard']],
  });

  const rows = useMemo(() => {
    const catalogRows = query.data?.rows ?? [];
    const config = query.data?.updateConfig;
    // A versão que o aplicativo oferece sempre aparece no catálogo, mesmo antes de ter notas registradas.
    if (config && !catalogRows.some((row) => row.version === config.latest_version)) {
      return [...catalogRows, { ...fallbackVersion(config.latest_version, 'published'), published_at: config.updated_at, version_code: config.latest_version_code, apk_url: config.apk_url }];
    }
    return catalogRows;
  }, [query.data]);
  // A produção é a versão que o aplicativo oferece; a mínima é a do código mínimo exigido.
  const settings = useMemo(() => {
    const base = query.data?.settings ?? { published_version: '', minimum_version: '', development_version: '', updated_at: '' };
    const config = query.data?.updateConfig;
    if (!config) return base;
    const minimumRow = rows.find((row) => row.version_code === config.min_required_version_code);
    const developmentIsNext = base.development_version && compareVersions(base.development_version, config.latest_version) > 0;
    return {
      ...base,
      published_version: config.latest_version,
      minimum_version: minimumRow?.version ?? '',
      development_version: developmentIsNext ? base.development_version : '',
    };
  }, [query.data, rows]);
  const minimumBuild = query.data?.updateConfig && !settings.minimum_version ? query.data.updateConfig.min_required_version_code : null;
  const totalAdoption = useMemo(() => rows.reduce((sum, row) => sum + row.adoption, 0), [rows]);
  const published = rows.find((row) => row.version === settings.published_version);
  const minimum = rows.find((row) => row.version === settings.minimum_version);
  const development = rows.find((row) => row.version === settings.development_version);
  const adoptionPercent = totalAdoption && published
    ? Math.round(published.adoption * 100 / totalAdoption)
    : 0;
  const catalog = useMemo(() => [...rows].sort((left, right) => compareVersions(right.version, left.version)), [rows]);
  const belowMinimumCount = rows
    .filter((row) => settings.minimum_version && compareVersions(row.version, settings.minimum_version) < 0)
    .reduce((sum, row) => sum + row.adoption, 0);
  // O obrigatório é o piso: a versão nova só é obrigatória quando ela mesma é a mínima.
  const required = query.data?.updateConfig?.mandatory ? query.data.updateConfig : null;
  const latestApk: LatestApkInfo | null = published
    ? {
        version: published.version,
        versionCode: published.version_code ?? query.data?.updateConfig?.latest_version_code ?? null,
        apkUrl: published.apk_url ?? query.data?.updateConfig?.apk_url ?? null,
        sizeBytes: published.apk_size_bytes ?? null,
        publishedAt: published.published_at ?? query.data?.updateConfig?.updated_at ?? null,
        mandatory: Boolean(required && required.min_required_version_code === required.latest_version_code),
        minimumVersion: required ? settings.minimum_version || `Build ${required.min_required_version_code}` : null,
        changelog: published.changelog,
      }
    : null;

  function openEditor(preset: ReleaseAction = 'set_development') {
    setAction(preset);
    setVersion(preset === 'set_minimum' ? settings.minimum_version : settings.development_version);
    setChangelog(preset === 'set_minimum' ? minimum?.changelog || '' : development?.changelog || '');
    setReason('');
    setError(null);
    setConfirming(false);
    setEditing(true);
  }

  function closeEditor() {
    if (mutation.isPending) return;
    setEditing(false);
    setConfirming(false);
    setError(null);
  }

  async function requestConfirmation() {
    if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version.trim())) {
      setError('Informe uma versão semântica válida.');
      return;
    }
    if (action === 'set_development' && reason.trim().length < 8) {
      setError('Informe uma justificativa com pelo menos 8 caracteres.');
      return;
    }
    setError(null);
    if (action !== 'set_development') {
      setConfirming(true);
      return;
    }
    try {
      await applyRelease(reason.trim());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível atualizar a versão.');
    }
  }

  async function applyRelease(auditReason: string) {
    const result = await mutation.mutateAsync({ action, version: version.trim(), changelog, reason: auditReason });
    if (!result.ok) throw new Error(result.error);
    setConfirming(false);
    setEditing(false);
    setVersion('');
    setChangelog('');
    setReason('');
  }

  useHideGlobalSearch();
  const [tab, setTab] = useState<'versions' | 'builds'>('versions');

  return (
    <section className="page-stack" aria-labelledby="versions-title">
      <PageHeader
        title="Versões e builds"
        description="Aplicativo TCS · versões publicadas, mudanças em desenvolvimento e builds."
        segments={(
          <Segmented
            label="Seção"
            value={tab}
            onChange={setTab}
            options={[{ value: 'versions', label: 'Versões' }, { value: 'builds', label: 'Builds' }]}
          />
        )}
      />

      {tab === 'versions' && (
        <AsyncBoundary
          loading={query.isLoading}
          error={query.error}
          onRetry={() => void query.refetch()}
          empty={Boolean(query.data && !rows.length)}
          emptyTitle="Sem versões"
          emptyDescription="Cadastre a primeira versão de desenvolvimento."
        >
          {query.data && (
            <>
              <LatestApk info={latestApk} />

              <KpiGrid label="Versões que orientam a operação" className="lg:grid-cols-3">
                <KpiCard
                  label="Em produção"
                  icon={Sym.check_circle}
                  tone="green"
                  value={<span className="font-mono text-[26px]">{settings.published_version || '—'}</span>}
                  foot={(
                    <>
                      <span className="block">Referência em uso pela operação.</span>
                      {totalAdoption > 0 && (
                        <span className="mt-3 flex items-center gap-3 text-foreground">
                          <AdoptionRing percent={adoptionPercent} />
                          <span><strong>{adoptionPercent}%</strong> <span className="text-muted-foreground">dos eventos na versão publicada</span></span>
                        </span>
                      )}
                    </>
                  )}
                />
                <KpiCard
                  label="Mínima suportada"
                  icon={Sym.shield}
                  tone="red"
                  value={<span className="font-mono text-[26px]">{settings.minimum_version || (minimumBuild ? `Build ${minimumBuild}` : '—')}</span>}
                  foot={(
                    <>
                      <span className="block">Piso aceito para permanecer compatível.</span>
                      {belowMinimumCount > 0 && <span className="mt-1 block text-destructive">{belowMinimumCount} {belowMinimumCount === 1 ? 'evento' : 'eventos'} abaixo da mínima.</span>}
                      {can('configuration.publish') && (
                        <Button type="button" variant="tinted" size="sm" className="mt-3" onClick={() => openEditor('set_minimum')}>Definir versão mínima</Button>
                      )}
                    </>
                  )}
                />
                <KpiCard
                  label="Em desenvolvimento"
                  icon={Sym.terminal}
                  tone="indigo"
                  value={<span className="font-mono text-[26px]">{settings.development_version || '—'}</span>}
                  foot={settings.development_version ? 'Próxima entrega em preparação.' : 'Nenhuma versão em preparação.'}
                />
              </KpiGrid>

              <section aria-labelledby="catalog-title">
                <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h2 id="catalog-title" className="text-[17px] font-bold leading-6">Catálogo de versões</h2>
                    <p className="text-[13px] text-muted-foreground">Versões que orientam a operação, com a adoção observada nos eventos recentes.</p>
                  </div>
                  {canPrepare && <Button variant="secondary" onClick={() => openEditor()}><Plus />Nova versão</Button>}
                </div>
                <div className="overflow-hidden rounded-lg bg-card shadow-card">
                <Table style={{ minWidth: 760 }}>
                  <TableHeader>
                    <TableRow>{['Versão', 'Canal', 'Changelog', 'Publicada', 'Adoção'].map((header) => <TableHead key={header} scope="col">{header}</TableHead>)}</TableRow>
                  </TableHeader>
                  <TableBody>
                  {catalog.map((row) => {
                    const channel = channelOf(row, settings);
                    const share = totalAdoption ? row.adoption * 100 / totalAdoption : 0;
                    const entries = parseReleaseNotes(row.changelog);
                    return (
                      <TableRow
                        key={row.version}
                        className="h-[52px] cursor-pointer border-b"
                        onClick={() => setNotesVersion(row)}
                        tabIndex={0}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setNotesVersion(row);
                          }
                        }}
                      >
                        <TableCell className="font-mono font-semibold">{row.version}</TableCell>
                        <TableCell><Badge variant={channel.variant}>{channel.label}</Badge></TableCell>
                        <TableCell>
                          <p className="max-w-[360px] truncate font-medium">{entries[0]?.text ?? '—'}</p>
                          {entries.length > 0 && <p className="mt-0.5 text-xs text-muted-foreground">{changeSummary(entries)}</p>}
                        </TableCell>
                        <TableCell>{row.published_at ? new Date(row.published_at).toLocaleDateString('pt-BR') : '—'}</TableCell>
                        <TableCell>
                          <span className="flex items-center gap-3">
                            <span className="h-1.5 w-28 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                              <span className="block h-full rounded-full bg-success" style={{ width: `${Math.min(100, share)}%` }} />
                            </span>
                            <span className="w-9 text-right text-sm tabular-nums">{share === 0 ? '—' : share < 1 ? '<1%' : `${Math.round(share)}%`}</span>
                          </span>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  </TableBody>
                </Table>
                </div>
              </section>

              {settings.development_version ? (
                <CandidateChanges
                  version={development || fallbackVersion(settings.development_version, 'development')}
                />
              ) : null}
            </>
          )}
        </AsyncBoundary>
      )}

      <div hidden={tab !== 'builds'}>
        <BuildsPanel embedded />
      </div>

      <Dialog open={editing && !confirming} onOpenChange={(open) => !open && closeEditor()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Atualizar catálogo de versões</DialogTitle>
            <DialogDescription>
              A operação preserva o changelog e cria um registro auditável.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="release-action">Operação</Label>
              <select
                id="release-action"
                value={action}
                onChange={(event) => setAction(event.target.value as ReleaseAction)}
                className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/20"
              >
                <option value="set_development">Definir em desenvolvimento</option>
                {can('configuration.publish') && (
                  <>
                    <option value="publish">Publicar versão</option>
                    <option value="set_minimum">Definir versão mínima</option>
                  </>
                )}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="release-version">Versão</Label>
              <Input
                id="release-version"
                value={version}
                onChange={(event) => setVersion(event.target.value)}
                placeholder="2.18.0-rc.3"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="release-changelog">Changelog</Label>
              <Textarea
                id="release-changelog"
                value={changelog}
                onChange={(event) => setChangelog(event.target.value)}
                rows={6}
                placeholder="Uma mudança por linha"
              />
            </div>
            {action === 'set_development' ? (
              <div className="space-y-2">
                <Label htmlFor="release-reason">Justificativa auditada</Label>
                <Textarea
                  id="release-reason"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  rows={3}
                  placeholder="Explique por que esta versão deve entrar em desenvolvimento"
                />
              </div>
            ) : null}
            {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeEditor}>Cancelar</Button>
            <Button disabled={mutation.isPending} onClick={() => void requestConfirmation()}>
              {action === 'set_development' ? 'Salvar desenvolvimento' : 'Continuar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <HighRiskDialog
        open={confirming}
        title="Confirmar alteração de versão"
        description="Publicação e versão mínima exigem permissão de publicação, a sua senha e justificativa auditada."
        confirmLabel="Aplicar versão"
        onClose={() => setConfirming(false)}
        onConfirm={async (reason) => {
          await applyRelease(reason);
        }}
      />

      <Dialog open={Boolean(notesVersion)} onOpenChange={(open) => !open && setNotesVersion(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Notas da versão {notesVersion?.version}</DialogTitle>
            <DialogDescription>
              Mudanças registradas nesta versão.
            </DialogDescription>
          </DialogHeader>
          <ReleaseNotesList changelog={notesVersion?.changelog ?? ''} />
        </DialogContent>
      </Dialog>
      <form
        id="versions-create-form"
        className="hidden"
        onSubmit={(event) => {
          event.preventDefault();
          if (canPrepare) openEditor();
        }}
      />
    </section>
  );
}

function AdoptionRing({ percent }: { percent: number }) {
  const radius = 15;
  const circumference = 2 * Math.PI * radius;
  return (
    <svg width="38" height="38" viewBox="0 0 38 38" className="shrink-0 -rotate-90" role="img" aria-label={`${percent}% na versão publicada`}>
      <circle cx="19" cy="19" r={radius} fill="none" strokeWidth="4" className="stroke-muted" />
      <circle
        cx="19" cy="19" r={radius} fill="none" strokeWidth="4" strokeLinecap="round"
        className="stroke-success"
        strokeDasharray={`${(circumference * percent) / 100} ${circumference}`}
      />
    </svg>
  );
}

/** Canal da versão no catálogo, derivado das três versões do cadastro (produção, mínima e desenvolvimento). */
function channelOf(row: VersionRow, settings: ReleaseCatalog['settings']): { label: string; variant: 'success' | 'warning' | 'destructive' | 'info' | 'secondary' } {
  if (row.version === settings.development_version) return { label: 'Em desenvolvimento', variant: 'info' };
  if (row.version === settings.published_version) return { label: 'Em produção', variant: 'success' };
  if (row.version === settings.minimum_version) return { label: 'Mínima suportada', variant: 'warning' };
  if (settings.minimum_version && compareVersions(row.version, settings.minimum_version) < 0) return { label: 'Abaixo da mínima', variant: 'destructive' };
  return { label: 'Suportada', variant: 'secondary' };
}

function changeSummary(entries: ChangeEntry[]) {
  const count = (kind: ChangeKind) => entries.filter((entry) => entry.kind === kind).length;
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const parts = [
    count('new') && plural(count('new'), 'novidade', 'novidades'),
    count('improvement') && plural(count('improvement'), 'melhoria', 'melhorias'),
    count('fix') && plural(count('fix'), 'correção', 'correções'),
    count('security') && plural(count('security'), 'de segurança', 'de segurança'),
  ].filter(Boolean);
  return parts.join(' · ');
}

function CandidateChanges({ version }: { version: VersionRow }) {
  const entries = parseReleaseNotes(version.changelog);
  return (
    <Card className="shadow-none">
      <CardContent className="p-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-[17px] font-bold">Mudanças em desenvolvimento</h2>
          </div>
          <span className="font-mono text-xs text-muted-foreground">{version.version || '—'}</span>
        </div>
        {entries.length ? (
          <ul className="mt-5 divide-y">
            {entries.map((entry, index) => (
              <li key={`${entry.text}-${index}`} className="grid min-h-14 grid-cols-[92px_minmax(0,1fr)] items-center gap-3 py-3">
                <ChangeBadge kind={entry.kind} />
                <span className="text-sm font-semibold">{entry.text}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-5 flex items-center gap-3 rounded-xl bg-secondary p-4 text-sm text-muted-foreground">
            <GitBranch className="h-4 w-4" aria-hidden="true" />
            Nenhuma mudança registrada para esta versão.
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ChangeBadge({ kind }: { kind: ChangeKind }) {
  const variants = { new: 'info', improvement: 'secondary', fix: 'destructive', security: 'warning' } as const;
  const labels = { new: 'Novo', improvement: 'Melhoria', fix: 'Correção', security: 'Segurança' };
  return <Badge variant={variants[kind]}>{labels[kind]}</Badge>;
}

function fallbackVersion(version: string, status: string): VersionRow {
  return { version, status, changelog: '', published_at: null, updated_at: '', adoption: 0 };
}
