import { useQuery } from '@tanstack/react-query';
import { CalendarDays, CalendarPlus, ChevronRight, ClipboardCheck, Gauge, LockKeyhole } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { MetricCard } from '@/components/domain/MetricCard';
import { PageHeader } from '@/components/domain/PageHeader';
import { PortalOnboardingChecklist } from '@/components/portal/PortalOnboardingChecklist';
import { usePortalAuth } from '@/contexts/PortalAuthContext';
import { fetchPortalDashboard, portalHome } from '@/lib/portal';
import type { PortalDashboardData } from '@/types/portal';
import { BotServiceStatus } from '@/components/bot/BotServiceStatus';
import { useAsyncTimeout } from '@/pages/portal/useAsyncTimeout';
import { PortalState, RetryButton, RiskTag, SectionCard, StatusPill } from '@/pages/portal/PortalParts';
import { normalizeRisk, officialProtocol, shortDate, shortTime, weekdayDate } from '@/pages/portal/portalPresentation';

const roleLabels = {
  master: 'Master',
  admin: 'Administração',
  supervisor: 'Supervisão',
  agent: 'Agente',
} as const;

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
  const timedOut = useAsyncTimeout(query.isLoading && !query.data);
  if (!access) return null;
  const root = portalHome(access.accountKind);
  const permissions = new Set(access.permissions);
  const canSchedule = access.creationAllowed && permissions.has('appointment.read');
  const isMunicipal = access.accountKind === 'organization';
  const expectedMetrics = isMunicipal && access.role !== 'agent' ? 6 : 4;
  const context = [
    weekdayDate(new Date()),
    access.planName ? `Plano ${access.planName}` : 'Plano não definido',
    access.role ? roleLabels[access.role] : isMunicipal ? null : 'uso individual',
  ].filter(Boolean).join(' · ');

  return (
    <div className="page-stack">
      <PageHeader
        title="Início"
        description={context}
        actions={canSchedule ? (
          <Button asChild><Link to={`${root}/agenda?novo=1`}><CalendarPlus aria-hidden="true" />Novo agendamento</Link></Button>
        ) : undefined}
      />

      {isMunicipal && permissions.has('whatsapp.read') && <BotServiceStatus workspace="organization" />}

      <PortalOnboardingChecklist />

      {query.isLoading && !query.data && (timedOut
        ? <DashboardError onRetry={() => void query.refetch()} retrying={query.isFetching} />
        : <DashboardSkeleton metricCount={expectedMetrics} />)}
      {query.isError && !query.data && <DashboardError onRetry={() => void query.refetch()} retrying={query.isFetching} />}
      {query.isError && query.data && <DashboardRefreshWarning onRetry={() => void query.refetch()} retrying={query.isFetching} />}
      {query.data && (
        <DashboardContent
          data={query.data}
          root={root}
          isMunicipal={isMunicipal}
          canReadInspections={permissions.has('inspection.read')}
          canReadAppointments={permissions.has('appointment.read')}
          updateFailed={query.isError}
        />
      )}
    </div>
  );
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

function DashboardContent({
  data,
  root,
  isMunicipal,
  canReadInspections,
  canReadAppointments,
  updateFailed,
}: {
  data: PortalDashboardData;
  root: string;
  isMunicipal: boolean;
  canReadInspections: boolean;
  canReadAppointments: boolean;
  updateFailed: boolean;
}) {
  const metricColumns = data.metrics.length > 4 ? 'xl:grid-cols-3 2xl:grid-cols-6' : 'xl:grid-cols-4';
  return (
    <>
      <section aria-labelledby="metrics-title">
        <div className="mb-2 flex items-baseline justify-between gap-4">
          <h2 id="metrics-title" className="sr-only">Indicadores do seu escopo</h2>
          <p className="ml-auto text-xs text-muted-foreground">{updateFailed ? 'Últimos dados disponíveis' : 'Dados atualizados pelo portal'}</p>
        </div>
        {data.metrics.length > 0 ? (
          <div className={`grid grid-cols-2 gap-3 ${metricColumns}`}>
            {data.metrics.map((metric) => (
              <MetricCard key={metric.key} label={metric.label} value={metric.value.toLocaleString('pt-BR')} hint={metric.detail} />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-card">
            <PortalState icon={Gauge} title="Indicadores ainda não disponíveis" description="O portal não recebeu métricas para este escopo. Nenhum valor foi estimado." headingLevel={3} />
          </div>
        )}
      </section>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,1fr)]" aria-label="Próximos itens">
        {canReadInspections ? (
          <RecentInspections inspections={data.recentInspections} root={root} isMunicipal={isMunicipal} />
        ) : (
          <PermissionState title="Vistorias fora do seu acesso" description="Seu papel atual não inclui a consulta ao módulo de vistorias." />
        )}
        {canReadAppointments ? (
          <UpcomingAppointments appointments={data.upcoming} root={root} />
        ) : (
          <PermissionState title="Agenda fora do seu acesso" description="Seu papel atual não inclui a consulta à agenda." />
        )}
      </section>
    </>
  );
}

function RecentInspections({ inspections, root, isMunicipal }: { inspections: PortalDashboardData['recentInspections']; root: string; isMunicipal: boolean }) {
  return (
    <SectionCard
      title={isMunicipal ? 'Vistorias recentes' : 'Minhas vistorias recentes'}
      subtitle="Retome de onde parou"
      titleId="recent-inspections-title"
      action={<Button asChild variant="ghost" size="sm" className="min-h-11 text-primary"><Link to={`${root}/vistorias`}>Ver todas</Link></Button>}
    >
      {inspections.length === 0 ? (
        <PortalState icon={ClipboardCheck} title="Nenhuma vistoria neste escopo" description="Quando uma vistoria for registrada, ela aparecerá aqui." headingLevel={3} className="min-h-40" />
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {inspections.map((raw) => {
            const inspection = readInspection(raw);
            const date = shortDate(inspection.occurredAt);
            const time = shortTime(inspection.occurredAt);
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
                    {date ? `${date} ${time ?? ''}` : 'Data não informada'}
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

function UpcomingAppointments({ appointments, root }: { appointments: PortalDashboardData['upcoming']; root: string }) {
  return (
    <SectionCard
      title="Próximos compromissos"
      subtitle={appointments.length === 0 ? 'Nada agendado' : `${appointments.length} ${appointments.length === 1 ? 'compromisso' : 'compromissos'}`}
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

function DashboardSkeleton({ metricCount }: { metricCount: number }) {
  return (
    <div className="space-y-6" role="status" aria-label="Carregando panorama">
      <span className="sr-only">Carregando panorama…</span>
      <section aria-hidden="true">
        <div className={`grid grid-cols-2 gap-3 ${metricCount > 4 ? 'xl:grid-cols-3 2xl:grid-cols-6' : 'xl:grid-cols-4'}`}>
          {Array.from({ length: metricCount }, (_, index) => <Skeleton key={index} className="h-[124px] rounded-xl motion-reduce:animate-none" />)}
        </div>
      </section>
      <section className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,1fr)]" aria-hidden="true">
        <Skeleton className="h-[300px] rounded-xl motion-reduce:animate-none" />
        <Skeleton className="h-[300px] rounded-xl motion-reduce:animate-none" />
      </section>
    </div>
  );
}
