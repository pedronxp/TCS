import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  CalendarDays,
  CalendarPlus,
  ChevronRight,
  ClipboardCheck,
  FileCheck2,
  FileText,
  Gauge,
  LockKeyhole,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { PageHeader } from '@/components/domain/PageHeader';
import { PortalOnboardingChecklist } from '@/components/portal/PortalOnboardingChecklist';
import { usePortalAuth } from '@/contexts/PortalAuthContext';
import { fetchPortalDashboard, fetchPortalWorkspace, portalHome } from '@/lib/portal';
import { cn } from '@/lib/utils';
import type { PortalAccessContext, PortalDashboardData, PortalWorkspaceData } from '@/types/portal';
import { BotServiceStatus } from '@/components/bot/BotServiceStatus';
import { useAsyncTimeout } from '@/pages/portal/useAsyncTimeout';
import { PortalState, RetryButton, RiskTag, SectionCard, StatusPill } from '@/pages/portal/PortalParts';
import {
  RISK_LABELS,
  formularioLabel,
  normalizeRisk,
  officialProtocol,
  shortDate,
  shortTime,
  weekdayDate,
} from '@/pages/portal/portalPresentation';
import {
  fetchHomeInspections,
  fetchHomeQeQueue,
  relativeAge,
  sortQeQueue,
  startOfDay,
  withQeStatus,
  type HomeInspection,
  type HomeInspectionWindow,
  type HomeQeQueue,
} from '@/pages/portal/portalHomeData';

const roleLabels = {
  master: 'Master',
  admin: 'Administração',
  supervisor: 'Supervisão',
  agent: 'Agente',
} as const;

/** Leitura usada pelo Início: janela de vistorias + linhas exibidas já com a situação de QE. */
interface HomeInspectionsResult {
  window: HomeInspectionWindow;
  display: HomeInspection[];
}

export function PortalDashboardPage() {
  const { access } = usePortalAuth();
  const authorizationProfile = access
    ? [
        access.membershipStatus ?? 'no-membership',
        access.subscriptionStatus,
        access.planVersionId ?? 'no-plan-version',
        access.creationAllowed ? 'creation-allowed' : 'creation-blocked',
        access.restrictionCause ?? 'no-restriction',
        [...access.permissions].sort().join('|'),
      ].join('::')
    : 'unresolved';
  const permissions = new Set(access?.permissions ?? []);
  const isMunicipal = access?.accountKind === 'organization';
  const canReadInspections = permissions.has('inspection.read');
  const canReadDocuments = permissions.has('document.read');
  // A fila de QE é trabalho de quem revisa (private.can_review_organization: papel diferente de agente).
  const canSeeQeQueue = isMunicipal && canReadInspections && Boolean(access?.role) && access?.role !== 'agent';

  const query = useQuery({
    queryKey: [
      'portal',
      'dashboard',
      access?.userId,
      access?.accountKind,
      access?.organizationId,
      access?.role ?? 'individual',
      authorizationProfile,
    ],
    queryFn: fetchPortalDashboard,
    enabled: Boolean(access),
  });
  const inspectionsQuery = useQuery({
    queryKey: ['portal', 'home-inspections', access?.userId, access?.accountKind, access?.organizationId ?? null, authorizationProfile],
    queryFn: async (): Promise<HomeInspectionsResult> => {
      const now = new Date();
      const window = await fetchHomeInspections({ since: isMunicipal ? startOfDay(now, -6) : monthStart(now) });
      const display = isMunicipal
        ? window.items.filter((item) => item.risk === 'R3' || item.risk === 'R4').slice(0, 5)
        : window.items.slice(0, 6);
      return { window, display: await withQeStatus(display) };
    },
    enabled: Boolean(access) && canReadInspections,
  });
  const qeQuery = useQuery({
    queryKey: ['portal', 'home-qe', access?.userId, access?.organizationId ?? null, authorizationProfile],
    queryFn: fetchHomeQeQueue,
    enabled: Boolean(access) && canSeeQeQueue,
  });
  // Mesma chave e mesma consulta da página Ciências: o cache é compartilhado.
  const acknowledgementsQuery = useQuery({
    queryKey: ['portal', 'workspace', 'ciencias', access?.userId, access?.accountKind, access?.organizationId ?? null],
    queryFn: () => fetchPortalWorkspace('ciencias'),
    enabled: Boolean(access) && canReadDocuments,
  });
  const timedOut = useAsyncTimeout(query.isLoading && !query.data);
  if (!access) return null;
  const root = portalHome(access.accountKind);
  const canSchedule = access.creationAllowed && permissions.has('appointment.read');
  const context = [
    weekdayDate(new Date()),
    access.planName ? `Plano ${access.planName}` : 'Plano não definido',
    access.role ? roleLabels[access.role] : isMunicipal ? null : 'uso individual',
  ].filter(Boolean).join(' · ');

  const extras: HomeExtras = {
    inspections: canReadInspections ? sourceOf(inspectionsQuery) : { state: 'off' },
    qe: canSeeQeQueue ? sourceOf(qeQuery) : { state: 'off' },
    acknowledgements: canReadDocuments ? sourceOf(acknowledgementsQuery) : { state: 'off' },
  };

  return (
    <div className="page-stack">
      <PageHeader
        title="Início"
        description={context}
        actions={canSchedule ? (
          <Button asChild><Link to={`${root}/agenda?novo=1`}><CalendarPlus aria-hidden="true" />Novo agendamento</Link></Button>
        ) : undefined}
      />

      <PortalOnboardingChecklist />

      {isMunicipal && permissions.has('whatsapp.read') && <BotServiceStatus workspace="organization" />}

      {query.isLoading && !query.data && (timedOut
        ? <DashboardError onRetry={() => void query.refetch()} retrying={query.isFetching} />
        : <DashboardSkeleton />)}
      {query.isError && !query.data && <DashboardError onRetry={() => void query.refetch()} retrying={query.isFetching} />}
      {query.isError && query.data && <DashboardRefreshWarning onRetry={() => void query.refetch()} retrying={query.isFetching} />}
      {query.data && (
        <DashboardContent
          data={query.data}
          access={access}
          root={root}
          isMunicipal={isMunicipal}
          canReadInspections={canReadInspections}
          canReadAppointments={permissions.has('appointment.read')}
          updateFailed={query.isError}
          updatedAt={'dataUpdatedAt' in query && typeof query.dataUpdatedAt === 'number' && query.dataUpdatedAt > 0 ? query.dataUpdatedAt : null}
          extras={extras}
        />
      )}
    </div>
  );
}

type Source<T> = { state: 'off' } | { state: 'loading' } | { state: 'error' } | { state: 'ready'; data: T };

interface HomeExtras {
  inspections: Source<HomeInspectionsResult>;
  qe: Source<HomeQeQueue>;
  acknowledgements: Source<PortalWorkspaceData>;
}

/** Bloco complementar: sem dado confiável (erro) o bloco some; nada é estimado. */
function sourceOf<T>(result: { data?: T; isLoading?: boolean; isError?: boolean }): Source<T> {
  if (result.data !== undefined && result.data !== null) return { state: 'ready', data: result.data };
  if (result.isError) return { state: 'error' };
  if (result.isLoading) return { state: 'loading' };
  return { state: 'error' };
}

function monthStart(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

type RecentInspection = PortalDashboardData['recentInspections'][number];

/** O contrato envia camelCase; versões anteriores enviavam snake_case. */
function readInspection(inspection: RecentInspection) {
  const raw = inspection as RecentInspection & { risk_level?: unknown; occurred_at?: unknown };
  return {
    id: inspection.id,
    protocol: officialProtocol(inspection.protocol),
    status: inspection.status,
    risk: normalizeRisk(inspection.riskLevel ?? raw.risk_level),
    occurredAt: inspection.occurredAt ?? (typeof raw.occurred_at === 'string' ? raw.occurred_at : null),
  };
}

/** Contagem com "+" quando a leitura atingiu o limite: é um piso, não um total. */
function countLabel(value: number, partial: boolean) {
  return `${value.toLocaleString('pt-BR')}${partial ? '+' : ''}`;
}

function plural(value: number, one: string, many: string) {
  return value === 1 ? one : many;
}

interface MetricItem {
  key: string;
  label: string;
  value: string;
  detail?: string;
  icon: LucideIcon;
  to?: string;
}

function pendingAcknowledgements(data: PortalWorkspaceData) {
  const pending = data.items.filter((item) => item.status === 'pending' || item.status === 'link_sent');
  return { pending, linkSent: pending.filter((item) => item.status === 'link_sent').length };
}

function municipalMetrics(extras: HomeExtras, root: string): Array<MetricItem | 'loading'> {
  const result: Array<MetricItem | 'loading'> = [];
  const { inspections, qe, acknowledgements } = extras;
  if (inspections.state === 'loading') result.push('loading', 'loading');
  if (inspections.state === 'ready') {
    const { items, truncated } = inspections.data.window;
    const now = new Date();
    const today = startOfDay(now).getTime();
    const yesterday = startOfDay(now, -1).getTime();
    const time = (item: HomeInspection) => (item.occurredAt ? Date.parse(item.occurredAt) : Number.NaN);
    const todayCount = items.filter((item) => time(item) >= today).length;
    const yesterdayCount = items.filter((item) => time(item) >= yesterday && time(item) < today).length;
    const difference = todayCount - yesterdayCount;
    const highRisk = items.filter((item) => item.risk === 'R3' || item.risk === 'R4');
    const r4 = highRisk.filter((item) => item.risk === 'R4').length;
    result.push({
      key: 'today',
      label: 'Vistorias hoje',
      value: countLabel(todayCount, truncated),
      detail: truncated
        ? 'Contagem parcial'
        : difference === 0
          ? 'Igual a ontem'
          : `${Math.abs(difference)} a ${difference > 0 ? 'mais' : 'menos'} que ontem`,
      icon: ClipboardCheck,
      to: `${root}/vistorias`,
    });
    result.push({
      key: 'high-risk',
      label: 'R3 e R4 em 7 dias',
      value: countLabel(highRisk.length, truncated),
      detail: `${countLabel(r4, truncated)} em ${RISK_LABELS.R4}`,
      icon: AlertTriangle,
      to: `${root}/vistorias`,
    });
  }
  if (qe.state === 'loading') result.push('loading');
  if (qe.state === 'ready') {
    const oldest = qe.data.items.reduce<string | null>((current, item) => (
      item.queuedAt && (!current || item.queuedAt < current) ? item.queuedAt : current
    ), null);
    const age = relativeAge(oldest);
    result.push({
      key: 'qe',
      label: 'Na fila de QE',
      value: countLabel(qe.data.items.length, qe.data.truncated),
      detail: qe.data.items.length === 0 ? 'Nenhuma revisão pendente' : age ? `Mais antiga ${age}` : undefined,
      icon: ShieldCheck,
    });
  }
  if (acknowledgements.state === 'loading') result.push('loading');
  if (acknowledgements.state === 'ready') {
    const { pending, linkSent } = pendingAcknowledgements(acknowledgements.data);
    result.push({
      key: 'acknowledgements',
      label: 'Ciências pendentes',
      value: pending.length.toLocaleString('pt-BR'),
      detail: `${linkSent} com link enviado`,
      icon: FileCheck2,
      to: `${root}/ciencias`,
    });
  }
  return result;
}

function individualMetrics(data: PortalDashboardData, extras: HomeExtras, access: PortalAccessContext, root: string): MetricItem[] {
  const byKey = new Map(data.metrics.map((metric) => [metric.key, metric]));
  const result: MetricItem[] = [];
  const inspections = extras.inspections;
  if (inspections.state === 'ready') {
    const { items, truncated } = inspections.data.window;
    const r4 = items.filter((item) => item.risk === 'R4').length;
    result.push({
      key: 'inspections',
      label: 'Minhas vistorias',
      value: countLabel(items.length, truncated),
      detail: r4 > 0 ? `no mês · ${countLabel(r4, truncated)} em ${RISK_LABELS.R4}` : 'no mês',
      icon: ClipboardCheck,
      to: `${root}/vistorias`,
    });
  } else if (byKey.has('inspections')) {
    result.push({ key: 'inspections', label: 'Minhas vistorias', value: byKey.get('inspections')!.value.toLocaleString('pt-BR'), detail: 'desde o início', icon: ClipboardCheck, to: `${root}/vistorias` });
  }
  const appointments = byKey.get('appointments');
  if (appointments) {
    const next = data.upcoming[0]?.scheduledAt;
    const nextLabel = next && !Number.isNaN(Date.parse(next)) ? `Próximo: ${weekdayDate(next).split(',')[0].toLocaleLowerCase('pt-BR')}, ${shortTime(next)}` : undefined;
    result.push({ key: 'appointments', label: 'Próximos compromissos', value: appointments.value.toLocaleString('pt-BR'), detail: nextLabel, icon: CalendarDays, to: `${root}/agenda` });
  }
  const documents = byKey.get('documents');
  if (documents) {
    const acknowledgements = extras.acknowledgements;
    const waiting = acknowledgements.state === 'ready' ? pendingAcknowledgements(acknowledgements.data).pending.length : null;
    result.push({
      key: 'documents',
      label: 'Laudos emitidos',
      value: documents.value.toLocaleString('pt-BR'),
      detail: waiting === null ? undefined : `${waiting} aguardando ciência`,
      icon: FileText,
      to: `${root}/documentos`,
    });
  }
  const usage = byKey.get('usage');
  if (usage) {
    const limit = access.limits.inspections;
    const renewal = access.billingActive === true && access.periodEnd && !Number.isNaN(Date.parse(access.periodEnd))
      ? `renova em ${new Date(access.periodEnd).toLocaleDateString('pt-BR')}`
      : null;
    result.push({
      key: 'usage',
      label: 'Consumo do ciclo',
      value: usage.value.toLocaleString('pt-BR'),
      detail: [typeof limit === 'number' ? `de ${limit.toLocaleString('pt-BR')}` : null, renewal].filter(Boolean).join(' · ') || undefined,
      icon: Gauge,
      to: `${root}/consumo`,
    });
  }
  return result;
}

function DashboardContent({
  data,
  access,
  root,
  isMunicipal,
  canReadInspections,
  canReadAppointments,
  updateFailed,
  updatedAt,
  extras,
}: {
  data: PortalDashboardData;
  access: PortalAccessContext;
  root: string;
  isMunicipal: boolean;
  canReadInspections: boolean;
  canReadAppointments: boolean;
  updateFailed: boolean;
  updatedAt: number | null;
  extras: HomeExtras;
}) {
  const complementary = isMunicipal ? municipalMetrics(extras, root) : individualMetrics(data, extras, access, root);
  // Sem nenhuma leitura complementar, o Início mostra os números que o portal já entrega.
  const metrics: Array<MetricItem | 'loading'> = complementary.length > 0
    ? complementary
    : data.metrics.map((metric) => ({ key: metric.key, label: metric.label, value: metric.value.toLocaleString('pt-BR'), detail: metric.detail, icon: Gauge }));
  const time = updatedAt ? new Date(updatedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : null;

  return (
    <>
      <section aria-labelledby="metrics-title">
        <div className="mb-2 flex items-baseline justify-between gap-4">
          <h2 id="metrics-title" className="sr-only">Indicadores do seu escopo</h2>
          <p className="text-xs text-muted-foreground">
            {updateFailed ? 'Últimos dados disponíveis' : time ? `Dados do seu escopo · atualizados às ${time}` : 'Dados do seu escopo'}
          </p>
        </div>
        {metrics.length > 0 ? (
          <div className={cn('grid grid-cols-2 gap-3 sm:gap-4', metrics.length > 4 ? 'xl:grid-cols-3 2xl:grid-cols-6' : 'xl:grid-cols-4')}>
            {metrics.map((metric, index) => (metric === 'loading'
              ? <Skeleton key={`loading-${index}`} className="h-[118px] rounded-xl motion-reduce:animate-none" aria-hidden="true" />
              : <HomeMetric key={metric.key} metric={metric} />))}
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-card">
            <PortalState icon={Gauge} title="Indicadores ainda não disponíveis" description="O portal não recebeu métricas para este escopo. Nenhum valor foi estimado." headingLevel={3} />
          </div>
        )}
      </section>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,1fr)]" aria-label="Próximos itens">
        {canReadInspections ? (
          <InspectionsBlock data={data} extras={extras} root={root} isMunicipal={isMunicipal} />
        ) : (
          <PermissionState title="Vistorias fora do seu acesso" description="Seu papel atual não inclui a consulta ao módulo de vistorias." />
        )}
        {canReadAppointments ? (
          <UpcomingAppointments appointments={data.upcoming} root={root} />
        ) : (
          <PermissionState title="Agenda fora do seu acesso" description="Seu papel atual não inclui a consulta à agenda." />
        )}
        {extras.qe.state === 'ready' && <QeQueue queue={extras.qe.data} root={root} />}
        {extras.acknowledgements.state === 'ready' && (
          <PendingAcknowledgements data={extras.acknowledgements.data} root={root} isMunicipal={isMunicipal} />
        )}
      </section>
    </>
  );
}

function HomeMetric({ metric }: { metric: MetricItem }) {
  const Icon = metric.icon;
  const body = (
    <>
      <span className="flex items-center gap-1.5 text-[13px] font-semibold leading-[18px] text-primary">
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        {metric.label}
      </span>
      <span className="mt-2 block text-[28px] font-bold leading-[34px] tabular-nums sm:text-[34px] sm:leading-10">{metric.value}</span>
      {metric.detail && <span className="mt-0.5 block text-[13px] leading-[18px] text-muted-foreground">{metric.detail}</span>}
    </>
  );
  const className = 'block rounded-xl border border-border bg-card p-4 sm:p-[18px]';
  return metric.to ? (
    <Link to={metric.to} className={cn(className, 'transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}>{body}</Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

function InspectionsBlock({ data, extras, root, isMunicipal }: { data: PortalDashboardData; extras: HomeExtras; root: string; isMunicipal: boolean }) {
  const source = extras.inspections;
  const allLink = <Button asChild variant="ghost" size="sm" className="min-h-11 text-primary"><Link to={`${root}/vistorias`}>Ver todas</Link></Button>;
  if (source.state === 'loading') return <Skeleton className="h-[300px] rounded-xl motion-reduce:animate-none" aria-hidden="true" />;
  if (source.state === 'ready' && (isMunicipal || source.data.display.length > 0)) {
    const rows = source.data.display;
    return (
      <SectionCard
        title={isMunicipal ? 'Vistorias R3 e R4 recentes' : 'Minhas vistorias recentes'}
        subtitle={isMunicipal ? `${RISK_LABELS.R3} e ${RISK_LABELS.R4.toLocaleLowerCase('pt-BR')} nos últimos 7 dias` : 'Retome de onde parou'}
        titleId="recent-inspections-title"
        action={allLink}
      >
        {rows.length === 0 ? (
          <PortalState icon={ClipboardCheck} title="Nenhuma vistoria R3 ou R4 nos últimos 7 dias" description="Vistorias com risco médio ou alto aparecerão aqui." headingLevel={3} className="min-h-40" />
        ) : (
          <ul className="divide-y divide-border border-t border-border">
            {rows.map((inspection) => (
              <InspectionRow
                key={inspection.id}
                root={root}
                inspection={inspection}
                meta={isMunicipal
                  ? [inspection.neighborhood, inspection.agentName, inspection.formularioId ? formularioLabel(inspection.formularioId) : null]
                  : [officialProtocol(inspection.protocol), inspection.formularioId ? formularioLabel(inspection.formularioId) : null]}
                trailing={<StatusPill value={qeStatusValue(inspection)} />}
                time={dateTime(inspection.occurredAt)}
              />
            ))}
          </ul>
        )}
      </SectionCard>
    );
  }
  // Sem a leitura complementar, a lista vem do panorama do portal (protocolo e situação).
  const inspections = data.recentInspections;
  return (
    <SectionCard
      title={isMunicipal ? 'Vistorias recentes' : 'Minhas vistorias recentes'}
      subtitle="Retome de onde parou"
      titleId="recent-inspections-title"
      action={allLink}
    >
      {inspections.length === 0 ? (
        <PortalState icon={ClipboardCheck} title="Nenhuma vistoria neste escopo" description="Quando uma vistoria for registrada, ela aparecerá aqui." headingLevel={3} className="min-h-40" />
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {inspections.map((raw) => {
            const inspection = readInspection(raw);
            return (
              <li key={inspection.id}>
                <Link
                  to={`${root}/vistorias/${encodeURIComponent(inspection.id)}?returnTo=${encodeURIComponent(root)}`}
                  className="flex min-h-12 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/60 focus-visible:bg-muted focus-visible:outline-none sm:px-5"
                >
                  <RiskTag risk={inspection.risk} showLabel={false} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{inspection.protocol}</span>
                  </span>
                  <StatusPill value={inspection.status} />
                  <span className="hidden w-[84px] shrink-0 text-right text-xs tabular-nums text-muted-foreground sm:block">
                    {dateTime(inspection.occurredAt) ?? 'Data não informada'}
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </SectionCard>
  );
}

function dateTime(value: string | null) {
  const date = shortDate(value);
  return date ? `${date} ${shortTime(value) ?? ''}`.trim() : null;
}

/** Situação mostrada na lista: a revisão de QE mais recente quando existe; senão a da vistoria. */
function qeStatusValue(inspection: HomeInspection) {
  if (inspection.qeStatus === 'pendente') return 'em_revisao';
  return inspection.qeStatus ?? inspection.status;
}

function InspectionRow({ inspection, root, meta, trailing, time }: { inspection: HomeInspection; root: string; meta: Array<string | null>; trailing?: ReactNode; time: string | null }) {
  const title = inspection.address ?? officialProtocol(inspection.protocol);
  const details = meta.filter(Boolean).join(' · ');
  return (
    <li>
      <Link
        to={`${root}/vistorias/${encodeURIComponent(inspection.id)}?returnTo=${encodeURIComponent(root)}`}
        className="flex min-h-14 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/60 focus-visible:bg-muted focus-visible:outline-none sm:px-5"
      >
        <RiskTag risk={inspection.risk} showLabel={false} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{title}</span>
          {details && <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">{details}</span>}
        </span>
        {trailing}
        {time && <span className="hidden w-[72px] shrink-0 text-right text-xs tabular-nums text-muted-foreground sm:block">{time}</span>}
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Link>
    </li>
  );
}

function QeQueue({ queue, root }: { queue: HomeQeQueue; root: string }) {
  const rows = sortQeQueue(queue.items).slice(0, 4);
  const total = countLabel(queue.items.length, queue.truncated);
  return (
    <SectionCard
      title="Fila de qualidade (QE)"
      subtitle={queue.items.length === 0 ? 'Nenhuma revisão pendente' : `${total} aguardando revisão`}
      titleId="qe-queue-title"
    >
      {rows.length === 0 ? (
        <PortalState icon={ShieldCheck} title="Fila de QE em dia" description="Vistorias concluídas entram aqui para revisão de qualidade." headingLevel={3} className="min-h-40" />
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {rows.map((item) => (
            <InspectionRow
              key={item.reviewId}
              root={root}
              inspection={item.inspection}
              meta={[
                item.inspection.agentName,
                item.cycle > 1 ? 'reenviada após devolução' : item.inspection.formularioId ? formularioLabel(item.inspection.formularioId) : null,
              ]}
              trailing={item.cycle > 1 ? <Badge variant="secondary" className="shrink-0">Ciclo {item.cycle}</Badge> : undefined}
              time={relativeAge(item.queuedAt)}
            />
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

function PendingAcknowledgements({ data, root, isMunicipal }: { data: PortalWorkspaceData; root: string; isMunicipal: boolean }) {
  const { pending } = pendingAcknowledgements(data);
  const rows = pending.slice(0, 3);
  return (
    <SectionCard
      title="Ciências pendentes"
      subtitle={pending.length === 0 ? 'Nenhuma ciência pendente' : `${pending.length} ${isMunicipal ? 'aguardando o morador' : 'aguardando o cliente'}`}
      titleId="pending-acknowledgements-title"
      action={<Button asChild variant="ghost" size="sm" className="min-h-11 text-primary"><Link to={`${root}/ciencias`}>Ver todas</Link></Button>}
    >
      {rows.length === 0 ? (
        <PortalState icon={FileCheck2} title="Tudo em dia" description="Quando um documento aguardar ciência, ele aparecerá aqui." headingLevel={3} className="min-h-40" />
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {rows.map((item) => {
            const linkSent = item.status === 'link_sent';
            const expires = typeof item.expires_at === 'string' ? shortDate(item.expires_at) : null;
            return (
              <li key={String(item.id)}>
                <Link
                  to={`${root}/ciencias`}
                  className="flex min-h-14 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/60 focus-visible:bg-muted focus-visible:outline-none sm:px-5"
                >
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground" aria-hidden="true">
                    <FileCheck2 className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">Documento {officialProtocol(item.inspection_protocol ?? item.title)}</span>
                    <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">
                      {linkSent ? (expires ? `Link válido até ${expires}` : 'Link enviado') : 'Ciência ainda não solicitada'}
                    </span>
                  </span>
                  <StatusPill value="pendente" label={linkSent ? 'Link enviado' : 'Pendente'} />
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </SectionCard>
  );
}

function UpcomingAppointments({ appointments, root }: { appointments: PortalDashboardData['upcoming']; root: string }) {
  return (
    <SectionCard
      title="Próximos compromissos"
      subtitle={appointments.length === 0 ? 'Nada agendado' : `${appointments.length} ${plural(appointments.length, 'compromisso', 'compromissos')}`}
      titleId="upcoming-title"
      action={<Button asChild variant="ghost" size="sm" className="min-h-11 text-primary"><Link to={`${root}/agenda`}>Abrir agenda</Link></Button>}
    >
      {appointments.length === 0 ? (
        <PortalState icon={CalendarDays} title="Nenhum compromisso próximo" description="Sua agenda não tem itens futuros neste escopo." headingLevel={3} className="min-h-40" />
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {appointments.map((appointment) => (
            <li key={appointment.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
              <span className="w-12 shrink-0 text-sm font-semibold tabular-nums">{shortTime(appointment.scheduledAt) ?? '—'}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{appointment.title}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{appointment.scheduledAt && !Number.isNaN(Date.parse(appointment.scheduledAt)) ? weekdayDate(appointment.scheduledAt) : 'Horário não informado'}</span>
              </span>
              <StatusPill value={appointment.status} />
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

function DashboardError({ onRetry, retrying }: { onRetry: () => void; retrying: boolean }) {
  return (
    <div className="rounded-xl border border-border bg-card">
      <PortalState
        kind="error"
        title="Não foi possível carregar o panorama"
        description="Os dados não foram substituídos por estimativas. Tente buscar novamente."
        action={<RetryButton onRetry={onRetry} retrying={retrying} />}
      />
    </div>
  );
}

function DashboardRefreshWarning({ onRetry, retrying }: { onRetry: () => void; retrying: boolean }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-warning/30 bg-warning-soft p-4 text-sm text-foreground sm:flex-row sm:items-center sm:justify-between" role="status">
      <p><span className="font-semibold">Não foi possível atualizar o panorama. </span>Os dados abaixo são da última atualização disponível e podem estar desatualizados.</p>
      <RetryButton onRetry={onRetry} retrying={retrying} />
    </div>
  );
}

function PermissionState({ title, description }: { title: string; description: string }) {
  return (
    <div className="rounded-xl border border-border bg-card">
      <PortalState kind="locked" icon={LockKeyhole} title={title} description={description} headingLevel={3} />
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Carregando panorama">
      <span className="sr-only">Carregando panorama…</span>
      <section aria-hidden="true">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-[118px] rounded-xl motion-reduce:animate-none" />)}
        </div>
      </section>
      <section className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,1fr)]" aria-hidden="true">
        <Skeleton className="h-[300px] rounded-xl motion-reduce:animate-none" />
        <Skeleton className="h-[300px] rounded-xl motion-reduce:animate-none" />
      </section>
    </div>
  );
}
