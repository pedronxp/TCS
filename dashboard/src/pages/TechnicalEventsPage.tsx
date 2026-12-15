import { useDeferredValue, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Database,
  FilterX,
  RefreshCw,
  ScrollText,
} from 'lucide-react';
import { PageHeader } from '@/components/domain/PageHeader';
import { StatusBadge } from '@/components/domain/Badges';
import { AsyncBoundary } from '@/components/states/AsyncBoundary';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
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
    Icon: RefreshCw,
  },
  storage: {
    eyebrow: 'Infraestrutura de dados',
    description: 'Observe gravações, uploads e falhas de persistência sem expor conteúdo sensível.',
    Icon: Database,
  },
  logs: {
    eyebrow: 'Observabilidade',
    description: 'Investigue eventos sanitizados com correlação, severidade e contexto operacional.',
    Icon: ScrollText,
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
  const [customer, setCustomer] = useState('');
  const [version, setVersion] = useState('');
  const [platform, setPlatform] = useState('all');
  const [category, setCategory] = useState(fixedCategory || 'all');
  const [severity, setSeverity] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const deferredCustomer = useDeferredValue(customer);
  const deferredVersion = useDeferredValue(version);
  const invalidDateRange = Boolean(from && to && from > to);

  const query = useQuery({
    queryKey: ['technical-events', user?.id, profile?.role, fixedCategory || 'logs', deferredCustomer, deferredVersion, platform, category, severity, from, to],
    enabled: !invalidDateRange,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_internal_technical_events', {
        p_customer_id: deferredCustomer || undefined,
        p_version: deferredVersion || undefined,
        p_platform: platform === 'all' ? undefined : platform,
        p_category: category === 'all' ? undefined : category,
        p_severity: severity === 'all' ? undefined : severity,
        p_from: from ? new Date(from).toISOString() : undefined,
        p_to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined,
        p_limit: 250,
      });
      if (error) throw error;
      return jsonArray(data).map(parseTechnicalEvent).filter((event): event is EventRow => event !== null);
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
  const hasFilters = Boolean(customer || version || platform !== 'all' || severity !== 'all' || from || to || (!fixedCategory && category !== 'all'));
  function clearFilters() {
    setCustomer('');
    setVersion('');
    setPlatform('all');
    setCategory(fixedCategory || 'all');
    setSeverity('all');
    setFrom('');
    setTo('');
  }

  return (
    <div className="page-stack">
      <PageHeader
        title={title}
        description={page.description}
        actions={(
          <Button variant="outline" disabled={query.isFetching || invalidDateRange} onClick={() => void query.refetch()}>
            <RefreshCw className={query.isFetching ? 'h-4 w-4 animate-spin motion-reduce:animate-none' : 'h-4 w-4'} />
            {query.isFetching ? 'Atualizando…' : 'Atualizar'}
          </Button>
        )}
      />

      <TechnicalPulse metrics={metrics} primaryIcon={page.Icon} />

      <Card className="shadow-none">
        <CardHeader className="flex-row items-center justify-between gap-3">
          <div>
            <CardTitle>Filtros da investigação</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Os filtros valem só para esta página.
            </p>
          </div>
          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <FilterX className="h-4 w-4" />
              Limpar
            </Button>
          )}
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Input value={customer} onChange={(event) => setCustomer(event.target.value)} placeholder="ID do cliente" aria-label="Filtrar cliente" />
          <Input value={version} onChange={(event) => setVersion(event.target.value)} placeholder="Versão do app" aria-label="Filtrar versão" />
          <FilterSelect label="Filtrar plataforma" value={platform} onValueChange={setPlatform} values={['android', 'ios', 'web', 'server', 'unknown']} all="Todas as plataformas" />
          {!fixedCategory && <FilterSelect label="Filtrar categoria" value={category} onValueChange={setCategory} values={['version', 'build', 'sync', 'storage', 'runtime', 'configuration']} all="Todas as categorias" />}
          <FilterSelect label="Filtrar severidade" value={severity} onValueChange={setSeverity} values={['debug', 'info', 'warning', 'error', 'critical']} all="Todas as severidades" />
          <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} aria-label="Data inicial" />
          <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} aria-label="Data final" />
        </CardContent>
      </Card>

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
            <Card className="overflow-hidden shadow-none">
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
                        <button type="button" className="text-left font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring" onClick={(click) => { click.stopPropagation(); setSelectedId(event.id); }}>
                          {event.summary}
                        </button>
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
  primaryIcon: PrimaryIcon,
}: {
  metrics: { total: number; critical: number; warnings: number; customers: number };
  primaryIcon: typeof RefreshCw;
}) {
  const indicators = [
    { label: 'Eventos retornados', value: metrics.total, icon: PrimaryIcon, tone: 'bg-info-soft text-info' },
    { label: 'Erros', value: metrics.critical, icon: AlertTriangle, tone: 'bg-destructive-soft text-destructive' },
    { label: 'Avisos', value: metrics.warnings, icon: Boxes, tone: 'bg-warning-soft text-warning' },
    { label: 'Clientes afetados', value: metrics.customers, icon: CheckCircle2, tone: 'bg-success-soft text-success' },
  ];
  return (
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Panorama técnico">
      {indicators.map(({ label, value, icon: Icon, tone }) => (
        <div key={label} className="rounded-lg border border-border bg-card p-4">
          <span className={`grid h-9 w-9 place-items-center rounded-lg ${tone}`}><Icon className="h-[18px] w-[18px]" aria-hidden="true" /></span>
          <p className="mt-3 text-xs font-semibold text-muted-foreground">{label}</p>
          <p className="mt-1 text-2xl font-bold tabular-nums tracking-[-0.02em]">{value}</p>
        </div>
      ))}
    </section>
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
