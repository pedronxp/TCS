import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Inbox } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { SegmentedFilter } from '@/components/console-comms/SegmentedFilter';
import { Sym } from '@/components/icons/TcsSymbols';
import { ToolbarActions, ToolbarSearch } from '@/components/layout/Toolbar';
import { AsyncBoundary } from '@/components/states/AsyncBoundary';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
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
  whatsapp: { name: 'WhatsApp', initials: 'WA', tone: 'bg-tile-green' },
  communication: { name: 'Comunicados', initials: 'CO', tone: 'bg-tile-orange' },
  customers: { name: 'Clientes', initials: 'CL', tone: 'bg-tile-blue' },
};
const SYSTEM: Sender = { name: 'Sistema', initials: 'SI', tone: 'bg-tile-gray' };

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

  const unreadLabel = unreadCount ? `${unreadCount} não lida${unreadCount === 1 ? '' : 's'}` : 'Tudo lido';

  return (
    <div className="flex min-h-[520px] flex-col bg-card lg:h-[calc(100dvh-52px)] lg:flex-row">
      <ToolbarActions inlineClassName="px-4 pt-4">
        <ToolbarSearch value={search} onChange={setSearch} label="Buscar mensagens" />
        <Button variant="ghost" size="icon" disabled={unreadCount === 0 || markAll.isPending} onClick={() => markAll.mutate()} aria-label="Marcar todas como lidas" title="Marcar todas como lidas">
          <Sym.check_circle className="!size-[19px]" strokeWidth={1.75} aria-hidden="true" />
        </Button>
      </ToolbarActions>
      <section
        aria-label="Lista de mensagens"
        className={cn('flex w-full min-h-0 flex-col border-hairline lg:w-[380px] lg:shrink-0 lg:border-r', mobileOpen && selected && 'hidden lg:flex')}
      >
        <div className="space-y-3 border-b border-hairline px-4 pb-3 pt-5">
          <div className="flex items-baseline justify-between gap-2">
            <h1 className="text-[22px] font-bold leading-7 tracking-[0.35px]">Mensagens</h1>
            <p className="text-[13px] text-muted-foreground" aria-live="polite">{unreadLabel}</p>
          </div>
          <SegmentedFilter label="Filtrar mensagens" value={filter} options={FILTERS} onChange={setFilter} />
        </div>
        <div className="relative min-h-0 flex-1 overflow-y-auto">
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
                    <li key={thread.key} className="border-b border-hairline">
                      <button
                        type="button"
                        onClick={() => openThread(thread)}
                        aria-current={active ? 'true' : undefined}
                        className={cn('flex w-full gap-2 py-3 pl-2 pr-4 text-left outline-none hover:bg-fill/[0.06] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', active && 'bg-primary/10 hover:bg-primary/10')}
                      >
                        <span className="flex w-4 shrink-0 justify-center pt-[7px]">
                          <span className={cn('block h-2 w-2 rounded-full', thread.unread ? (critical ? 'bg-destructive' : 'bg-primary') : 'bg-transparent')} />
                          {thread.unread > 0 && <span className="sr-only">Não lida</span>}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline justify-between gap-2">
                            <span className={cn('truncate text-sm', thread.unread ? 'font-semibold' : 'font-medium')}>{from.name}</span>
                            <span className="shrink-0 text-xs text-muted-foreground">{shortWhen(thread.latest.createdAt)}</span>
                          </span>
                          <span className="block truncate text-sm">{thread.latest.title}</span>
                          <span className="line-clamp-2 text-[13px] leading-[18px] text-muted-foreground">{thread.latest.body}</span>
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

      <section aria-label="Mensagem aberta" className={cn('min-h-0 min-w-0 flex-1 flex-col', mobileOpen && selected ? 'flex' : 'hidden lg:flex')}>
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
  );
}

function ThreadView({ thread, workspace, onBack, onOpen }: { thread: Thread; workspace: InboxWorkspace; onBack: () => void; onOpen: (route: string) => void }) {
  const from = sender(thread.latest);
  const chronological = [...thread.items].reverse();
  const recipient = workspace === 'internal' ? 'Para: equipe TCS' : 'Mensagem do sistema';
  const severity = SEVERITY[thread.latest.severity];
  return (
    <>
      <div className="relative min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-10 sm:py-7">
        <header className="flex items-start gap-3">
          <Button variant="ghost" size="icon" className="-ml-2 h-8 w-8 shrink-0 lg:hidden" onClick={onBack} aria-label="Voltar para a lista">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <span aria-hidden="true" className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-semibold text-white dark:text-black', from.tone)}>{from.initials}</span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[15px] font-semibold leading-5">{from.name}</h2>
            <p className="truncate text-[13px] text-muted-foreground">{recipient} · {fullWhen(thread.latest.createdAt)}</p>
          </div>
          <Badge variant={severity.variant} className="shrink-0">{severity.label}</Badge>
        </header>
        <div className="mt-6 max-w-[680px] divide-y divide-hairline">
          {chronological.map((item) => {
            const itemSeverity = SEVERITY[item.severity];
            const route = resolveInboxRoute(item, workspace);
            const label = actionLabel(item, workspace, route);
            return (
              <article key={item.id} className="py-5 first:pt-0">
                {chronological.length > 1 && (
                  <p className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
                    <time dateTime={item.createdAt}>{shortWhen(item.createdAt)}</time>
                    {item !== thread.latest && <span>· {itemSeverity.label}</span>}
                  </p>
                )}
                <h3 className="text-[22px] font-semibold leading-7">{item.title}</h3>
                <p className="mt-2 text-[15px] leading-[23px] text-foreground/90">{item.body}</p>
                {label && (
                  <Button className="mt-5" onClick={() => onOpen(route)}>{label}</Button>
                )}
              </article>
            );
          })}
        </div>
      </div>
      <p className="border-t border-hairline px-5 py-3 text-xs text-muted-foreground sm:px-10">Mensagens do sistema não aceitam resposta. Use o botão de cada aviso para agir.</p>
    </>
  );
}
