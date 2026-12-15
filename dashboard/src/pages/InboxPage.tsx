import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCheck, Inbox, Search } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { SegmentedFilter } from '@/components/console-comms/SegmentedFilter';
import { PageHeader } from '@/components/domain/PageHeader';
import { AsyncBoundary } from '@/components/states/AsyncBoundary';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { WHATSAPP_ENABLED } from '@/config/modules';
import {
  getInbox,
  inboxHome,
  markAllInboxMessagesRead,
  markInboxMessageRead,
  resolveInboxRoute,
  type InboxItem,
  type InboxSeverity,
  type InboxWorkspace,
} from '@/lib/inbox';
import { cn } from '@/lib/utils';

type Filter = 'all' | 'unread' | 'alerts';
const FILTERS = [['all', 'Todas'], ['unread', 'Não lidas'], ['alerts', 'Alertas']] as const;
const ALERTS: InboxSeverity[] = ['warning', 'error', 'critical'];

const SEVERITY: Record<InboxSeverity, { label: string; variant: 'destructive' | 'warning' | 'secondary' | 'success' }> = {
  critical: { label: 'Crítico', variant: 'destructive' },
  error: { label: 'Crítico', variant: 'destructive' },
  warning: { label: 'Atenção', variant: 'warning' },
  info: { label: 'Informação', variant: 'secondary' },
  success: { label: 'Concluído', variant: 'success' },
};

type Sender = { name: string; initials: string; tone: string };
const SENDERS: Record<string, Sender> = {
  whatsapp: { name: 'WhatsApp', initials: 'WA', tone: 'bg-success-soft text-foreground' },
  communication: { name: 'Comunicados', initials: 'CO', tone: 'bg-warning-soft text-warning-foreground' },
  customers: { name: 'Clientes', initials: 'CL', tone: 'bg-primary/10 text-primary' },
};
const SYSTEM: Sender = { name: 'Sistema', initials: 'SI', tone: 'bg-muted text-foreground' };

function sender(item: InboxItem): Sender {
  if (SENDERS[item.moduleKey]) return SENDERS[item.moduleKey];
  if (item.routeKey?.startsWith('customer.')) return SENDERS.customers;
  return SYSTEM;
}

type Thread = { key: string; items: InboxItem[]; latest: InboxItem; unread: number };

// Agrupa por `thread_key` (sem chave, cada mensagem é a própria conversa). Mais recente primeiro.
function toThreads(items: InboxItem[]): Thread[] {
  const map = new Map<string, InboxItem[]>();
  for (const item of items) {
    const key = item.threadKey ?? item.id;
    map.set(key, [...(map.get(key) ?? []), item]);
  }
  return [...map.entries()]
    .map(([key, group]) => {
      const sorted = [...group].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return { key, items: sorted, latest: sorted[0], unread: sorted.filter((item) => !item.readAt).length };
    })
    .sort((a, b) => b.latest.createdAt.localeCompare(a.latest.createdAt));
}

function shortWhen(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === yesterday.toDateString()) return 'Ontem';
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

function fullWhen(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}

function actionLabel(item: InboxItem, workspace: InboxWorkspace, route: string) {
  if (route === inboxHome(workspace)) return null;
  if (item.routeKey?.startsWith('whatsapp.')) return WHATSAPP_ENABLED ? 'Abrir WhatsApp' : null;
  if (item.routeKey?.startsWith('communication.')) return 'Abrir comunicados';
  if (item.routeKey?.startsWith('customer.')) return 'Abrir cliente';
  return 'Abrir';
}

export function InboxPage({ workspace }: { workspace: InboxWorkspace }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const queryKey = ['inbox', workspace] as const;
  const query = useQuery({ queryKey, queryFn: () => getInbox(workspace, { limit: 100 }) });
  const markOne = useMutation({
    mutationFn: (eventId: string) => markInboxMessageRead(eventId, workspace),
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });
  const markAll = useMutation({
    mutationFn: () => markAllInboxMessagesRead(workspace),
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });

  const unreadCount = query.data?.unreadCount ?? 0;
  const threads = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('pt-BR');
    const source = (query.data?.items ?? []).filter((item) =>
      (filter === 'all' || (filter === 'unread' ? !item.readAt : ALERTS.includes(item.severity)))
      && (!term || `${item.title} ${item.body} ${sender(item).name}`.toLocaleLowerCase('pt-BR').includes(term)));
    return toThreads(source);
  }, [filter, search, query.data?.items]);
  const selected = threads.find((thread) => thread.key === selectedKey) ?? threads[0] ?? null;

  function openThread(thread: Thread) {
    setSelectedKey(thread.key);
    setMobileOpen(true);
    thread.items.filter((item) => !item.readAt).forEach((item) => markOne.mutate(item.id));
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Comunicação" title="Mensagens" />

      <div className="flex min-h-[520px] flex-col overflow-hidden rounded-lg border border-border bg-card lg:flex-row">
        <section
          aria-label="Lista de mensagens"
          className={cn('flex w-full flex-col border-border lg:w-[360px] lg:shrink-0 lg:border-r', mobileOpen && selected && 'hidden lg:flex')}
        >
          <div className="space-y-3 border-b border-border p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold" aria-live="polite">{unreadCount ? `${unreadCount} não lida${unreadCount === 1 ? '' : 's'}` : 'Tudo lido'}</p>
              <Button variant="ghost" size="sm" disabled={unreadCount === 0 || markAll.isPending} onClick={() => markAll.mutate()}>
                <CheckCheck aria-hidden="true" /> Marcar lidas
              </Button>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar mensagens" aria-label="Buscar mensagens" className="pl-9" />
            </div>
            <SegmentedFilter label="Filtrar mensagens" value={filter} options={FILTERS} onChange={setFilter} />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <AsyncBoundary loading={query.isLoading} error={query.error} onRetry={() => void query.refetch()} loadingLabel="Carregando mensagens…">
              {threads.length === 0 ? (
                <div className="px-6 py-12 text-center">
                  <p className="text-sm font-semibold">Nenhuma mensagem neste filtro</p>
                  <p className="mt-1 text-sm text-muted-foreground">Tudo em dia. Novas atualizações da operação aparecem aqui.</p>
                </div>
              ) : (
                <ul>
                  {threads.map((thread) => {
                    const from = sender(thread.latest);
                    const active = selected?.key === thread.key;
                    const critical = thread.items.some((item) => !item.readAt && (item.severity === 'critical' || item.severity === 'error'));
                    return (
                      <li key={thread.key} className="border-b border-border last:border-b-0">
                        <button
                          type="button"
                          onClick={() => openThread(thread)}
                          aria-current={active ? 'true' : undefined}
                          className={cn('flex w-full gap-2 py-2.5 pl-2 pr-4 text-left outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', active && 'bg-primary/10 hover:bg-primary/10')}
                        >
                          <span className="flex w-3 shrink-0 justify-center pt-1.5">
                            <span className={cn('block h-2 w-2 rounded-full', thread.unread ? (critical ? 'bg-destructive' : 'bg-primary') : 'bg-transparent')} />
                            {thread.unread > 0 && <span className="sr-only">Não lida</span>}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-baseline justify-between gap-2">
                              <span className={cn('truncate text-sm', thread.unread ? 'font-semibold' : 'font-medium')}>{from.name}</span>
                              <span className="shrink-0 text-xs text-muted-foreground">{shortWhen(thread.latest.createdAt)}</span>
                            </span>
                            <span className={cn('block truncate text-sm', thread.unread ? 'font-semibold' : 'font-normal')}>{thread.latest.title}</span>
                            <span className="line-clamp-2 text-xs text-muted-foreground">{thread.latest.body}</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </AsyncBoundary>
          </div>
        </section>

        <section aria-label="Mensagem aberta" className={cn('min-w-0 flex-1 flex-col', mobileOpen && selected ? 'flex' : 'hidden lg:flex')}>
          {selected ? (
            <ThreadView thread={selected} workspace={workspace} onBack={() => setMobileOpen(false)} onOpen={(route) => navigate(route)} />
          ) : (
            <div className="grid flex-1 place-items-center px-6 py-12 text-center">
              <div>
                <Inbox className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
                <p className="mt-2 text-sm font-semibold">Nenhuma mensagem selecionada</p>
                <p className="mt-1 text-sm text-muted-foreground">Escolha uma mensagem na lista.</p>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function ThreadView({ thread, workspace, onBack, onOpen }: { thread: Thread; workspace: InboxWorkspace; onBack: () => void; onOpen: (route: string) => void }) {
  const from = sender(thread.latest);
  const chronological = [...thread.items].reverse();
  const recipient = workspace === 'internal' ? 'Para: equipe TCS' : 'Mensagem do sistema';
  return (
    <>
      <header className="flex items-center gap-3 border-b border-border px-4 py-3">
        <Button variant="ghost" size="icon" className="-ml-2 h-8 w-8 shrink-0 lg:hidden" onClick={onBack} aria-label="Voltar para a lista">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </Button>
        <span aria-hidden="true" className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-semibold', from.tone)}>{from.initials}</span>
        <div className="min-w-0">
          <h2 className="truncate text-[17px] font-semibold leading-[22px]">{from.name}</h2>
          <p className="truncate text-xs text-muted-foreground">{recipient} · {fullWhen(thread.latest.createdAt)}</p>
        </div>
      </header>
      <div className="flex-1 space-y-3 overflow-y-auto bg-muted/40 p-4">
        {chronological.map((item) => {
          const severity = SEVERITY[item.severity];
          const route = resolveInboxRoute(item, workspace);
          const label = actionLabel(item, workspace, route);
          return (
            <article key={item.id} className="rounded-lg border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge variant={severity.variant}>{severity.label}</Badge>
                <time dateTime={item.createdAt} className="text-xs text-muted-foreground">{shortWhen(item.createdAt)}</time>
              </div>
              <h3 className="mt-2 text-[17px] font-semibold leading-[22px]">{item.title}</h3>
              <p className="mt-1 text-sm leading-5 text-foreground/90">{item.body}</p>
              {label && (
                <Button variant="outline" size="sm" className="mt-3" onClick={() => onOpen(route)}>{label}</Button>
              )}
            </article>
          );
        })}
      </div>
      <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">Mensagens do sistema não aceitam resposta. Use o botão de cada aviso para agir.</p>
    </>
  );
}
