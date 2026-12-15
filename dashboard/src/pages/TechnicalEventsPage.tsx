import { useDeferredValue, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { FilterX, RefreshCw } from 'lucide-react';
import { Sym, type IconComponent } from '@/components/icons/TcsSymbols';
import { ToolbarActions, ToolbarSearch } from '@/components/layout/Toolbar';
import { KpiCard, KpiGrid } from '@/components/ui/KpiCard';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/Popover';
import { Segmented } from '@/components/ui/Segmented';
import { PageHeader } from '@/components/domain/PageHeader';
import { StatusBadge } from '@/components/domain/Badges';
import { AsyncBoundary } from '@/components/states/AsyncBoundary';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/Table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/Select';
import { jsonArray, jsonObject, jsonString } from '@/lib/json';
import { customerDetailPath } from '@/lib/customerRoutes';
import { ptBrLabel } from '@/lib/ptBrLabels';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import type { Json } from '@/types/supabase';

interface EventRow {
  id: string;
  version: string | null;
  platform: string;
  category: string;
  severity: string;
  correlation: string | null;
  summary: string;
  occurredAt: string;
  customerId: string | null;
  customerName: string | null;
}

const pageCopy = {
  sync: {
    eyebrow: 'Operação técnica',
    description: 'Sincronização, armazenamento e logs do aplicativo, por cliente, versão e plataforma.',
    Icon: Sym.sync,
  },
  storage: {
    eyebrow: 'Infraestrutura de dados',
    description: 'Observe gravações, uploads e falhas de persistência sem expor conteúdo sensível.',
    Icon: Sym.layers,
  },
  logs: {
    eyebrow: 'Observabilidade',
    description: 'Investigue eventos sanitizados com correlação, severidade e contexto operacional.',
    Icon: Sym.terminal,
  },
} as const;

export function TechnicalEventsPage({
  category: fixedCategory,
  title,
}: {
  category?: string;
  title: string;
}) {
  const { can, user, profile } = useAuth();
  const page = pageCopy[fixedCategory === 'sync' ? 'sync' : fixedCategory === 'storage' ? 'storage' : 'logs'];
  const [search, setSearch] = useState('');
  const [version, setVersion] = useState('');
  const [platform, setPlatform] = useState('all');
  const [category, setCategory] = useState(fixedCategory || 'all');
  const [severity, setSeverity] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** A busca da barra aceita ID do cliente ou versão: "1.4.0" vai para versão, o resto para cliente. */
  const searchIsVersion = /^v?\d+(\.\d+)+/i.test(search.trim());
  const customer = searchIsVersion ? '' : search.trim();
  const deferredCustomer = useDeferredValue(customer);
  const deferredVersion = useDeferredValue(searchIsVersion ? search.trim().replace(/^v/i, '') : version);
  const invalidDateRange = Boolean(from && to && from > to);

  const query = useQuery({
    queryKey: ['technical-events', user?.id, profile?.role, fixedCategory || 'logs', deferredCustomer, deferredVersion, platform, category, severity, from, to],
    enabled: !invalidDateRange,
    queryFn: async () => {
      const fetchSeverity = async (value: string | undefined) => {
        const { data, error } = await supabase.rpc('list_internal_technical_events', {
          p_customer_id: deferredCustomer || undefined,
          p_version: deferredVersion || undefined,
          p_platform: platform === 'all' ? undefined : platform,
          p_category: category === 'all' ? undefined : category,
          p_severity: value,
          p_from: from ? new Date(from).toISOString() : undefined,
          p_to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined,
          p_limit: 250,
        });
        if (error) throw error;
        return jsonArray(data).map(parseTechnicalEvent).filter((event): event is EventRow => event !== null);
      };
      // O servidor filtra uma severidade por vez: "Erros" junta erro e crítico, como o cartão conta.
      if (severity !== 'errors') return fetchSeverity(severity === 'all' ? undefined : severity);
      const [errors, critical] = await Promise.all([fetchSeverity('error'), fetchSeverity('critical')]);
      return [...critical, ...errors]
        .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
        .slice(0, 250);
    },
  });

  const metrics = useMemo(() => {
    const events = invalidDateRange ? [] : query.data ?? [];
    return {
      total: events.length,
      critical: events.filter((event) => ['error', 'critical'].includes(event.severity)).length,
      warnings: events.filter((event) => event.severity === 'warning').length,
      customers: new Set(events.map((event) => event.customerId).filter(Boolean)).size,
    };
  }, [invalidDateRange, query.data]);

  const selectedEvent = query.data?.find((event) => event.id === selectedId) ?? null;
  const moreFilters = [version, platform !== 'all', from, to].filter(Boolean).length;
  const hasFilters = Boolean(search || moreFilters || severity !== 'all' || category !== (fixedCategory || 'all'));
  function clearFilters() {
    setSearch('');
    setVersion('');
    setPlatform('all');
    setCategory(fixedCategory || 'all');
    setSeverity('all');
    setFrom('');
    setTo('');
  }

  return (
    <div className="page-stack">
      <ToolbarActions>
        <ToolbarSearch value={search} onChange={setSearch} label="Buscar por ID do cliente ou versão" placeholder="ID do cliente ou versão" />
        <Button disabled={query.isFetching || invalidDateRange} onClick={() => void query.refetch()}>
          <RefreshCw className={query.isFetching ? 'h-4 w-4 animate-spin motion-reduce:animate-none' : 'h-4 w-4'} />
          {query.isFetching ? 'Atualizando…' : 'Atualizar'}
        </Button>
      </ToolbarActions>
      <PageHeader title={title} description={page.description} />

      <TechnicalPulse metrics={metrics} primaryIcon={page.Icon} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[20px] font-semibold leading-[25px]">Eventos</h2>
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
          <Segmented
            label="Filtrar categoria"
            className="max-w-full sm:flex"
            value={category}
            onChange={setCategory}
            options={[
              { value: 'all', label: 'Todas' },
              { value: 'sync', label: 'Sincronização' },
              { value: 'storage', label: 'Armazenamento' },
              { value: 'runtime', label: 'Logs do app' },
              ...(['all', 'sync', 'storage', 'runtime'].includes(category) ? [] : [{ value: category, label: ptBrLabel(category) }]),
            ]}
          />
          <Segmented
            label="Filtrar severidade"
            className="max-w-full sm:flex"
            value={severity}
            onChange={setSeverity}
            options={[
              { value: 'all', label: 'Todas' },
              { value: 'errors', label: 'Erros' },
              { value: 'warning', label: 'Avisos' },
              ...(['all', 'errors', 'warning'].includes(severity) ? [] : [{ value: severity, label: ptBrLabel(severity) }]),
            ]}
          />
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="secondary" size="sm">
                <Sym.sliders className="!size-4" aria-hidden="true" />
                Mais filtros{moreFilters ? ` · ${moreFilters}` : ''}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" collisionPadding={8} className="w-[300px] space-y-3">
              <Input value={version} disabled={searchIsVersion} onChange={(event) => setVersion(event.target.value)} placeholder="Versão do app" aria-label="Filtrar versão" />
              <Select value={severity} onValueChange={setSeverity}>
                <SelectTrigger aria-label="Severidade"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas as severidades</SelectItem>
                  <SelectItem value="errors">Erros e críticos</SelectItem>
                  {['critical', 'error', 'warning', 'info', 'debug'].map((item) => <SelectItem key={item} value={item}>{item === 'error' ? 'Só erro (sem crítico)' : ptBrLabel(item)}</SelectItem>)}
                </SelectContent>
              </Select>
              <FilterSelect label="Filtrar plataforma" value={platform} onValueChange={setPlatform} values={['android', 'ios', 'web', 'server', 'unknown']} all="Todas as plataformas" />
              <div className="grid grid-cols-2 gap-2">
                <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} aria-label="Data inicial" />
                <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} aria-label="Data final" />
              </div>
            </PopoverContent>
          </Popover>
          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <FilterX className="h-4 w-4" />
              Limpar
            </Button>
          )}
        </div>
      </div>

      {invalidDateRange ? (
        <p role="alert" className="rounded-lg border border-warning/30 bg-warning-soft p-4 text-sm text-foreground">
          A data inicial deve ser anterior ou igual à data final. Corrija o período para consultar eventos.
        </p>
      ) : null}

      <AsyncBoundary
        loading={!invalidDateRange && query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        empty={Boolean(!invalidDateRange && query.data && !query.data.length)}
        emptyTitle="Nenhum evento persistido"
        emptyDescription="A fonte respondeu sem eventos para os filtros selecionados."
      >
        {!invalidDateRange && query.data && (
          <section aria-label={`Eventos de ${title.toLowerCase()}`}>
            <Card className="overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Severidade</TableHead>
                    <TableHead>Evento</TableHead>
                    <TableHead className="hidden md:table-cell">Categoria</TableHead>
                    <TableHead className="hidden md:table-cell">Plataforma</TableHead>
                    <TableHead>Quando</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {query.data.map((event) => (
                    <TableRow key={event.id} className="cursor-pointer" onClick={() => setSelectedId(event.id)}>
                      <TableCell><StatusBadge value={event.severity} /></TableCell>
                      <TableCell className="max-w-[420px]">
                        <Button type="button" variant="link" className="h-auto justify-start whitespace-normal p-0 text-left font-medium text-foreground" onClick={(click) => { click.stopPropagation(); setSelectedId(event.id); }}>
                          {event.summary}
                        </Button>
                        {event.customerName && <span className="block text-xs text-muted-foreground">{event.customerName}</span>}
                      </TableCell>
                      <TableCell className="hidden md:table-cell">{ptBrLabel(event.category)}</TableCell>
                      <TableCell className="hidden md:table-cell">{ptBrLabel(event.platform)}</TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground"><time dateTime={event.occurredAt}>{new Date(event.occurredAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</time></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          </section>
        )}
      </AsyncBoundary>

      <Dialog open={selectedEvent !== null} onOpenChange={(open) => { if (!open) setSelectedId(null); }}>
        <DialogContent>
          {selectedEvent && (
            <>
              <DialogHeader>
                <DialogTitle>Evento técnico</DialogTitle>
                <DialogDescription>{selectedEvent.summary}</DialogDescription>
              </DialogHeader>
              <dl className="grid grid-cols-[130px_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
                <dt className="text-muted-foreground">Severidade</dt><dd><StatusBadge value={selectedEvent.severity} /></dd>
                <dt className="text-muted-foreground">Identificador</dt><dd className="break-all font-mono text-xs">{selectedEvent.correlation || selectedEvent.id}</dd>
                <dt className="text-muted-foreground">Cliente</dt><dd>{selectedEvent.customerName || '—'}</dd>
                <dt className="text-muted-foreground">Plataforma</dt><dd>{ptBrLabel(selectedEvent.platform)}</dd>
                <dt className="text-muted-foreground">Versão do app</dt><dd>{selectedEvent.version || '—'}</dd>
                <dt className="text-muted-foreground">Ocorreu em</dt><dd>{new Date(selectedEvent.occurredAt).toLocaleString('pt-BR')}</dd>
              </dl>
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" onClick={() => { void navigator.clipboard?.writeText(selectedEvent.correlation || selectedEvent.id); toast.success('Identificador copiado.'); }}>Copiar ID</Button>
                {selectedEvent.customerId && can('customer.read') && (
                  <Button asChild><Link to={customerDetailPath(selectedEvent.customerId)}>Abrir cliente</Link></Button>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function parseTechnicalEvent(value: Json): EventRow | null {
  const row = jsonObject(value);
  const id = jsonString(row?.id) || jsonString(row?.event_key);
  const summary = jsonString(row?.summary);
  const occurredAt = jsonString(row?.occurred_at);
  const platform = jsonString(row?.platform);
  const category = jsonString(row?.category);
  const severity = jsonString(row?.severity);
  if (!id || !summary || !occurredAt || !platform || !category || !severity || Number.isNaN(new Date(occurredAt).getTime())) {
    return null;
  }
  return {
    id,
    version: jsonString(row?.app_version),
    platform,
    category,
    severity,
    correlation: jsonString(row?.correlation_id),
    summary,
    occurredAt,
    customerId: jsonString(row?.customer_id),
    customerName: jsonString(row?.customer_name),
  };
}

function TechnicalPulse({
  metrics,
  primaryIcon,
}: {
  metrics: { total: number; critical: number; warnings: number; customers: number };
  primaryIcon: IconComponent;
}) {
  return (
    <KpiGrid label="Panorama técnico">
      <KpiCard label="Eventos retornados" value={metrics.total} icon={primaryIcon} tone="blue" />
      <KpiCard label="Erros" value={metrics.critical} icon={Sym.warn} tone="red" />
      <KpiCard label="Avisos" value={metrics.warnings} icon={Sym.info} tone="orange" />
      <KpiCard label="Clientes afetados" value={metrics.customers} icon={Sym.building} tone="indigo" />
    </KpiGrid>
  );
}

function FilterSelect({
  label,
  value,
  onValueChange,
  values,
  all,
}: {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  values: string[];
  all: string;
}) {
  return (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger aria-label={label}><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{all}</SelectItem>
        {values.map((item) => <SelectItem key={item} value={item}>{ptBrLabel(item)}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
