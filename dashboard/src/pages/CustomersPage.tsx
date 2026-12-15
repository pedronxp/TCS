import { useState } from 'react';
import { ChevronLeft, ChevronRight, Copy, Download, FilterX, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { OrganizationFormDialog } from '@/components/customers/OrganizationFormDialog';
import { IndividualClientDialog } from '@/components/customers/IndividualClientDialog';
import { BrazilMunicipalityPicker, BrazilStateSelect } from '@/components/BrazilMunicipalityPicker';
import { ChangeClientPasswordDialog } from '@/components/domain/ChangeClientPasswordDialog';
import { PageHeader } from '@/components/domain/PageHeader';
import { Sym } from '@/components/icons/TcsSymbols';
import { ToolbarActions, useHideGlobalSearch } from '@/components/layout/Toolbar';
import { StatusBadge } from '@/components/domain/Badges';
import { Badge } from '@/components/ui/Badge';
import { AsyncBoundary } from '@/components/states/AsyncBoundary';
import { Button } from '@/components/ui/Button';
import { KpiCard, KpiGrid } from '@/components/ui/KpiCard';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/Popover';
import { Segmented } from '@/components/ui/Segmented';
import { ActionMenu } from '@/components/ui/ActionMenu';
import { Inspector, InspectorField, InspectorSection } from '@/components/ui/Inspector';
import { Input } from '@/components/ui/Input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/Table';
import { useCanChangeClientPassword } from '@/hooks/useCanChangeClientPassword';
import { useAuth } from '@/contexts/AuthContext';
import { useCustomers } from '@/hooks/useCustomers';
import type { CustomerRecord } from '@/types/domain';
import { customerDetailPath } from '@/lib/customerRoutes';
import { cn } from '@/lib/utils';

/** Onboarding e Piloto aparecem em azul na prancha. */
function CustomerStatusBadge({ value }: { value: string }) {
  if (value === 'onboarding' || value === 'pilot') return <Badge variant="info">{value === 'pilot' ? 'Piloto' : 'Onboarding'}</Badge>;
  return <StatusBadge value={value} />;
}

function formatActivity(value: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const time = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(date);
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86_400_000);
  if (days === 0) return `Hoje, ${time}`;
  if (days === 1) return `Ontem, ${time}`;
  const short = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' }).format(date);
  return days > 0 && date.getFullYear() === new Date().getFullYear() ? `${short}, ${time}` : new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
}

const statusFilters = [
  { value: 'all', label: 'Todos' },
  { value: 'active', label: 'Ativos' },
  { value: 'onboarding', label: 'Onboarding' },
  { value: 'suspended', label: 'Suspensos' },
] as const;

const activityPresets = [
  { value: 'all', label: 'Qualquer data' },
  { value: '7', label: 'Ativos 7 dias' },
  { value: '30', label: 'Ativos 30 dias' },
] as const;

function activityFromFor(preset: string) {
  if (preset === 'all') return '';
  const days = Number(preset);
  if (!Number.isInteger(days) || days <= 0) return '';
  const date = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return date.toISOString().slice(0, 10);
}

function exportCustomersCsv(items: CustomerRecord[]) {
  const header = ['Cliente', 'Tipo', 'Municipio', 'UF', 'Plano', 'Status', 'Usuarios ativos', 'Ultima atividade'];
  const rows = items.map((customer) => [
    customer.display_name,
    customer.kind === 'organization' ? 'Organizacao' : 'Individual',
    customer.municipality_name ?? '',
    customer.state_code ?? '',
    customer.plan_name ?? '',
    customer.status,
    String(customer.active_users),
    customer.last_activity_at ?? '',
  ]);
  const csv = [header, ...rows]
    .map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(';'))
    .join('\n');
  const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `clientes-tcs-${new Date().toISOString().slice(0, 10)}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function CustomersPage() {
  const [params, setParams] = useSearchParams();
  const search = params.get('q') ?? '';
  const rawStatus = params.get('status') ?? 'all';
  const status = ['all', 'active', 'onboarding', 'pilot', 'suspended', 'archived'].includes(rawStatus) ? rawStatus : 'all';
  const municipio = params.get('municipio') ?? '';
  const uf = params.get('uf') ?? '';
  const activityPreset = params.get('atividade') ?? 'all';
  const rawPage = Number(params.get('page') ?? '0');
  const page = Number.isInteger(rawPage) && rawPage >= 0 ? rawPage : 0;
  useHideGlobalSearch();
  const navigate = useNavigate();
  const { can } = useAuth();
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const activityFrom = activityFromFor(activityPreset);
  const activityTo = '';
  const query = useCustomers({ search, status: status === 'all' ? '' : status, municipio, uf, activityFrom, activityTo, page });
  const totalQuery = useCustomers();
  const onboardingQuery = useCustomers({ status: 'onboarding' });
  const pilotQuery = useCustomers({ status: 'pilot' });
  const activeQuery = useCustomers({ status: 'active' });
  const suspendedQuery = useCustomers({ status: 'suspended' });
  const newCustomer = params.get('novo');
  const creatingOrganization = (newCustomer === '1' || newCustomer === 'municipal') && can('customer.write');
  const creatingIndividual = newCustomer === 'individual' && can('customer.write');
  const pageCount = query.data ? Math.max(1, Math.ceil(query.data.total / query.data.limit)) : 1;

  const totals = {
    all: totalQuery.data?.total ?? 0,
    onboarding: onboardingQuery.data?.total ?? 0,
    pilot: pilotQuery.data?.total ?? 0,
    active: activeQuery.data?.total ?? 0,
    suspended: suspendedQuery.data?.total ?? 0,
  };
  const activePercent = totals.all > 0 ? Math.round((totals.active / totals.all) * 100) : 0;
  const activeFilterCount =
    Number(Boolean(uf)) + Number(Boolean(municipio)) + Number(activityPreset !== 'all') + Number(Boolean(search)) + Number(status !== 'all');

  const updateParams = (mutate: (next: URLSearchParams) => void, replace = false) => {
    const next = new URLSearchParams(params);
    mutate(next);
    next.delete('page');
    setParams(next, { replace });
  };
  const setStatusFilter = (nextStatus: string) => updateParams((next) => {
    if (nextStatus === 'all') next.delete('status');
    else next.set('status', nextStatus);
  });
  const setSearchFilter = (value: string) => updateParams((next) => {
    if (value) next.set('q', value);
    else next.delete('q');
  }, true);
  const setUfFilter = (value: string) => updateParams((next) => {
    if (value) next.set('uf', value);
    else next.delete('uf');
    next.delete('municipio');
  });
  const setMunicipioFilter = (value: string) => updateParams((next) => {
    if (value) next.set('municipio', value);
    else next.delete('municipio');
  });
  const setActivityPresetFilter = (value: string) => updateParams((next) => {
    if (value === 'all') next.delete('atividade');
    else next.set('atividade', value);
  });
  const clearFilters = () => updateParams((next) => {
    ['q', 'status', 'uf', 'municipio', 'atividade'].forEach((key) => next.delete(key));
  });
  const setPageFilter = (nextPage: number) => {
    const next = new URLSearchParams(params);
    if (nextPage > 0) next.set('page', String(nextPage));
    else next.delete('page');
    setParams(next);
  };
  const openCreate = (kind: 'municipal' | 'individual') => updateParams((next) => next.set('novo', kind));
  const kpiHref = (filterStatus: string) => {
    const next = new URLSearchParams(params);
    if (filterStatus === 'all') next.delete('status');
    else next.set('status', filterStatus);
    next.delete('page');
    return `/app/clientes?${next.toString()}`;
  };

  const visibleItems = query.data?.items ?? [];
  const inspected = visibleItems.find((customer) => customer.customer_id === inspectedId) ?? null;

  return (
    <div className="page-stack">
      <ToolbarActions>
        <ActionMenu
          label="Mais ações de clientes"
          items={[
            ...(can('customer.write') ? [{ label: 'Nova conta individual', icon: Plus, onSelect: () => openCreate('individual') }] : []),
            {
              label: 'Exportar página (CSV)',
              icon: Download,
              disabled: !visibleItems.length,
              onSelect: () => {
                exportCustomersCsv(visibleItems);
                toast.success(`Exportados ${visibleItems.length} cliente(s) para CSV.`);
              },
            },
          ]}
        />
      </ToolbarActions>

      <PageHeader
        title="Clientes"
        description={totals.all > 0 ? `Carteira completa · ${totals.all.toLocaleString('pt-BR')} clientes` : 'Carteira completa'}
        actions={(
          <div className="relative">
            <Sym.search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              value={search}
              onChange={(event) => setSearchFilter(event.target.value)}
              placeholder="Nome, município ou contato"
              aria-label="Buscar clientes"
              className="w-[260px] border-0 bg-fill/[0.12] pl-8"
            />
          </div>
        )}
      />

      <KpiGrid label="Visão geral da carteira">
        <KpiCard label="Total da base" icon={Sym.building} tone="blue" value={totals.all} to={kpiHref('all')} />
        <KpiCard label="Operação ativa" icon={Sym.check_circle} tone="green" value={totals.active} foot={`${activePercent}% da base`} to={kpiHref('active')} />
        <KpiCard label="Em onboarding" icon={Sym.flag} tone="indigo" value={totals.onboarding} foot={`${totals.pilot} em piloto`} to={kpiHref('onboarding')} />
        <KpiCard label="Exigem atenção" icon={Sym.warn} tone="orange" value={totals.suspended} foot="Suspensos, requer revisão" to={kpiHref('suspended')} />
      </KpiGrid>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Situação da carteira"
          value={status}
          onChange={setStatusFilter}
          options={statusFilters.map((filter) => ({ value: filter.value, label: filter.label }))}
        />
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">UF</span>
          <div className="min-w-[120px]">
            <label htmlFor="clientes-filtro-uf" className="sr-only">Filtrar por UF</label>
            <BrazilStateSelect id="clientes-filtro-uf" value={uf} onValueChange={setUfFilter} includeAll />
          </div>
          <Popover>
            <PopoverTrigger asChild>
              <Button type="button" variant="secondary" size="icon" aria-label={activeFilterCount > 0 ? `Mais filtros (${activeFilterCount} ativos)` : 'Mais filtros'}><Sym.filter /></Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[min(340px,calc(100vw-2rem))] space-y-4">
              <p className="font-semibold">Mais filtros</p>
              {uf && (
                <div>
                  <label htmlFor="clientes-filtro-municipio" className="mb-1 block text-sm font-medium">Município</label>
                  <BrazilMunicipalityPicker id="clientes-filtro-municipio" uf={uf} value={municipio} onValueChange={setMunicipioFilter} includeAll allValue="" allLabel="Todos os municípios" placeholder="Todos os municípios" />
                </div>
              )}
              <div>
                <p className="mb-1 text-sm font-medium">Atividade</p>
                <Segmented
                  label="Atividade recente"
                  value={activityPreset}
                  onChange={setActivityPresetFilter}
                  options={activityPresets.map((preset) => ({ value: preset.value, label: preset.label }))}
                />
              </div>
              {activeFilterCount > 0 && (
                <Button variant="ghost" className="w-full" onClick={clearFilters}><FilterX />Limpar filtros ({activeFilterCount})</Button>
              )}
            </PopoverContent>
          </Popover>
        </div>
      </div>

      <AsyncBoundary
        loading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        empty={Boolean(query.data && !query.data.items.length)}
        emptyTitle="Nenhum cliente encontrado"
        emptyDescription="Ajuste os filtros ou crie o primeiro cliente para iniciar a implantação."
      >
        {query.data && query.data.items.length > 0 ? (
          <div className="flex flex-col items-start gap-5 xl:flex-row">
            <div className="w-full min-w-0 flex-1 overflow-hidden rounded-lg bg-card shadow-card">
              <Table className="min-w-[560px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Plano</TableHead>
                    <TableHead className="text-right">Usuários</TableHead>
                    <TableHead>Última atividade</TableHead>
                    <TableHead>Situação</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleItems.map((customer) => (
                    <TableRow
                      key={customer.customer_id}
                      data-state={customer.customer_id === inspectedId ? 'selected' : undefined}
                      className={cn('cursor-pointer', customer.customer_id === inspectedId && 'bg-accent hover:bg-accent')}
                      onClick={() => setInspectedId(customer.customer_id)}
                    >
                      <TableCell>
                        <Link
                          className="block max-w-[300px] truncate font-medium hover:text-primary"
                          to={customerDetailPath(customer.customer_id)}
                          onClick={(event) => event.stopPropagation()}
                        >
                          {customer.display_name}
                        </Link>
                        <p className="max-w-[300px] truncate text-xs leading-4 text-muted-foreground">
                          {customer.kind === 'organization' ? 'Prefeitura' : 'Individual'}
                          {customer.municipality_name || customer.state_code ? ` · ${customer.municipality_name ?? ''}${customer.state_code ? ` (${customer.state_code})` : ''}` : ''}
                        </p>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{customer.plan_name || 'Sem plano'}</TableCell>
                      <TableCell className="text-right tabular-nums">{customer.active_users}</TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{formatActivity(customer.last_activity_at)}</TableCell>
                      <TableCell><CustomerStatusBadge value={customer.status} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <div className="flex items-center justify-between gap-4 border-t border-hairline px-4 py-3">
                <p className="text-[13px] text-muted-foreground">
                  {query.data.offset + 1}–{Math.min(query.data.offset + query.data.items.length, query.data.total)} de {query.data.total}
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    size="icon"
                    disabled={query.isFetching || page <= 0}
                    onClick={() => setPageFilter(Math.max(0, page - 1))}
                    aria-label="Página anterior"
                  >
                    <ChevronLeft />
                  </Button>
                  <Button
                    variant="secondary"
                    size="icon"
                    disabled={query.isFetching || page + 1 >= pageCount}
                    onClick={() => setPageFilter(Math.min(pageCount - 1, page + 1))}
                    aria-label="Próxima página"
                  >
                    <ChevronRight />
                  </Button>
                </div>
              </div>
            </div>
            {inspected && (
              <Inspector
                title={inspected.display_name}
                onClose={() => setInspectedId(null)}
                footer={(
                  <>
                    <Button asChild>
                      <Link to={customerDetailPath(inspected.customer_id)}>Abrir ficha completa</Link>
                    </Button>
                    {inspected.contact_email && (
                      <Button asChild variant="secondary">
                        <a href={`mailto:${inspected.contact_email}`}>Enviar mensagem</a>
                      </Button>
                    )}
                    {inspected.kind === 'individual' && <InspectorPasswordButton customer={inspected} />}
                  </>
                )}
              >
                <InspectorSection>
                  <div className="flex items-center gap-3">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground" aria-hidden="true">
                      {inspected.kind === 'organization' ? <Sym.building className="h-5 w-5" /> : <Sym.person className="h-5 w-5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[17px] font-semibold leading-6">{inspected.display_name}</p>
                      <p className="text-sm text-muted-foreground">{inspected.kind === 'organization' ? 'Organização municipal' : 'Conta individual'}</p>
                    </div>
                    <ActionMenu
                      label="Mais ações do cliente"
                      items={[{
                        label: 'Copiar identificador',
                        icon: Copy,
                        onSelect: () => {
                          void navigator.clipboard?.writeText(inspected.customer_id);
                          toast.success('Identificador copiado.');
                        },
                      }]}
                    />
                  </div>
                  <div className="mt-3"><CustomerStatusBadge value={inspected.status} /></div>
                </InspectorSection>
                <InspectorSection title="Conta e plano">
                  <dl className="space-y-2">
                    <InspectorField label="Município">{[inspected.municipality_name, inspected.state_code].filter(Boolean).join(' · ') || '—'}</InspectorField>
                    <InspectorField label="Plano">{inspected.plan_name || 'Sem plano'}</InspectorField>
                    <InspectorField label="Usuários ativos">{inspected.active_users}</InspectorField>
                    <InspectorField label="Última atividade">{formatActivity(inspected.last_activity_at)}</InspectorField>
                  </dl>
                </InspectorSection>
                <InspectorSection title="Contato principal">
                  <dl className="space-y-2">
                    <InspectorField label="Nome">{inspected.contact_name || '—'}</InspectorField>
                    <InspectorField label="E-mail">{inspected.contact_email || '—'}</InspectorField>
                  </dl>
                </InspectorSection>
              </Inspector>
            )}
          </div>
        ) : null}
      </AsyncBoundary>

      <OrganizationFormDialog
        open={creatingOrganization}
        onClose={() => updateParams((next) => next.delete('novo'), true)}
        onSaved={(customerId) => navigate(customerDetailPath(customerId))}
      />
      <IndividualClientDialog
        open={creatingIndividual}
        onClose={() => updateParams((next) => next.delete('novo'), true)}
        onSaved={(customerId) => navigate(customerDetailPath(customerId))}
      />
    </div>
  );
}

function InspectorPasswordButton({ customer }: { customer: CustomerRecord }) {
  const allowed = useCanChangeClientPassword(customer.subject_id);
  const [open, setOpen] = useState(false);
  if (!allowed) return null;
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Trocar senha</Button>
      <ChangeClientPasswordDialog
        open={open}
        customerId={customer.customer_id}
        person={{ userId: customer.subject_id, name: customer.display_name, email: customer.contact_email }}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
