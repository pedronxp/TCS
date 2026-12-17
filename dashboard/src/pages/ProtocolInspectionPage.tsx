import { SignedFileLink } from '@/components/domain/SignedFileLink';
import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, ExternalLink, Eye, Lock, Pencil, ShieldAlert } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BlockError } from '@/components/domain/QueryBlock';
import { Sym } from '@/components/icons/TcsSymbols';
import { ActionMenu, type ActionMenuItem } from '@/components/ui/ActionMenu';
import { cn } from '@/lib/utils';
import { ToolbarActions, useHideGlobalSearch, useToolbarCrumb } from '@/components/layout/Toolbar';
import { AsyncBoundary } from '@/components/states/AsyncBoundary';
import { Badge } from '@/components/ui/Badge';
import { RiskBadge, StatusBadge } from '@/components/domain/Badges';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { supabase } from '@/lib/supabase';
import { ISSUANCE_COLUMNS, issuanceLabel, type IssuanceRow } from '@/lib/documentIssuance';
import { InspectionMediaPanel } from '@/components/InspectionMediaPanel';
import { TrashInspectionButton } from '@/components/inspectionTrash/TrashInspectionButton';
import { inspectionMediaLabel, parseInspectionMediaStatus } from '@/lib/inspectionWorkflow';
import { buildAcknowledgementUrl } from '@/lib/documentAcknowledgementLinks';

type TimelineEvent = { kind: string; label: string; detail?: string; occurred_at: string | null };
type InspectionDetail = {
  id: string;
  protocol: string;
  status: string;
  riskLevel: string | null;
  score: number | null;
  occurredAt: string | null;
  organization: string | null;
  municipality: string | null;
  agentName: string | null;
  responsibleName: string | null;
  formId: string | null;
  formVersion: number | null;
  synchronized: boolean | null;
  photoCount: number;
  photoPaths: string[];
  mediaStatus: unknown;
  address: string | null;
  canViewSensitive: boolean;
  answers: unknown;
  documents: { laudo: boolean; report: boolean; term: boolean };
  timeline: TimelineEvent[];
};

type ResourceKind = 'laudo' | 'photo';
type AuthorizedResource = { url: string; filename: string };
type ResourceResult = { kind: ResourceKind; mode: 'view' | 'download'; resources: AuthorizedResource[] };

export function ProtocolInspectionPage() {
  const { inspectionId } = useParams();
  const navigateToList = useNavigate();
  const query = useQuery({
    queryKey: ['protocol-inspection', inspectionId],
    enabled: Boolean(inspectionId),
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: Error | null }>)('get_internal_protocol_inspection', { p_inspection_id: inspectionId });
      const inspection = normalizeInspectionDetail(data);
      if (error || !inspection) throw new Error(error?.message ?? 'vistoria_indisponivel');
      return inspection;
    },
  });

  useToolbarCrumb(query.data?.protocol ?? 'Vistoria');
  useHideGlobalSearch();

  return (
    <div className="page-stack mx-auto max-w-[1180px]">
      <ToolbarActions>
        {query.data && <Button asChild><Link to={`/app/protocolos/${query.data.id}/relatorio`}><Pencil aria-hidden="true" />Gerar ou editar</Link></Button>}
        {query.data && <TrashInspectionButton inspectionId={query.data.id} protocol={query.data.protocol} onTrashed={() => navigateToList('/app/protocolos')} />}
      </ToolbarActions>

      <header className="flex flex-wrap items-center gap-4">
        {query.data ? (
          <span className={cn('grid h-14 w-14 shrink-0 place-items-center rounded-xl text-lg font-bold text-white', riskTile(asRisk(query.data.riskLevel)))} aria-hidden="true">{asRisk(query.data.riskLevel) ?? '—'}</span>
        ) : null}
        <div className="min-w-0 flex-1">
          {query.data ? (
            <h1 className="font-mono text-[28px] font-bold leading-[34px] tracking-[-0.01em]">{query.data.protocol}</h1>
          ) : <h1 className="text-[28px] font-bold leading-[34px] tracking-[-0.01em]">Investigação da vistoria</h1>}
          <p className="mt-1 text-[15px] text-muted-foreground">{query.data
            ? [query.data.organization ?? query.data.municipality ?? 'Agente individual', query.data.agentName ? `registrada por ${query.data.agentName}` : null, query.data.occurredAt ? `em ${formatDate(query.data.occurredAt)}` : null].filter(Boolean).join(' · ')
            : 'Linha do tempo, evidências operacionais e resultado da vistoria em uma única consulta auditada.'}</p>
        </div>
        {query.data && <div className="flex items-center gap-2"><RiskBadge risk={asRisk(query.data.riskLevel)} /><StatusBadge value={query.data.status} /></div>}
      </header>

      <AsyncBoundary loading={query.isLoading} error={query.error} onRetry={() => void query.refetch()} loadingLabel="Carregando a vistoria…">
        {query.data ? <InspectionWorkspace inspection={query.data} onUpdated={() => void query.refetch()} /> : null}
      </AsyncBoundary>
    </div>
  );
}

function InspectionWorkspace({ inspection, onUpdated }: { inspection: InspectionDetail; onUpdated: () => void }) {
  const navigate = useNavigate();
  const [resource, setResource] = useState<ResourceResult | null>(null);
  const [requesting, setRequesting] = useState<string | null>(null);
  const [resourceError, setResourceError] = useState<string | null>(null);

  async function authorizeResource(kind: ResourceKind, mode: 'view' | 'download' = 'view') {
    if (requesting) return;
    setRequesting(`${kind}:${mode}`);
    setResource(null);
    setResourceError(null);
    try {
      const { data, error } = await supabase.functions.invoke('internal-protocol-resource', {
        body: { inspection_id: inspection.id, kind, mode },
      });
      const resources = parseAuthorizedResources(data, kind, mode);
      if (error || !resources) throw new Error('resource_not_authorized');
      setResource({ kind, mode, resources });
    } catch {
      setResourceError('Não foi possível autorizar este arquivo. Verifique o acesso sensível e tente novamente.');
    } finally {
      setRequesting(null);
    }
  }

  const media = parseInspectionMediaStatus(inspection.mediaStatus, inspection.photoCount);
  // A quantidade esperada só entra quando existe; sem ela, o total já está na primeira parte.
  const mediaDetail = media.expected_count === null ? null : inspectionMediaLabel(media);
  const authorizedLaudo = resource?.kind === 'laudo' ? resource.resources[0] : null;
  const authorizedPhotos = resource?.kind === 'photo' ? resource.resources : [];
  return (
    <>
      <section className="grid items-start gap-5 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="space-y-5">
          <Card className="shadow-card">
            <CardHeader><CardTitle className="text-[17px]">Resumo da vistoria</CardTitle></CardHeader>
            <CardContent>
              <dl>
                <Info label="Data da vistoria" value={formatDate(inspection.occurredAt)} />
                <Info label="Responsável" value={inspection.responsibleName ?? inspection.agentName ?? 'Não informado'} />
                <Info label="Origem" value={inspection.organization ?? inspection.municipality ?? 'Agente individual'} />
                <Info label="Formulário" value={inspection.formId ? `${inspection.formId}${inspection.formVersion ? ` · v${inspection.formVersion}` : ''}` : 'Não informado'} />
                <Info label="Pontuação" value={inspection.score?.toLocaleString('pt-BR') ?? 'Não calculada'} />
                <Info label="Sincronização" value="Dados recebidos" />
              </dl>
            </CardContent>
          </Card>

          <Card className="shadow-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-[17px]">
                {!inspection.canViewSensitive && <Lock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
                {inspection.canViewSensitive ? 'Dados da execução' : 'Dados pessoais protegidos'}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {inspection.canViewSensitive ? (
                <dl><Info label="Endereço" value={inspection.address ?? 'Não informado'} /></dl>
              ) : (
                <div className="flex items-center gap-3 rounded-lg bg-secondary p-4 text-sm text-muted-foreground">
                  <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <p>O endereço e as respostas só são exibidos com acesso sensível à organização ou à conta vinculada.</p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="shadow-card">
            <CardHeader>
              <CardTitle className="text-[17px]">Fotos registradas</CardTitle>
              <p className="text-[13px] text-muted-foreground">{inspection.photoCount} {inspection.photoCount === 1 ? 'foto' : 'fotos'}{mediaDetail ? ` · ${mediaDetail}` : ''} · links temporários, não ficam públicos no Console</p>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {inspection.photoCount > 0 && <Button size="sm" variant="secondary" onClick={() => void authorizeResource('photo')} disabled={requesting !== null}><Eye aria-hidden="true" />{requesting === 'photo:view' ? 'Abrindo…' : 'Visualizar fotos'}</Button>}
                <Button asChild size="sm" variant="ghost"><Link to={`/app/protocolos/${inspection.id}/fotos`}>Área das fotos<ExternalLink aria-hidden="true" /></Link></Button>
              </div>
              {inspection.canViewSensitive && <InspectionMediaPanel inspectionId={inspection.id} mediaStatus={inspection.mediaStatus} photoPaths={inspection.photoPaths} onUpdated={onUpdated} />}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-5">
          <Card className="shadow-card">
            <CardHeader>
              <CardTitle className="text-[17px]">Evidências geradas</CardTitle>
              <p className="text-[13px] text-muted-foreground">Documentos oficiais desta vistoria</p>
            </CardHeader>
            <CardContent>
              <EvidenceRow
                tone="bg-primary"
                label="Laudo"
                detail={inspection.documents.laudo ? 'Disponível' : 'Não gerado'}
                action={<Button size="sm" variant="secondary" onClick={() => void authorizeResource('laudo')} disabled={!inspection.documents.laudo || requesting !== null}>{requesting === 'laudo:view' ? 'Autorizando…' : 'Ver'}</Button>}
                menuLabel="Mais ações do laudo"
                menu={[
                  { label: requesting === 'laudo:download' ? 'Autorizando…' : 'Baixar', icon: Download, disabled: !inspection.documents.laudo || requesting !== null, onSelect: () => void authorizeResource('laudo', 'download') },
                  { label: 'Área do laudo', icon: ExternalLink, onSelect: () => navigate(`/app/protocolos/${inspection.id}/laudo`) },
                ]}
              />
              <EvidenceRow
                tone="bg-success"
                label="Relatório"
                detail={inspection.documents.report ? 'Disponível · edite a observação e gere o PDF pela área web' : 'Não gerado · edite a observação e gere o PDF pela área web'}
                action={<Button asChild size="sm" variant="secondary"><Link to={`/app/protocolos/${inspection.id}/relatorio`}>Abrir relatório</Link></Button>}
                menuLabel="Mais ações do relatório"
                menu={[{ label: 'Gerar ou editar', icon: ExternalLink, onSelect: () => navigate(`/app/protocolos/${inspection.id}/relatorio`) }]}
              />
              <EvidenceRow
                tone="bg-muted-foreground"
                label="Termo"
                detail={inspection.documents.term ? 'Disponível' : 'Ainda não gerado · depende da classificação'}
                action={<Button asChild size="sm" variant="tinted"><Link to={`/app/protocolos/${inspection.id}/termo`}>Gerar Termo</Link></Button>}
              />
              <LaudoVersions inspectionId={inspection.id} />
              {authorizedLaudo && <div className="mt-3 rounded-lg border border-success/30 bg-success-soft/30 p-3 text-sm" role="status"><p>Link temporário autorizado. Ele expira em breve para proteger o documento.</p><Button asChild size="sm" className="mt-3">{resource?.mode === 'download' ? <a href={authorizedLaudo.url} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />Baixar laudo autorizado</a> : <SignedFileLink href={authorizedLaudo.url}><ExternalLink aria-hidden="true" />Abrir laudo autorizado</SignedFileLink>}</Button></div>}
              {resourceError && <p className="mt-3 text-sm text-destructive" role="alert">{resourceError}</p>}
            </CardContent>
          </Card>

          <Card className="shadow-card">
            <CardHeader>
              <CardTitle className="text-[17px]">Tudo que aconteceu</CardTitle>
              <p className="text-[13px] text-muted-foreground">Consulta auditada</p>
            </CardHeader>
            <CardContent>
              {inspection.timeline.length ? (
                <ol>
                  {inspection.timeline.map((event, index) => (
                    <li key={`${event.kind}-${index}`} className="flex items-start gap-3 border-b border-hairline py-3 last:border-b-0">
                      <span className={cn('mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg text-white', timelineTone(event.kind))} aria-hidden="true"><Sym.doc className="h-4 w-4" /></span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{event.label}</p>
                        {event.detail && <p className="truncate font-mono text-xs text-muted-foreground">{event.detail}</p>}
                      </div>
                      <time className="shrink-0 text-xs text-muted-foreground">{shortDateTime(event.occurred_at)}</time>
                    </li>
                  ))}
                </ol>
              ) : <p className="text-sm text-muted-foreground">Não há eventos com data para compor a linha do tempo.</p>}
            </CardContent>
          </Card>
        </div>
      </section>
      <Dialog open={authorizedPhotos.length > 0} onOpenChange={(open) => { if (!open) setResource(null); }}>
        <DialogContent className="max-w-5xl">
          <DialogHeader>
            <DialogTitle>Fotos registradas</DialogTitle>
            <DialogDescription>As imagens são acessadas por links temporários e não ficam expostas no histórico público.</DialogDescription>
          </DialogHeader>
          <div className="grid max-h-[65vh] gap-3 overflow-y-auto sm:grid-cols-2">
            {authorizedPhotos.map((photo, index) => <SignedFileLink key={photo.url} href={photo.url} className="overflow-hidden rounded-lg border bg-muted focus:outline-none focus:ring-2 focus:ring-ring"><img src={photo.url} alt={`Foto registrada ${index + 1}`} className="h-56 w-full object-cover" /><span className="flex items-center justify-between gap-2 p-3 text-sm font-medium">Foto {index + 1}<ExternalLink className="h-4 w-4" aria-hidden="true" /></span></SignedFileLink>)}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function EvidenceRow({ tone, label: name, detail, action, menu, menuLabel }: { tone: string; label: string; detail: string; action: ReactNode; menu?: ActionMenuItem[]; menuLabel?: string }) {
  return (
    <div className="flex items-center gap-3 border-b border-hairline py-3 text-sm last:border-b-0">
      <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-lg text-white', tone)} aria-hidden="true"><Sym.doc className="h-5 w-5" /></span>
      <div className="min-w-0 flex-1">
        <p className="font-medium">{name}</p>
        <p className="text-xs text-muted-foreground">{detail}</p>
      </div>
      {action}
      {menu && menuLabel && <ActionMenu label={menuLabel} items={menu} />}
    </div>
  );
}

type LaudoVersionRow = IssuanceRow & {
  id: string;
  document_type: string;
  document_version: number;
  status: string;
  training_mode: boolean | null;
  created_at: string | null;
};

function outcomeLabel(outcome: string | undefined): string {
  if (outcome === 'acknowledged') return 'Ciência confirmada';
  if (outcome === 'refused') return 'Recusa registrada';
  if (outcome === 'unable_to_sign') return 'Impossibilidade registrada';
  return 'Ciência pendente';
}

/**
 * Histórico de versões do laudo (F-preview set/2026): cada geração com
 * conteúdo diferente vira uma versão; a ciência fica presa à versão coletada.
 */
function LaudoVersions({ inspectionId }: { inspectionId: string }) {
  const [science, setScience] = useState<{ id: string; url: string } | null>(null);
  const [requestingScience, setRequestingScience] = useState<string | null>(null);
  const [scienceError, setScienceError] = useState<string | null>(null);
  async function prepareScience(id: string) {
    if (requestingScience) return;
    setRequestingScience(id); setScienceError(null);
    try {
      const { data, error } = await (supabase.rpc as (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: Error | null }>)('create_document_acknowledgement_link', { p_document_id: id, p_expires_in_hours: 24 });
      const row = Array.isArray(data) ? data[0] : data;
      if (error || !row || typeof row.token !== 'string') throw error ?? new Error('science_not_available');
      setScience({ id, url: buildAcknowledgementUrl(row.token, window.location.origin) });
    } catch { setScienceError('Não foi possível preparar a coleta. Confira se esta versão ainda está disponível e não recebeu ciência.'); }
    finally { setRequestingScience(null); }
  }
  const query = useQuery({
    queryKey: ['protocol-laudo-versions', inspectionId],
    enabled: Boolean(inspectionId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('generated_documents')
        .select(`id, document_type, document_version, status, training_mode, created_at, ${ISSUANCE_COLUMNS}`)
        .eq('vistoria_id', inspectionId)
        .in('document_type', ['report', 'technical_report'])
        .order('document_version', { ascending: false });
      if (error) throw error;
      const docs = (data ?? []) as unknown as LaudoVersionRow[];
      if (!docs.length) return { docs, outcomes: {} as Record<string, string> };

      const { data: events, error: eventsError } = await supabase
        .from('document_acknowledgement_events')
        .select('document_id, outcome, recorded_at_server')
        .in('document_id', docs.map(doc => doc.id))
        .order('recorded_at_server', { ascending: false });
      // Sem os registros de ciência, "pendente" seria afirmação falsa.
      if (eventsError) throw eventsError;
      const outcomes: Record<string, string> = {};
      for (const event of (events ?? []) as { document_id: string; outcome: string }[]) {
        if (!outcomes[event.document_id]) outcomes[event.document_id] = event.outcome;
      }
      return { docs, outcomes };
    },
  });

  const docs = query.data?.docs ?? [];
  if (query.isError && !query.data) return <BlockError message="Não foi possível carregar as versões do laudo." onRetry={() => void query.refetch()} busy={query.isFetching} className="p-0 shadow-none sm:p-0" />;
  if (!docs.length) return null;

  return (
    <div className="py-3 text-sm">
      <p className="font-medium">Versões do laudo</p>
      <ul className="mt-3 space-y-2">
        {docs.map(doc => (
          <li key={doc.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono font-semibold">v{doc.document_version}{doc.training_mode ? ' · treino' : ''}</span>
            {issuanceLabel(doc) && <Badge variant="secondary">{issuanceLabel(doc)}</Badge>}
            <span className="text-muted-foreground">{formatDate(doc.created_at)}</span>
            <Badge variant={doc.status === 'superseded' ? 'secondary' : 'success'}>
              {doc.status === 'superseded' ? 'Substituída' : 'Atual'}
            </Badge>
            <span className="text-muted-foreground">{outcomeLabel(query.data?.outcomes[doc.id])}</span>
            {doc.status === 'available' && !query.data?.outcomes[doc.id] && !doc.training_mode && (
              science?.id === doc.id ? <Button asChild size="sm"><a href={science.url} target="_blank" rel="noopener noreferrer">Abrir coleta com morador</a></Button>
              : <Button size="sm" variant="secondary" disabled={requestingScience !== null} onClick={() => void prepareScience(doc.id)}>{requestingScience === doc.id ? 'Preparando…' : 'Coletar ciência'}</Button>
            )}
          </li>
        ))}
      </ul>
      {scienceError && <p className="mt-3 text-xs text-destructive" role="alert">{scienceError}</p>}
      <p className="mt-3 text-xs text-muted-foreground">
        Apenas a versão atual abre/compartilha; as demais ficam como registro de auditoria.
      </p>
    </div>
  );
}

function Info({ label: name, value }: { label: string; value: string }) {
  return <div className="grid h-9 grid-cols-[120px_minmax(0,1fr)] items-center gap-3 border-b border-hairline text-sm"><dt className="text-muted-foreground">{name}</dt><dd className="truncate">{value}</dd></div>;
}

function timelineTone(kind: string) {
  if (/laudo|document|report/i.test(kind)) return 'bg-primary';
  if (/sync|sincron/i.test(kind)) return 'bg-success';
  if (/ack|ciencia|science/i.test(kind)) return 'bg-info';
  return 'bg-muted-foreground';
}

function shortDateTime(value: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return `${new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' }).format(date)} ${new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(date)}`;
}

function riskTile(risk: 'R1' | 'R2' | 'R3' | 'R4' | null) {
  return { R1: 'bg-risk-r1', R2: 'bg-risk-r2', R3: 'bg-risk-r3', R4: 'bg-risk-r4' }[risk ?? 'R1'] ?? 'bg-muted-foreground';
}

function normalizeInspectionDetail(value: unknown): InspectionDetail | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== 'string' || typeof row.protocol !== 'string' || typeof row.status !== 'string') return null;
  const documents = row.documents && typeof row.documents === 'object' && !Array.isArray(row.documents) ? row.documents as Record<string, unknown> : null;
  if (!documents || !Array.isArray(row.timeline)) return null;
  return {
    id: row.id,
    protocol: row.protocol,
    status: row.status,
    riskLevel: nullableString(row.risk_level ?? row.riskLevel),
    score: nullableNumber(row.score),
    occurredAt: nullableString(row.occurred_at ?? row.occurredAt),
    organization: nullableString(row.organization),
    municipality: nullableString(row.municipality),
    agentName: nullableString(row.agent_name ?? row.agentName),
    responsibleName: nullableString(row.responsible_name ?? row.responsibleName),
    formId: nullableString(row.form_id ?? row.formId),
    formVersion: nullableNumber(row.form_version ?? row.formVersion),
    synchronized: nullableBoolean(row.synchronized),
    photoCount: Math.max(0, Math.trunc(nullableNumber(row.photo_count ?? row.photoCount) ?? 0)),
    photoPaths: Array.isArray(row.photo_urls) ? row.photo_urls.filter((p): p is string => typeof p === 'string' && p.startsWith('fotos:')) : [],
    mediaStatus: row.media_status ?? null,
    address: nullableString(row.address),
    canViewSensitive: row.can_view_sensitive === true || row.canViewSensitive === true,
    answers: row.answers ?? null,
    documents: { laudo: documents.laudo === true, report: documents.report === true, term: documents.term === true },
    timeline: row.timeline.map(normalizeTimelineEvent).filter((event): event is TimelineEvent => event !== null),
  };
}

function normalizeTimelineEvent(value: unknown): TimelineEvent | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (typeof row.kind !== 'string' || typeof row.label !== 'string') return null;
  return { kind: row.kind, label: row.label, detail: nullableString(row.detail) ?? undefined, occurred_at: nullableString(row.occurred_at) };
}

function asRisk(value: string | null): 'R1' | 'R2' | 'R3' | 'R4' | null {
  const upper = value?.toUpperCase();
  return upper === 'R1' || upper === 'R2' || upper === 'R3' || upper === 'R4' ? upper : null;
}

function nullableString(value: unknown): string | null { return typeof value === 'string' ? value : null; }
function nullableNumber(value: unknown): number | null { return typeof value === 'number' && Number.isFinite(value) ? value : null; }
function nullableBoolean(value: unknown): boolean | null { return typeof value === 'boolean' ? value : null; }

function parseAuthorizedResources(value: unknown, expectedKind: ResourceKind, expectedMode: 'view' | 'download'): AuthorizedResource[] | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const payload = value as Record<string, unknown>;
  if (payload.ok !== true || payload.kind !== expectedKind || payload.disposition !== expectedMode || !Array.isArray(payload.resources)) return null;
  const resources = payload.resources.flatMap((item): AuthorizedResource[] => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    const row = item as Record<string, unknown>;
    if (typeof row.url !== 'string') return [];
    try {
      const url = new URL(row.url);
      return url.protocol === 'https:' ? [{ url: url.toString(), filename: typeof row.filename === 'string' ? row.filename : 'arquivo' }] : [];
    } catch { return []; }
  });
  return resources.length ? resources : null;
}

function formatDate(value: string | null) {
  if (!value) return 'Data não informada';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Data não informada' : date.toLocaleString('pt-BR');
}

