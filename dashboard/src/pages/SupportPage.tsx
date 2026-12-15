import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Filter, Send } from 'lucide-react';
import { PageHeader } from '@/components/domain/PageHeader';
import { Sym } from '@/components/icons/TcsSymbols';
import { AsyncBoundary, AsyncError, AsyncLoading } from '@/components/states/AsyncBoundary';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/Select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/Table';
import { Inspector, InspectorSection } from '@/components/ui/Inspector';
import { KpiCard, KpiGrid } from '@/components/ui/KpiCard';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/Popover';
import { Segmented } from '@/components/ui/Segmented';
import { Textarea } from '@/components/ui/Textarea';
import { useAuth } from '@/contexts/AuthContext';
import { useAdministrativeMutation } from '@/hooks/useAdministrativeMutation';
import { useCustomers } from '@/hooks/useCustomers';
import { jsonArray, jsonBoolean, jsonNumber, jsonObject, jsonString } from '@/lib/json';
import { ptBrLabel } from '@/lib/ptBrLabels';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';

interface Ticket {
  id: string;
  code: string;
  subject: string;
  description: string;
  category: string;
  priority: string;
  status: string;
  assignedTo: string | null;
  assignedName: string | null;
  responseDue: string | null;
  resolutionDue: string | null;
  escalateAt: string | null;
  createdAt: string;
  customerId: string | null;
  customerName: string;
  planId: string | null;
  planName: string | null;
  breached: boolean;
  escalated: boolean;
}

interface Queue {
  items: Ticket[];
  total: number;
  assignees: { id: string; name: string }[];
}

function parseQueue(value: import('@/types/supabase').Json | null): Queue {
  const root = jsonObject(value);
  return {
    total: jsonNumber(root?.total) || 0,
    items: jsonArray(root?.items).map(jsonObject).filter(Boolean).map((row) => ({
      id: jsonString(row?.id) || '',
      code: jsonString(row?.public_code) || '',
      subject: jsonString(row?.subject) || '',
      description: jsonString(row?.description) || '',
      category: jsonString(row?.category) || '',
      priority: jsonString(row?.priority) || 'normal',
      status: jsonString(row?.status) || 'open',
      assignedTo: jsonString(row?.assigned_to),
      assignedName: jsonString(row?.assigned_to_name),
      responseDue: jsonString(row?.response_due_at),
      resolutionDue: jsonString(row?.resolution_due_at),
      escalateAt: jsonString(row?.escalate_at),
      createdAt: jsonString(row?.created_at) || new Date(0).toISOString(),
      customerId: jsonString(row?.customer_id),
      customerName: jsonString(row?.customer_name) || 'Conta individual',
      planId: jsonString(row?.plan_id),
      planName: jsonString(row?.plan_name),
      breached: jsonBoolean(row?.sla_breached) || false,
      escalated: jsonBoolean(row?.escalated) || false,
    })),
    assignees: jsonArray(root?.assignees).map(jsonObject).filter(Boolean).map((row) => ({
      id: jsonString(row?.id) || '',
      name: jsonString(row?.name) || 'Staff',
    })),
  };
}

export function SupportPage() {
  const { can, user, profile } = useAuth();
  const [view, setView] = useState<'board' | 'list' | 'metrics'>('list');
  const [segment, setSegment] = useState<Segment>('open');
  const [search, setSearch] = useState('');
  const [customer, setCustomer] = useState('');
  const [plan, setPlan] = useState('');
  const [priority, setPriority] = useState('');
  const [status, setStatus] = useState('');
  const [assignee, setAssignee] = useState('');
  const [sla, setSla] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const customers = useCustomers('', '', 0, Number.MAX_SAFE_INTEGER);
  const plans = useQuery({
    queryKey: ['support-plans', user?.id, profile?.role],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as (fn: string, args?: Record<string, never>) => PromiseLike<{ data: Array<{ id: string; name: string }> | null; error: { message: string } | null }>)('list_internal_support_plan_options');
      if (error) throw error;
      return data ?? [];
    },
  });
  const query = useQuery({
    queryKey: ['support-queue', user?.id, profile?.role, search, customer, plan, priority, status, assignee, sla],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_internal_support_queue', {
        p_search: search || undefined,
        p_customer_id: customer || undefined,
        p_plan_id: plan || undefined,
        p_priority: priority || undefined,
        p_status: status || undefined,
        p_assignee_id: assignee || undefined,
        p_sla: sla || undefined,
        p_limit: 100,
        p_offset: 0,
      });
      if (error) throw error;
      return parseQueue(data);
    },
  });
  const mutation = useAdministrativeMutation<{ id: string; action: string; value: string; message: string }, unknown>({
    mutationFn: async (value, operationId) => {
      const { data, error } = await supabase.rpc('mutate_internal_support_ticket', {
        p_ticket_id: value.id,
        p_action: value.action,
        p_value: value.value,
        p_message: value.message,
        p_operation_id: operationId,
      });
      if (error) throw error;
      return data;
    },
    invalidate: [['support-queue'], ['support-events'], ['audit-timeline'], ['internal-dashboard']],
  });

  const tickets = useMemo(() => query.data?.items ?? [], [query.data]);
  const summary = useMemo(() => supportSummary(tickets), [tickets]);
  const selected = tickets.find((item) => item.id === selectedId) || null;
  const listItems = useMemo(() => sortBySla(tickets.filter((ticket) => inSegment(ticket, segment, user?.id))), [tickets, segment, user?.id]);
  const updatedAt = query.dataUpdatedAt
    ? new Date(query.dataUpdatedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : null;

  async function update(id: string, action: string, value = '', message = '') {
    const result = await mutation.mutateAsync({ id, action, value, message });
    if (!result.ok) throw new Error(result.error);
  }

  function clearFilters() {
    setSearch('');
    setCustomer('');
    setPlan('');
    setPriority('');
    setStatus('');
    setAssignee('');
    setSla('');
  }

  return (
    <section className="page-stack">
      <PageHeader
        title="Suporte"
        description={`Fila por prioridade e prazo${updatedAt ? ` · atualizada às ${updatedAt}` : ''}`}
        actions={(
          <>
            <div className="relative">
              <Sym.search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Código ou assunto"
                aria-label="Buscar chamado"
                className="w-[220px] border-0 bg-fill/[0.12] pl-8"
              />
            </div>
            <FilterPopover
              plan={plan}
              setPlan={setPlan}
              priority={priority}
              setPriority={setPriority}
              status={status}
              setStatus={setStatus}
              assignee={assignee}
              setAssignee={setAssignee}
              sla={sla}
              setSla={setSla}
              plans={plans.data ?? []}
              assignees={query.data?.assignees ?? []}
              onClear={clearFilters}
            />
          </>
        )}
      />

      <AsyncBoundary
        loading={query.isLoading || customers.isLoading || plans.isLoading}
        error={query.error || customers.error || plans.error}
        onRetry={() => {
          void Promise.all([query.refetch(), customers.refetch(), plans.refetch()]);
        }}
        empty={Boolean(query.data && !tickets.length)}
        emptyTitle="Fila vazia"
        emptyDescription="Nenhum chamado corresponde aos filtros."
      >
        <div className="flex flex-col items-start gap-5 xl:flex-row">
        <div className="w-full min-w-0 flex-1 space-y-5">
        <KpiGrid label="Panorama de suporte" className="lg:grid-cols-3 max-lg:[&>*:last-child]:col-span-2">
          <KpiCard label="Abertos" icon={Sym.tray} tone="blue" value={summary.open.length} foot={`${query.data?.total ?? 0} na fila`} />
          <KpiCard label="Próximos do SLA" icon={Sym.clock} tone="orange" value={summary.nearSla.length} foot="Vencem em menos de 4 h" />
          <KpiCard
            label="SLA violado"
            icon={Sym.warn}
            tone="red"
            value={summary.open.filter((ticket) => ticket.breached).length}
            foot={`${summary.open.filter((ticket) => ticket.escalated).length} escalados`}
          />
        </KpiGrid>

        <div className="flex flex-wrap items-center justify-between gap-3">
          {view === 'list' ? (
            <Segmented
              label="Situação da fila"
              value={segment}
              onChange={setSegment}
              options={[
                { value: 'open', label: 'Abertos' },
                { value: 'mine', label: 'Meus' },
                { value: 'waiting', label: 'Aguardando' },
                { value: 'resolved', label: 'Resolvidos' },
              ]}
            />
          ) : <span />}
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              label="Visualização da fila"
              value={view}
              onChange={setView}
              options={[
                { value: 'list', label: 'Lista' },
                { value: 'board', label: 'Quadro' },
                { value: 'metrics', label: 'Métricas' },
              ]}
            />
            <Select value={customer || 'all'} onValueChange={(value) => setCustomer(value === 'all' ? '' : value)}>
              <SelectTrigger aria-label="Cliente" className="h-7 w-auto min-w-[170px] text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os clientes</SelectItem>
                {(customers.data?.items ?? []).map((item) => <SelectItem key={item.customer_id} value={item.customer_id}>{item.display_name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>

        {view === 'board' && (
          <div className="grid gap-6 2xl:grid-cols-[minmax(0,810px)_260px]">
            <div>
              <h2 className="text-[17px] font-bold">Fila por prioridade</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                O layout separa risco, espera e trabalho ativo sem alterar o estado persistido.
              </p>
              <div className="mt-6 grid gap-4 md:grid-cols-3">
                <TicketColumn title="Risco de SLA" tickets={summary.risk} tone="danger" onSelect={setSelectedId} />
                <TicketColumn title="Aguardando cliente" tickets={summary.waiting} tone="warning" onSelect={setSelectedId} />
                <TicketColumn title="Em atendimento" tickets={summary.inProgress} tone="info" onSelect={setSelectedId} />
              </div>
            </div>
            <SlaTower tickets={summary.open} />
          </div>
        )}

        {view === 'list' && (
          <TicketList tickets={listItems} selectedId={selectedId} onSelect={setSelectedId} canWrite={can('support.write')} />
        )}

        {view === 'metrics' && (
          <div className="grid gap-5 lg:grid-cols-2">
            <SlaTower tickets={summary.open} />
            <Card className="shadow-none">
              <CardContent className="p-6">
                <h2 className="text-[17px] font-bold">Distribuição da fila</h2>
                <dl className="mt-5 space-y-4">
                  <MetricRow label="Risco de SLA" value={summary.risk.length} />
                  <MetricRow label="Aguardando cliente" value={summary.waiting.length} />
                  <MetricRow label="Em atendimento" value={summary.inProgress.length} />
                  <MetricRow label="Total retornado" value={tickets.length} />
                </dl>
              </CardContent>
            </Card>
          </div>
        )}
        </div>
        {selected && (
        <TicketInspector
          ticket={selected}
          assignees={query.data?.assignees || []}
          currentUserId={user?.id ?? null}
          busy={mutation.isPending}
          canWrite={can('support.write')}
          onClose={() => setSelectedId(null)}
          onUpdate={update}
        />
        )}
        </div>
      </AsyncBoundary>
    </section>
  );
}

function TicketColumn({
  title,
  tickets,
  tone,
  onSelect,
}: {
  title: string;
  tickets: Ticket[];
  tone: 'danger' | 'warning' | 'info';
  onSelect: (id: string) => void;
}) {
  const line = { danger: 'bg-destructive', warning: 'bg-warning', info: 'bg-primary' };
  return (
    <section className="min-h-[518px] rounded-lg border border-border/85 bg-muted/45 p-3">
      <div className="flex items-center justify-between px-1 py-2">
        <h3 className="flex items-center gap-2 text-[13px] font-bold"><span className={cn('h-2 w-2 rounded-full', line[tone])} />{title}</h3>
        <span className="rounded-full bg-card px-3 py-1 text-[11px] font-semibold tabular-nums">{tickets.length}</span>
      </div>
      <div className="mt-3 space-y-4">
        {tickets.slice(0, 4).map((ticket) => (
          <div key={ticket.id}>
            <button
              className="w-full rounded-lg border border-border/85 bg-card p-4 text-left transition-[border-color,transform] duration-150 ease-out hover:border-primary/40 active:scale-[0.98] focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transform-none"
              onClick={() => onSelect(ticket.id)}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-[10px] font-semibold text-muted-foreground">{ticket.code}</span>
                <TicketBadge kind="priority" value={ticket.priority} />
              </div>
              <p className="mt-4 text-xs font-semibold">{ticket.customerName}</p>
              <p className="mt-2 text-[13px] leading-5">{ticket.subject}</p>
              <div className="mt-5 flex items-center justify-between gap-3">
                <span className="flex items-center gap-2">
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-info-soft text-[9px] font-bold text-info">
                    {initials(ticket.assignedName)}
                  </span>
                  <span className="text-[10px] font-semibold text-foreground">
                    {ticket.breached ? 'SLA violado' : timeUntil(ticket.responseDue)}
                  </span>
                </span>
                <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-bold text-foreground', tone === 'danger' ? 'bg-destructive-soft' : tone === 'warning' ? 'bg-warning-soft' : 'bg-info-soft')}>
                  {tone === 'danger' ? 'Abrir' : tone === 'warning' ? 'Responder' : 'Continuar'}
                </span>
              </div>
            </button>
          </div>
        ))}
        {!tickets.length && <p className="px-2 py-8 text-center text-xs text-muted-foreground">Nenhum chamado nesta etapa.</p>}
      </div>
    </section>
  );
}

function SlaTower({ tickets }: { tickets: Ticket[] }) {
  const healthy = tickets.filter((ticket) => !ticket.breached).length;
  const percent = tickets.length ? Math.round(healthy * 100 / tickets.length) : 100;
  const priorities = ['critical', 'high', 'normal', 'low'];
  const categories = Array.from(new Set(tickets.filter((ticket) => ticket.priority === 'critical').map((ticket) => ticket.category).filter(Boolean)));
  return (
    <aside className="rounded-lg border border-border bg-card p-6 text-foreground">
      <p className="text-xs font-semibold text-muted-foreground">Panorama de SLA</p>
      <strong className="mt-4 block text-[30px] tabular-nums">{percent}%</strong>
      <p className="text-[11px] text-muted-foreground">{percent}% da fila aberta dentro do prazo · cálculo sobre {tickets.length} {tickets.length === 1 ? 'chamado' : 'chamados'}</p>
      <dl className="mt-7">
        {priorities.map((priority) => {
          const matching = tickets.filter((ticket) => ticket.priority === priority);
          return (
            <div key={priority} className="grid grid-cols-[1fr_auto] border-b border-border/80 py-4 text-xs first:pt-0">
              <dt className="font-semibold">{labelOf(priority)}</dt>
              <dd className="font-semibold">{matching.length}</dd>
              <dd className="col-span-2 mt-2 text-[10px] text-muted-foreground">{minimumDue(matching)}</dd>
            </div>
          );
        })}
      </dl>
      <div className="mt-7">
        <p className="text-xs font-semibold text-primary">Leitura da fila</p>
        <p className="mt-3 text-xs leading-5 text-muted-foreground">
          {categories.length
            ? `Chamados críticos concentrados em ${categories.map((item) => labelOf(item)).join(', ')}.`
            : 'Nenhuma concentração crítica foi identificada nos dados retornados.'}
        </p>
      </div>
    </aside>
  );
}

/** Textos da fila: a prancha usa Urgente, Atendendo e Aguardando. */
function labelOf(value: string) {
  const own: Record<string, string> = { critical: 'Urgente', in_progress: 'Atendendo', waiting_customer: 'Aguardando' };
  return own[value] ?? ptBrLabel(value);
}

function TicketBadge({ kind, value }: { kind: 'priority' | 'status'; value: string }) {
  const priority = { critical: 'destructive', high: 'warning' } as const;
  const status = { open: 'info', in_progress: 'info', waiting_customer: 'warning', resolved: 'success' } as const;
  const variant = (kind === 'priority' ? priority : status)[value as keyof typeof priority & keyof typeof status] ?? 'secondary';
  return <Badge variant={variant}>{labelOf(value)}</Badge>;
}

type Segment = 'open' | 'mine' | 'waiting' | 'resolved';

const isClosed = (ticket: Ticket) => ['resolved', 'closed'].includes(ticket.status);

function inSegment(ticket: Ticket, segment: Segment, userId: string | undefined) {
  if (segment === 'resolved') return isClosed(ticket);
  if (isClosed(ticket)) return false;
  if (segment === 'mine') return Boolean(userId) && ticket.assignedTo === userId;
  if (segment === 'waiting') return ticket.status === 'waiting_customer';
  return true;
}

/** Fila pelo prazo de resposta: o que vence primeiro vem primeiro; sem prazo vai para o fim. */
function sortBySla(items: Ticket[]) {
  const key = (ticket: Ticket) => (ticket.responseDue ? new Date(ticket.responseDue).getTime() : Number.POSITIVE_INFINITY);
  return [...items].sort((left, right) => key(left) - key(right));
}

function slaCell(ticket: Ticket): { text: string; className: string } {
  if (isClosed(ticket)) return { text: '—', className: 'text-muted-foreground' };
  if (!ticket.responseDue) return { text: 'Sem prazo', className: 'text-muted-foreground' };
  const remaining = new Date(ticket.responseDue).getTime() - Date.now();
  if (ticket.breached || remaining <= 0) return { text: `violado há ${formatDuration(Math.abs(remaining))}`, className: 'font-semibold text-destructive' };
  return { text: `em ${formatDuration(remaining)}`, className: remaining <= 4 * 60 * 60 * 1000 ? 'text-warning' : 'text-muted-foreground' };
}

function TicketList({ tickets, selectedId, onSelect, canWrite }: { tickets: Ticket[]; selectedId: string | null; onSelect: (id: string) => void; canWrite: boolean }) {
  return (
    <div className="overflow-hidden rounded-lg bg-card shadow-card">
      <Table style={{ minWidth: 560 }}>
        <TableHeader>
          <TableRow>
            {['Chamado', 'Prioridade', 'Responsável', 'SLA', 'Situação'].map((header) => <TableHead key={header} scope="col">{header}</TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody>
          {tickets.map((ticket) => {
            const sla = slaCell(ticket);
            return (
              <TableRow
                key={ticket.id}
                className={cn('h-[51px] cursor-pointer border-b', selectedId === ticket.id && 'bg-accent hover:bg-accent')}
                onClick={() => onSelect(ticket.id)}
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelect(ticket.id);
                  }
                }}
              >
                <TableCell>
                  <p className="max-w-[260px] truncate font-medium">{ticket.subject}</p>
                  <p className="text-xs leading-4 text-muted-foreground"><span className="font-mono">{ticket.code}</span> · {ticket.customerName}</p>
                  {ticket.escalated && <span className="text-xs font-bold text-destructive"><AlertTriangle className="mr-1 inline h-3 w-3" />Escalonado</span>}
                </TableCell>
                <TableCell><TicketBadge kind="priority" value={ticket.priority} /></TableCell>
                <TableCell className="whitespace-nowrap">{ticket.assignedName || <span className="text-muted-foreground">Não atribuído</span>}</TableCell>
                <TableCell className={cn('whitespace-nowrap', sla.className)}>{sla.text}</TableCell>
                <TableCell><TicketBadge kind="status" value={ticket.status} />{!canWrite && <span className="sr-only">Somente leitura</span>}</TableCell>
              </TableRow>
            );
          })}
          {!tickets.length && (
            <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">Nenhum chamado nesta situação.</TableCell></TableRow>
          )}
        </TableBody>
      </Table>
      <p className="border-t border-hairline px-4 py-3 text-[13px] text-muted-foreground">{tickets.length} {tickets.length === 1 ? 'chamado' : 'chamados'} · ordenados pelo prazo do SLA</p>
    </div>
  );
}

function FilterPopover({
  plan,
  setPlan,
  priority,
  setPriority,
  status,
  setStatus,
  assignee,
  setAssignee,
  sla,
  setSla,
  plans,
  assignees,
  onClear,
}: {
  plan: string;
  setPlan: (value: string) => void;
  priority: string;
  setPriority: (value: string) => void;
  status: string;
  setStatus: (value: string) => void;
  assignee: string;
  setAssignee: (value: string) => void;
  sla: string;
  setSla: (value: string) => void;
  plans: { id: string; name: string }[];
  assignees: { id: string; name: string }[];
  onClear: () => void;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="secondary" size="icon" aria-label="Filtros"><Filter /></Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(360px,calc(100vw-2rem))]">
        <p className="font-semibold">Filtros da fila</p>
        <div className="mt-4 space-y-3">
          <FilterSelect label="Plano" value={plan} onChange={setPlan}>
            <option value="">Todos os planos</option>
            {plans.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </FilterSelect>
          <div className="grid grid-cols-2 gap-3">
            <FilterSelect label="Prioridade" value={priority} onChange={setPriority}>
              <option value="">Prioridades</option>
              {['low', 'normal', 'high', 'critical'].map((value) => <option key={value} value={value}>{labelOf(value)}</option>)}
            </FilterSelect>
            <FilterSelect label="Status" value={status} onChange={setStatus}>
              <option value="">Status</option>
              {['open', 'in_progress', 'waiting_customer', 'resolved', 'closed'].map((value) => <option key={value} value={value}>{labelOf(value)}</option>)}
            </FilterSelect>
          </div>
          <FilterSelect label="Responsável" value={assignee} onChange={setAssignee}>
            <option value="">Responsáveis</option>
            {assignees.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </FilterSelect>
          <FilterSelect label="SLA" value={sla} onChange={setSla}>
            <option value="">Todos os SLAs</option>
            <option value="healthy">Saudável</option>
            <option value="breached">Violado</option>
            <option value="escalated">Escalonado</option>
          </FilterSelect>
          <Button variant="ghost" className="w-full" onClick={onClear}>Limpar filtros</Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}



function TicketInspector({
  ticket,
  assignees,
  currentUserId,
  busy,
  canWrite,
  onClose,
  onUpdate,
}: {
  ticket: Ticket;
  assignees: { id: string; name: string }[];
  currentUserId: string | null;
  busy: boolean;
  canWrite: boolean;
  onClose: () => void;
  onUpdate: (id: string, action: string, value?: string, message?: string) => Promise<void>;
}) {
  const [mode, setMode] = useState<'message' | 'note'>('message');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const sla = slaCell(ticket);
  const canAssignToMe = canWrite && currentUserId !== null && ticket.assignedTo !== currentUserId && assignees.some((item) => item.id === currentUserId);

  async function act(action: string, value = '', message = '') {
    setError(null);
    try {
      await onUpdate(ticket.id, action, value, message);
      if (action === 'message' || action === 'note') setText('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Operação não concluída.');
    }
  }

  return (
    <Inspector title={ticket.code} onClose={onClose}>
      <InspectorSection>
        <h3 className="text-[17px] font-semibold leading-6">{ticket.subject}</h3>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <TicketBadge kind="status" value={ticket.status} />
          <TicketBadge kind="priority" value={ticket.priority} />
          {sla.text !== '—' && <span className={cn('text-xs', sla.className)}>SLA {sla.text}</span>}
        </div>
      </InspectorSection>
      <InspectorSection title="Cliente">
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Cliente</dt><dd className="text-right font-medium">{ticket.customerName}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Plano</dt><dd className="text-right font-medium">{ticket.planName || 'Sem plano'}</dd></div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-muted-foreground">Responsável</dt>
            <dd className="flex items-center gap-3 text-right font-medium">
              {ticket.assignedName || 'Não atribuído'}
              {canAssignToMe && <Button type="button" variant="ghost" size="sm" disabled={busy} className="h-auto px-1 py-0 text-accent-foreground" onClick={() => void act('assignee', currentUserId ?? '')}>Atribuir a mim</Button>}
            </dd>
          </div>
        </dl>
      </InspectorSection>
      <InspectorSection title="Atendimento">
        <div className="grid gap-3">
          <FilterSelect value={ticket.status} onChange={(value) => void act('status', value)} label="Status" disabled={busy || !canWrite}>
            {['open', 'in_progress', 'waiting_customer', 'resolved', 'closed'].map((value) => <option key={value} value={value}>{labelOf(value)}</option>)}
          </FilterSelect>
          <FilterSelect value={ticket.priority} onChange={(value) => void act('priority', value)} label="Prioridade" disabled={busy || !canWrite}>
            {['low', 'normal', 'high', 'critical'].map((value) => <option key={value} value={value}>{labelOf(value)}</option>)}
          </FilterSelect>
          <FilterSelect value={ticket.assignedTo || ''} onChange={(value) => void act('assignee', value)} label="Responsável" disabled={busy || !canWrite}>
            <option value="">Não atribuído</option>
            {assignees.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </FilterSelect>
        </div>
        <div className={cn('rounded-lg border p-3 text-sm', ticket.breached || ticket.escalated ? 'border-destructive/20 bg-destructive-soft text-destructive' : 'bg-secondary')}>
          <strong>SLA:</strong> resposta {date(ticket.responseDue)} · resolução {date(ticket.resolutionDue)} · escalonamento {date(ticket.escalateAt)}
        </div>
      </InspectorSection>
      <InspectorSection title="Conversa">
        <p className="whitespace-pre-wrap rounded-2xl bg-secondary px-4 py-3 text-sm">{ticket.description}</p>
        <SupportEvents ticketId={ticket.id} />
        {canWrite && (
          <div className="mt-4 space-y-3">
            <Segmented
              label="Tipo de resposta"
              value={mode}
              onChange={setMode}
              options={[{ value: 'message', label: 'Mensagem ao cliente' }, { value: 'note', label: 'Nota interna' }]}
            />
            <Label className="sr-only" htmlFor="support-reply">{mode === 'message' ? 'Mensagem ao cliente' : 'Nota interna'}</Label>
            <Textarea
              id="support-reply"
              value={text}
              onChange={(event) => setText(event.target.value)}
              rows={3}
              placeholder={mode === 'message' ? `Responder a ${ticket.customerName}` : 'Visível só para a equipe'}
            />
            <div className="flex items-center justify-between gap-2">
              <Button type="button" variant="secondary" disabled={busy || text.trim().length < 2} onClick={() => void act(mode, '', text)}><Send />Enviar</Button>
              {!isClosed(ticket) && <Button type="button" disabled={busy} onClick={() => void act('status', 'resolved')}><Sym.check />Resolver</Button>}
            </div>
          </div>
        )}
      </InspectorSection>
      {error && <InspectorSection><p className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive" role="alert">{error}</p></InspectorSection>}
    </Inspector>
  );
}

function SupportEvents({ ticketId }: { ticketId: string }) {
  const { user, profile } = useAuth();
  const query = useQuery({
    queryKey: ['support-events', user?.id, profile?.role, ticketId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('support_ticket_events')
        .select('id,event_type,message,metadata,actor_id,created_at')
        .eq('ticket_id', ticketId)
        .order('created_at');
      if (error) throw error;
      return data;
    },
  });
  return (
    <div className="mt-4">
      <h3 className="mb-3 text-sm font-bold">Histórico</h3>
      {query.isLoading ? <AsyncLoading label="Carregando histórico…" /> : query.isError ? <AsyncError error={query.error} /> : !query.data?.length ? (
        <p className="text-sm text-muted-foreground">Sem eventos.</p>
      ) : (
        <ol className="relative space-y-4 pl-5">
          <span className="absolute left-[7px] top-1 bottom-1 w-px bg-border" aria-hidden="true" />
          {query.data.map((event) => (
            <li key={event.id} className={cn('relative', event.event_type !== 'message' && event.event_type !== 'note' && 'text-sm')}>
              <p className="mb-1 text-xs text-muted-foreground">
                {event.event_type === 'note' ? 'Nota interna · ' : ''}Responsável interno · {shortActor(event.actor_id)} · <time>{new Date(event.created_at).toLocaleString('pt-BR')}</time>
              </p>
              {event.event_type === 'message' || event.event_type === 'note' ? (
                <p className={cn('whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm', event.event_type === 'note' ? 'border border-dashed border-warning/60 bg-warning-soft' : 'bg-secondary')}>{event.message}</p>
              ) : (
                <>
                  <strong>{labelOf(event.event_type)}</strong>
                  {event.message && <p className="mt-1 whitespace-pre-wrap text-foreground/80">{event.message}</p>}
                </>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}



function FilterSelect({ value, onChange, label, children, disabled }: { value: string; onChange: (value: string) => void; label: string; children: ReactNode; disabled?: boolean }) {
  return (
    <div className="space-y-1">
      <Label className="sr-only">{label}</Label>
      <select
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        aria-label={label}
        className="h-10 w-full rounded-lg border bg-background px-3 text-sm disabled:bg-secondary"
      >
        {children}
      </select>
    </div>
  );
}

function MetricRow({ label, value }: { label: string; value: number }) {
  return <div className="flex justify-between border-b pb-3 last:border-0"><dt className="text-muted-foreground">{label}</dt><dd className="font-bold">{value}</dd></div>;
}

function supportSummary(items: Ticket[]) {
  const open = items.filter((ticket) => !['resolved', 'closed'].includes(ticket.status));
  const risk = open.filter((ticket) => ticket.breached || ticket.escalated);
  const waiting = open.filter((ticket) => ticket.status === 'waiting_customer' && !risk.includes(ticket));
  const inProgress = open.filter((ticket) => !risk.includes(ticket) && !waiting.includes(ticket));
  const nearSla = open.filter((ticket) => {
    if (!ticket.responseDue || ticket.breached) return false;
    const remaining = new Date(ticket.responseDue).getTime() - Date.now();
    return remaining >= 0 && remaining <= 4 * 60 * 60 * 1000;
  });
  return {
    open,
    risk,
    waiting,
    inProgress,
    nearSla,
    critical: open.filter((ticket) => ticket.priority === 'critical'),
  };
}

function minimumDue(tickets: Ticket[]) {
  const remaining = tickets
    .map((ticket) => ticket.responseDue ? new Date(ticket.responseDue).getTime() - Date.now() : Number.NaN)
    .filter(Number.isFinite)
    .sort((left, right) => left - right)[0];
  if (remaining === undefined) return 'sem prazo retornado';
  if (remaining <= 0) return 'prazo vencido';
  return `menor prazo · ${formatDuration(remaining)}`;
}

function timeUntil(value: string | null) {
  if (!value) return 'Prazo não informado';
  const remaining = new Date(value).getTime() - Date.now();
  if (remaining <= 0) return 'Prazo vencido';
  return `${formatDuration(remaining)} restantes`;
}

function formatDuration(milliseconds: number) {
  const minutes = Math.max(1, Math.round(milliseconds / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (hours < 24) return `${hours} h${remainder ? ` ${remainder} min` : ''}`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? 'dia' : 'dias'}${hours % 24 ? ` ${hours % 24} h` : ''}`;
}

function initials(value: string | null) {
  return value
    ?.split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase() || '—';
}

function shortActor(value: string) {
  return value.length > 12 ? `${value.slice(0, 8)}…` : value;
}

function date(value: string | null) {
  return value ? new Date(value).toLocaleString('pt-BR') : '—';
}
