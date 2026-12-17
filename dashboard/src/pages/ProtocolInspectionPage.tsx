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
import { issuanceLabel } from '@/lib/documentIssuance';
import { openPreservedPdf, useInspectionDocuments } from '@/lib/inspectionDocuments';
import { isOtherTechnician, parseInspectionTechnician, type InspectionTechnician } from '@/lib/inspectionTechnician';
import { fetchFormName } from '@/lib/formCodes';
import { InspectionMediaPanel } from '@/components/InspectionMediaPanel';
import { TrashInspectionButton } from '@/components/inspectionTrash/TrashInspectionButton';
import { inspectionMediaLabel, parseInspectionMediaStatus } from '@/lib/inspectionWorkflow';
import { buildAcknowledgementUrl } from '@/lib/documentAcknowledgementLinks';

type TimelineEvent = { kind: string; label: string; detail?: string; occurred_at: string | null };
type InspectionAnswer = { group: string; question: string; answer: string; note: string | null };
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
  technician: InspectionTechnician | null;
  responsibleName: string | null;
  formId: string | null;
  formVersion: number | null;
  synchronized: boolean | null;
  photoCount: number;
  photoPaths: string[];
  mediaStatus: unknown;
  address: string | null;
  canViewSensitive: boolean;
  answers: InspectionAnswer[];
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
        {query.data && <div className="flex w-full items-center gap-2 sm:w-auto"><RiskBadge risk={asRisk(query.data.riskLevel)} /><StatusBadge value={query.data.status} /></div>}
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

  const formName = useQuery({ queryKey: ['inspection-form-name', inspection.formId], enabled: Boolean(inspection.formId), queryFn: () => fetchFormName(inspection.formId!) });
  const documents = useInspectionDocuments(inspection.id);
  const issued = (type: string) => documents.data?.docs.find(doc => doc.document_type === type && !doc.training_mode && doc.status !== 'superseded');
  const laudoVersion = issued('technical_report');
  const reportVersion = issued('report');
  const technicianName = inspection.technician?.name ?? inspection.agentName;
  const otherTechnician = isOtherTechnician(technicianName, inspection.agentName);
  const timeline = inspection.technician?.changedAt ? [...inspection.timeline, {
    kind: 'technician', occurred_at: inspection.technician.changedAt,
    label: 'Técnico dos documentos alterado', detail: [technicianName, inspection.technician.changedByName ? `por ${inspection.technician.changedByName}` : null].filter(Boolean).join(' · '),
  }] : inspection.timeline;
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
                <Info label="Técnico responsável" value={[technicianName ?? 'Não informado', inspection.technician?.role].filter(Boolean).join(' · ')} />
                {otherTechnician && <Info label="Registrada por" value={inspection.agentName ?? 'Não informado'} />}
                <Info label="Solicitante" value={inspection.responsibleName ?? 'Não informado'} />
                <Info label="Órgão" value={inspection.organization ?? inspection.municipality ?? 'Agente individual'} />
                <Info label="Formulário" value={!inspection.formId ? 'Não informado' : formName.isLoading ? 'Carregando…' : `${formName.data ?? 'Formulário personalizado'}${inspection.formVersion ? ` · versão ${inspection.formVersion}` : ''}`} />
                <Info label="Pontuação" value={inspection.score?.toLocaleString('pt-BR') ?? 'Não calculada'} />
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
                <>
                  <dl><Info label="Endereço" value={inspection.address ?? 'Não informado'} /></dl>
                  {inspection.answers.length > 0 && <Answers answers={inspection.answers} />}
                </>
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
              <p className="text-[13px] text-muted-foreground">{mediaDetail ?? `${inspection.photoCount} ${inspection.photoCount === 1 ? 'foto' : 'fotos'}`} · links temporários, não ficam públicos no Console</p>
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
                detail={inspection.documents.laudo ? 'Disponível' : laudoVersion ? `Versão ${laudoVersion.document_version} emitida · abra em “Versões emitidas”` : 'Não gerado'}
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
                detail={reportVersion ? `Versão ${reportVersion.document_version} disponível` : inspection.documents.report ? 'Disponível' : 'Não gerado'}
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
              <IssuedVersions inspectionId={inspection.id} currentTechnician={technicianName} />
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
              {timeline.length ? (
                <ol>
                  {timeline.map((event, index) => (
                    <li key={`${event.kind}-${index}`} className="flex items-start gap-3 border-b border-hairline py-3 last:border-b-0">
                      <span className={cn('mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg text-white', timelineTone(event.kind))} aria-hidden="true"><Sym.doc className="h-4 w-4" /></span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{event.label}</p>
                        {event.detail && <p className="break-words text-xs text-muted-foreground">{event.detail}</p>}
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

function outcomeLabel(outcome: string | undefined): string {
  if (outcome === 'acknowledged') return 'Ciência confirmada';
  if (outcome === 'refused') return 'Recusa registrada';
  if (outcome === 'unable_to_sign') return 'Impossibilidade registrada';
  return 'Ciência pendente';
}

/**
 * Cada geração com conteúdo diferente vira uma versão, com o nome do técnico
 * daquele momento; a ciência fica presa à versão coletada.
 */
function IssuedVersions({ inspectionId, currentTechnician }: { inspectionId: string; currentTechnician: string | null }) {
  const [openError, setOpenError] = useState<string | null>(null);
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
  const query = useInspectionDocuments(inspectionId);

  const docs = query.data?.docs ?? [];
  if (query.isError && !query.data) return <BlockError message="Não foi possível carregar as versões emitidas." onRetry={() => void query.refetch()} busy={query.isFetching} className="p-0 shadow-none sm:p-0" />;
  if (!docs.length) return null;

  return (
    <div className="py-3 text-sm">
      <p className="font-medium">Versões emitidas</p>
      <ul className="mt-2">
        {docs.map(doc => {
          const current = doc.status !== 'superseded';
          const outcome = query.data?.outcomes[doc.id];
          return (
            <li key={doc.id} className="space-y-2 border-b border-hairline py-3 last:border-b-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{doc.document_type === 'technical_report' ? 'Laudo' : 'Relatório'} v{doc.document_version}{doc.training_mode ? ' · treino' : ''}</span>
                <Badge variant={current ? 'success' : 'secondary'}>{current ? 'Atual' : 'Substituída'}</Badge>
                {issuanceLabel(doc) && <Badge variant="secondary">{issuanceLabel(doc)}</Badge>}
              </div>
              <p className="text-xs text-muted-foreground">{formatDate(doc.created_at)} · {outcomeLabel(outcome)}</p>
              <p className="text-xs text-muted-foreground">Técnico no documento: <span className="font-medium text-foreground">{doc.technician?.trim() || 'não informado'}</span></p>
              {current && !doc.training_mode && currentTechnician && isOtherTechnician(currentTechnician, doc.technician) && (
                <p className="text-xs text-warning">O técnico da vistoria agora é {currentTechnician}. Gere uma nova versão para atualizar o documento.</p>
              )}
              {current && (
                <div className="flex flex-wrap gap-2">
                  {doc.storage_path && <Button size="sm" variant="secondary" onClick={() => { setOpenError(null); void openPreservedPdf(doc.storage_path!).then(setOpenError); }}>Abrir PDF</Button>}
                  {doc.status === 'available' && !outcome && !doc.training_mode && (
                    science?.id === doc.id ? <Button asChild size="sm"><a href={science.url} target="_blank" rel="noopener noreferrer">Abrir coleta com morador</a></Button>
                    : <Button size="sm" variant="secondary" disabled={requestingScience !== null} onClick={() => void prepareScience(doc.id)}>{requestingScience === doc.id ? 'Preparando…' : 'Coletar ciência'}</Button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {openError && <p className="mt-3 text-xs text-destructive" role="alert">{openError}</p>}
      {scienceError && <p className="mt-3 text-xs text-destructive" role="alert">{scienceError}</p>}
      <p className="mt-3 text-xs text-muted-foreground">
        Só a versão atual pode ser aberta; as demais ficam como registro.
      </p>
    </div>
  );
}

function Info({ label: name, value }: { label: string; value: string }) {
  return <div className="grid min-h-9 grid-cols-[140px_minmax(0,1fr)] items-center gap-3 border-b border-hairline py-1.5 text-sm"><dt className="text-muted-foreground">{name}</dt><dd className="break-words">{value}</dd></div>;
}

function Answers({ answers }: { answers: InspectionAnswer[] }) {
  const groups = Array.from(new Set(answers.map(item => item.group)));
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer font-medium text-primary">Respostas do formulário ({answers.length})</summary>
      {groups.map(group => (
        <section key={group} className="mt-4">
          {group && <h4 className="text-xs font-semibold text-muted-foreground">{group}</h4>}
          <dl>
            {answers.filter(item => item.group === group).map((item, index) => (
              <div key={index} className="grid gap-x-3 border-b border-hairline py-2 last:border-b-0 sm:grid-cols-2">
                <dt className="text-muted-foreground">{item.question}</dt>
                <dd className="break-words font-medium">{item.answer}{item.note && <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{item.note}</span>}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </details>
  );
}

function normalizeAnswers(value: unknown): InspectionAnswer[] {
  let snapshot = value;
  if (typeof value === 'string') { try { snapshot = JSON.parse(value); } catch { return []; } }
  const items = snapshot && typeof snapshot === 'object' ? (snapshot as { itens?: unknown }).itens : null;
  if (!Array.isArray(items)) return [];
  return items.flatMap((item): InspectionAnswer[] => {
    const row = item && typeof item === 'object' ? item as Record<string, unknown> : {};
    const question = nullableString(row.pergunta);
    const answer = nullableString(row.resposta);
    return question && answer ? [{ group: nullableString(row.grupo) ?? '', question, answer, note: nullableString(row.observacao) }] : [];
  });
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
    technician: parseInspectionTechnician(row.technician),
    responsibleName: nullableString(row.responsible_name ?? row.responsibleName),
    formId: nullableString(row.form_id ?? row.formId),
    formVersion: nullableNumber(row.form_version ?? row.formVersion),
    synchronized: nullableBoolean(row.synchronized),
    photoCount: Math.max(0, Math.trunc(nullableNumber(row.photo_count ?? row.photoCount) ?? 0)),
    photoPaths: Array.isArray(row.photo_urls) ? row.photo_urls.filter((p): p is string => typeof p === 'string' && p.startsWith('fotos:')) : [],
    mediaStatus: row.media_status ?? null,
    address: nullableString(row.address),
    canViewSensitive: row.can_view_sensitive === true || row.canViewSensitive === true,
    answers: normalizeAnswers(row.risk_snapshot),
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

