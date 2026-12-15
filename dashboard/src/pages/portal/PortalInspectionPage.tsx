import { useState, type ReactNode } from 'react';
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
import { RISK_LABELS, longDateTime, normalizeRisk, officialProtocol } from '@/pages/portal/portalPresentation';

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
  const timedOut = useAsyncTimeout(query.isLoading);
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
  const context = [inspection.municipality, inspection.agent_name, longDateTime(inspection.occurred_at, '')].filter(Boolean).join(' · ');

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
      <header className="space-y-3">
        <Button asChild variant="ghost" size="sm" className="-ml-2 text-primary"><Link to={returnDestination.path}><ChevronLeft aria-hidden="true" />{returnDestination.label}</Link></Button>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-[28px] font-bold leading-[34px] tracking-[-0.01em]">{protocol}</h1>
            <p className="mt-1 text-[15px] font-medium">{inspection.address ?? 'Endereço não informado'}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              {risk && <RiskTag risk={risk} />}
              <StatusPill value={inspection.status} />
              {context && <span>{context}</span>}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {canReadDocument && inspection.document_available && (
              <Button onClick={() => void doc.openDocument(inspectionId, 'view')} disabled={doc.documentMode !== null}><Eye aria-hidden="true" />{doc.documentMode === 'view' ? 'Autorizando…' : 'Visualizar laudo'}</Button>
            )}
            <ActionMenu label="Mais ações" items={menuItems} className="h-11 w-11 border border-border bg-card" />
          </div>
        </div>
        <p className="sr-only" role="status">{copied ? 'Protocolo copiado.' : ''}</p>
      </header>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <SectionCard title="Resumo técnico" subtitle="Dados registrados na vistoria" titleId="summary-title" bodyClassName="px-4 pb-4 sm:px-5">
            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              <Info label="Risco">{risk ? <RiskTag risk={risk} /> : 'Não classificado'}</Info>
              <Info label="Pontuação">{inspection.score?.toLocaleString('pt-BR') ?? '—'}</Info>
              <Info label="Responsável">{inspection.agent_name ?? 'Não informado'}</Info>
              <Info label="Município">{inspection.municipality ?? 'Não informado'}</Info>
              <Info label="Data">{longDateTime(inspection.occurred_at)}</Info>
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
                      <a href={authorized.url} target="_blank" rel="noopener noreferrer">
                        {authorized.mode === 'download' ? 'Baixar arquivo autorizado' : 'Abrir laudo autorizado'}
                      </a>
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
            <p className="flex items-start gap-2 text-sm"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />{inspection.address ?? 'Endereço não informado'}</p>
            {inspection.municipality && <p className="ml-6 mt-1 text-sm text-muted-foreground">{inspection.municipality}</p>}
            {located
              ? <p className="ml-6 mt-1 text-xs tabular-nums text-muted-foreground">{inspection.latitude!.toFixed(6)}, {inspection.longitude!.toFixed(6)}</p>
              : <p className="ml-6 mt-1 text-xs text-muted-foreground">Sem coordenadas: o aparelho não registrou GPS nesta vistoria.</p>}
          </SectionCard>
          {risk && (
            <p className="px-1 text-xs leading-5 text-muted-foreground">Risco {risk} · {RISK_LABELS[risk]}, conforme a escala R1–R4 do formulário.</p>
          )}
        </aside>
      </div>
    </div>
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
  return <div className="flex items-center justify-between gap-4 border-b border-border pb-2 text-sm"><dt className="text-muted-foreground">{label}</dt><dd className="text-right font-medium">{children}</dd></div>;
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
