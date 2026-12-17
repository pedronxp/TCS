import { SignedFileLink } from '@/components/domain/SignedFileLink';
import { useState, type ReactNode } from 'react';
import { ToolbarActions, useToolbarCrumb } from '@/components/layout/Toolbar';
import { useQuery } from '@tanstack/react-query';
import { CalendarPlus, ChevronLeft, Copy, Download, Eye, FileText, MapPin } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { ActionMenu, type ActionMenuItem } from '@/components/ui/ActionMenu';
import { Skeleton } from '@/components/ui/Skeleton';
import { usePortalAuth } from '@/contexts/PortalAuthContext';
import { portalHome } from '@/lib/portal';
import { supabase } from '@/lib/supabase';
import { useAsyncTimeout } from '@/pages/portal/useAsyncTimeout';
import { useInspectionDocument } from '@/pages/portal/useInspectionDocument';
import { PortalState, RetryButton, RiskTag, SectionCard, StatusPill } from '@/pages/portal/PortalParts';
import { RISK_LABELS, formularioLabel, longDateTime, normalizeRisk, officialProtocol } from '@/pages/portal/portalPresentation';
import { QE_STATUS_LABEL, fetchInspectionContext, type InspectionContext } from '@/pages/portal/portalInspectionReads';

interface InspectionDetail {
  id: string;
  protocol: string;
  status: string;
  risk_level: string | null;
  score: number | null;
  occurred_at: string | null;
  address: string | null;
  municipality: string | null;
  agent_name: string | null;
  /** Técnico que sai nos documentos, quando não é quem registrou. */
  technician_name?: string | null;
  latitude: number | null;
  longitude: number | null;
  document_available: boolean;
}

export function PortalInspectionPage() {
  const { inspectionId } = useParams();
  const [searchParams] = useSearchParams();
  const { access } = usePortalAuth();
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);
  const doc = useInspectionDocument();
  const query = useQuery({
    queryKey: ['portal', 'inspection', inspectionId, access?.userId, access?.accountKind, access?.organizationId, access?.role],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('portal_get_inspection', { p_inspection_id: inspectionId ?? '' });
      if (error || !isInspectionDetail(data)) throw new Error(error?.message ?? 'inspection_not_found');
      return data;
    },
    enabled: Boolean(inspectionId && access),
  });
  // Bairro, CEP, formulário e revisão de QE: leitura direta pela RLS do portal; sem ela, a página segue com o RPC.
  const contextQuery = useQuery({
    queryKey: ['portal', 'inspection-context', inspectionId, access?.userId, access?.organizationId ?? null],
    queryFn: () => fetchInspectionContext(inspectionId ?? ''),
    enabled: Boolean(inspectionId && access && query.data),
  });
  const timedOut = useAsyncTimeout(query.isLoading);
  useToolbarCrumb(query.data ? officialProtocol(query.data.protocol) : null);
  if (!access) return null;
  const root = portalHome(access.accountKind);
  const returnDestination = safeReturnDestination(searchParams.get('returnTo'), root);

  if (query.isLoading && !timedOut) return <InspectionSkeleton />;
  if (query.isError || timedOut || !query.data) {
    return (
      <div className="rounded-xl border border-border bg-card">
        <PortalState
          kind="error"
          headingLevel={1}
          title="Vistoria indisponível"
          description="O registro pode não existir ou estar fora do seu escopo autorizado."
          action={(
            <>
              <RetryButton onRetry={() => void query.refetch()} />
              <Button asChild><Link to={returnDestination.path}>{returnDestination.label}</Link></Button>
            </>
          )}
        />
      </div>
    );
  }
  const inspection = query.data;
  const canReadDocument = access.permissions.includes('document.read');
  const canSchedule = access.creationAllowed && access.permissions.includes('appointment.read');
  const protocol = officialProtocol(inspection.protocol);
  const risk = normalizeRisk(inspection.risk_level);
  const located = inspection.latitude !== null && inspection.longitude !== null;
  const mapLink = `${root}/mapa?busca=${encodeURIComponent(protocol)}`;
  const authorized = doc.authorizedDocument && doc.authorizedDocument.inspectionId === inspectionId ? doc.authorizedDocument : null;
  const extra: InspectionContext | null = contextQuery.data && typeof contextQuery.data === 'object' && 'review' in contextQuery.data ? contextQuery.data : null;
  const review = extra?.review ?? null;
  const formulario = extra?.formularioId ? formularioLabel(extra.formularioId) : null;
  const place = [extra?.neighborhood, inspection.municipality].filter(Boolean).join(', ');
  const context = [formulario, place, inspection.technician_name ?? inspection.agent_name, longDateTime(inspection.occurred_at, '')].filter(Boolean).join(' · ');

  async function copyProtocol() {
    try {
      await navigator.clipboard.writeText(protocol);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  const menuItems: ActionMenuItem[] = [
    { label: 'Copiar protocolo', icon: Copy, onSelect: () => void copyProtocol() },
    ...(located ? [{ label: 'Abrir no mapa', icon: MapPin, onSelect: () => navigate(mapLink) }] : []),
    ...(canSchedule ? [{ label: 'Agendar retorno técnico', icon: CalendarPlus, onSelect: () => navigate(`${root}/agenda?novo=1`) }] : []),
  ];

  return (
    <div className="page-stack">
      <header className="flex flex-col gap-3">
        <Button asChild variant="ghost" size="sm" className="-ml-2 text-primary lg:hidden"><Link to={returnDestination.path}><ChevronLeft aria-hidden="true" />{returnDestination.label}</Link></Button>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            {inspection.address ? (
              <>
                <p className="font-mono text-xs text-muted-foreground">{protocol}</p>
                <h1 className="mt-0.5 text-[28px] font-bold leading-[34px] tracking-[-0.01em]">{inspection.address}</h1>
              </>
            ) : (
              <h1 className="text-[28px] font-bold leading-[34px] tracking-[-0.01em]">{protocol}</h1>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              {risk && <RiskTag risk={risk} />}
              {review ? <StatusPill value={review.status === 'pendente' ? 'em_revisao' : review.status} label={QE_STATUS_LABEL[review.status]} /> : <StatusPill value={inspection.status} />}
              {context && <span>{context}</span>}
            </div>
          </div>
          <ToolbarActions>
            {canReadDocument && inspection.document_available && (
              <Button onClick={() => void doc.openDocument(inspectionId, 'view')} disabled={doc.documentMode !== null}><Eye aria-hidden="true" />{doc.documentMode === 'view' ? 'Autorizando…' : 'Visualizar laudo'}</Button>
            )}
            <ActionMenu label="Mais ações" items={menuItems} className="h-[30px] w-[30px] bg-fill/[0.12] max-lg:h-11 max-lg:w-11" />
          </ToolbarActions>
        </div>
        <p className="sr-only" role="status">{copied ? 'Protocolo copiado.' : ''}</p>
      </header>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <SectionCard title="Resumo técnico" subtitle="Dados registrados na vistoria" titleId="summary-title" bodyClassName="px-4 pb-4 sm:px-5">
            <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              <Info label="Risco">{risk ? <RiskTag risk={risk} /> : 'Não classificado'}</Info>
              <Info label="Pontuação">{inspection.score?.toLocaleString('pt-BR') ?? '—'}</Info>
              <Info label="Técnico responsável">{inspection.technician_name ?? inspection.agent_name ?? 'Não informado'}</Info>
              <Info label="Município">{inspection.municipality ?? 'Não informado'}</Info>
              {formulario && <Info label="Formulário">{extra?.formularioVersion ? `${formulario} v${extra.formularioVersion}` : formulario}</Info>}
              <Info label="Data">{longDateTime(inspection.occurred_at)}</Info>
              {review && <Info label="Revisão QE">{review.reviewer ?? QE_STATUS_LABEL[review.status]}</Info>}
            </dl>
          </SectionCard>

          <SectionCard title="Laudo" subtitle={inspection.document_available ? 'Laudo técnico de vistoria · PDF' : undefined} titleId="report-title" bodyClassName="px-4 pb-4 sm:px-5">
            {!canReadDocument ? (
              <p className="text-sm leading-6 text-muted-foreground">Seu perfil pode consultar a vistoria, mas não possui permissão para acessar o laudo.</p>
            ) : inspection.document_available ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-destructive-soft text-destructive"><FileText className="h-5 w-5" aria-hidden="true" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">Laudo técnico de vistoria</p>
                    <p className="text-xs text-muted-foreground">Disponível por link temporário</p>
                  </div>
                  <Button variant="outline" size="sm" className="w-full sm:w-auto" onClick={() => void doc.openDocument(inspectionId, 'download')} disabled={doc.documentMode !== null}><Download aria-hidden="true" />{doc.documentMode === 'download' ? 'Autorizando…' : 'Baixar arquivo'}</Button>
                </div>
                {authorized && (
                  <div className="rounded-md border border-success/30 bg-success-soft p-3" role="status">
                    <p className="text-sm">Link temporário autorizado. Abra-o em uma nova aba para manter esta vistoria disponível.</p>
                    <Button asChild className="mt-3" size="sm">
                      {authorized.mode === 'download'
                        ? <a href={authorized.url} target="_blank" rel="noopener noreferrer">Baixar arquivo autorizado</a>
                        : <SignedFileLink href={authorized.url}>Abrir laudo autorizado</SignedFileLink>}
                    </Button>
                  </div>
                )}
                <p className="text-xs leading-5 text-muted-foreground">O laudo abre por link temporário e auditável. Cada acesso fica registrado no histórico desta vistoria.</p>
              </div>
            ) : <p className="text-sm leading-6 text-muted-foreground">O laudo ainda não foi disponibilizado para esta vistoria.</p>}
            {doc.documentError && <p className="mt-3 text-sm text-destructive" role="alert">{doc.documentError}</p>}
          </SectionCard>
        </div>

        <aside className="space-y-4" aria-label="Localização da vistoria">
          <SectionCard
            title="Localização"
            titleId="location-title"
            action={located ? <Button asChild variant="ghost" size="sm" className="min-h-11 text-primary"><Link to={mapLink}>Ver no mapa</Link></Button> : undefined}
            bodyClassName="px-4 pb-4 sm:px-5"
          >
            <p className="flex items-start gap-2 text-sm"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />{[inspection.address ?? 'Endereço não informado', extra?.neighborhood].filter(Boolean).join(' · ')}</p>
            {(inspection.municipality || extra?.postalCode) && <p className="ml-6 mt-1 text-sm text-muted-foreground">{[inspection.municipality, extra?.postalCode].filter(Boolean).join(' · ')}</p>}
            {located
              ? <p className="ml-6 mt-1 text-xs tabular-nums text-muted-foreground">{inspection.latitude!.toFixed(6)}, {inspection.longitude!.toFixed(6)}</p>
              : <p className="ml-6 mt-1 text-xs text-muted-foreground">Sem coordenadas: o aparelho não registrou GPS nesta vistoria.</p>}
          </SectionCard>
          <SectionCard title="Linha do tempo" titleId="timeline-title" bodyClassName="px-4 pb-4 sm:px-5">
            <ol className="space-y-3">
              <TimelineStep done title="Vistoria registrada" detail={[longDateTime(inspection.occurred_at, ''), inspection.agent_name].filter(Boolean).join(' · ') || 'Data não informada'} />
              {review && (
                <TimelineStep
                  done={review.status !== 'pendente'}
                  title={review.cycle > 1 ? `Revisão de qualidade · ciclo ${review.cycle}` : 'Revisão de qualidade'}
                  detail={[review.reviewer, review.status === 'pendente' ? 'em andamento' : QE_STATUS_LABEL[review.status].toLocaleLowerCase('pt-BR'), longDateTime(review.answeredAt ?? review.queuedAt, '')].filter(Boolean).join(' · ')}
                />
              )}
              <TimelineStep done={inspection.document_available} title="Laudo" detail={inspection.document_available ? 'Disponível' : 'Ainda não emitido'} />
            </ol>
          </SectionCard>
          {risk && (
            <p className="px-1 text-xs leading-5 text-muted-foreground">Risco {risk} · {RISK_LABELS[risk]}, conforme a escala R1–R4 do formulário.</p>
          )}
        </aside>
      </div>
    </div>
  );
}

function TimelineStep({ done, title, detail }: { done: boolean; title: string; detail: string }) {
  return (
    <li className="flex gap-3">
      <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${done ? 'bg-success' : 'border-2 border-muted-foreground bg-card'}`} aria-hidden="true" />
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-xs text-muted-foreground">{detail}</span>
        <span className="sr-only">{done ? 'Concluído' : 'Pendente'}</span>
      </span>
    </li>
  );
}

function InspectionSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="Carregando vistoria">
      <span className="sr-only">Carregando vistoria…</span>
      <Skeleton className="h-10 w-72 motion-reduce:animate-none" />
      <Skeleton className="h-72 w-full motion-reduce:animate-none" />
    </div>
  );
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  // Prancha: bloco por dado (rótulo 12 e valor 15 semibold) em grade de quatro.
  return <div className="min-w-0 rounded-[10px] bg-fill/[0.06] px-3 py-2.5"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 flex min-w-0 items-center justify-start truncate text-[15px] font-semibold">{children}</dd></div>;
}

function isInspectionDetail(value: unknown): value is InspectionDetail {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  return nonEmptyString(item.id)
    && nonEmptyString(item.protocol)
    && nonEmptyString(item.status)
    && nullableString(item.risk_level)
    && nullableFiniteNumber(item.score)
    && nullableString(item.occurred_at)
    && nullableString(item.address)
    && nullableString(item.municipality)
    && nullableString(item.agent_name)
    && (item.technician_name === undefined || nullableString(item.technician_name))
    && nullableCoordinate(item.latitude, -90, 90)
    && nullableCoordinate(item.longitude, -180, 180)
    && (item.document_available === true || item.document_available === false);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function nullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function nullableFiniteNumber(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value));
}

function nullableCoordinate(value: unknown, minimum: number, maximum: number): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum);
}

function safeReturnDestination(candidate: string | null, root: string) {
  const fallback = { path: `${root}/vistorias`, label: 'Vistorias' };
  if (!candidate) return fallback;
  try {
    const url = new URL(candidate, 'https://portal.tcs.local');
    if (url.origin !== 'https://portal.tcs.local') return fallback;
    const labels: Record<string, string> = {
      [`${root}/vistorias`]: 'Vistorias',
      [`${root}/documentos`]: 'Documentos',
      [`${root}/mapa`]: 'Voltar ao mapa',
      [`${root}/agenda`]: 'Voltar à agenda',
    };
    const label = labels[url.pathname];
    return label ? { path: `${url.pathname}${url.search}`, label } : fallback;
  } catch {
    return fallback;
  }
}
