import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, MessageCircle, Plus, X } from 'lucide-react';
import { PortalListCard, PortalListEmpty, PortalSegmented, PortalStat } from '@/components/portal/PortalKit';
import { Badge, type BadgeProps } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { usePortalAuth } from '@/contexts/PortalAuthContext';
import { fetchPortalWorkspace } from '@/lib/portal';
import { supabase } from '@/lib/supabase';
import { useAsyncTimeout } from '@/pages/portal/useAsyncTimeout';

type PortalRpc = (name: string, args: Record<string, unknown>) => PromiseLike<{
  data: unknown;
  error: { message: string } | null;
}>;

type SupportTicket = Record<string, unknown>;

const statusLabels: Record<string, string> = {
  open: 'Aberto',
  in_progress: 'Em atendimento',
  waiting_customer: 'Aguardando sua resposta',
  resolved: 'Resolvido',
  closed: 'Encerrado',
};

const priorityLabels: Record<string, string> = {
  low: 'Baixa',
  normal: 'Normal',
  high: 'Alta',
  critical: 'Crítica',
};

const categoryLabels: Record<string, string> = {
  operacao: 'Operação',
  tecnico: 'Técnico',
  financeiro: 'Financeiro',
};

type TicketFilter = 'open' | 'waiting' | 'resolved' | 'all';

const ticketFilterOf = (status: unknown): Exclude<TicketFilter, 'all'> => {
  const key = ticketText(status, 'open');
  if (key === 'waiting_customer') return 'waiting';
  if (key === 'resolved' || key === 'closed') return 'resolved';
  return 'open';
};

const statusVariants: Record<string, BadgeProps['variant']> = {
  open: 'info',
  in_progress: 'info',
  waiting_customer: 'warning',
  resolved: 'success',
  closed: 'secondary',
};

export function PortalSupportPage() {
  const { access, can } = usePortalAuth();
  const mayCreate = can('support.create');
  const query = useQuery({
    queryKey: ['portal', 'workspace', 'suporte', access?.userId, access?.accountKind, access?.organizationId ?? null, access?.role ?? null],
    queryFn: () => fetchPortalWorkspace('suporte'),
    enabled: Boolean(access),
  });
  const timedOut = useAsyncTimeout(query.isLoading);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<TicketFilter>('open');
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('operacao');
  const [priority, setPriority] = useState('normal');
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const formTitleRef = useRef<HTMLHeadingElement>(null);
  const pageTitleRef = useRef<HTMLHeadingElement>(null);
  const all = useMemo(() => (query.data?.items ?? []) as SupportTicket[], [query.data?.items]);
  const counts = useMemo(() => all.reduce<Record<string, number>>((acc, ticket) => {
    const key = ticketFilterOf(ticket.status);
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {}), [all]);
  const tickets = filter === 'all' ? all : all.filter((ticket) => ticketFilterOf(ticket.status) === filter);
  const failed = query.isError || (query.isLoading && timedOut);
  const summaryOpen = typeof query.data?.summary.open === 'number' ? query.data.summary.open : counts.open ?? 0;

  useEffect(() => { if (open) formTitleRef.current?.focus(); }, [open]);
  useEffect(() => {
    if (mayCreate || !open) return;
    setOpen(false);
    window.setTimeout(() => pageTitleRef.current?.focus(), 0);
  }, [mayCreate, open]);

  function closeForm() {
    setOpen(false);
    window.setTimeout(() => triggerRef.current?.focus(), 0);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!mayCreate) {
      setErrorMessage('Sua permissão para abrir chamados não está mais disponível.');
      return;
    }
    setSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    const { error } = await supabase.rpc('open_support_ticket', {
      p_category: category,
      p_subject: subject,
      p_description: description,
      p_priority: priority,
    });
    setSubmitting(false);
    if (error) {
      setErrorMessage('Não foi possível abrir o chamado. Revise os dados e tente novamente.');
      return;
    }
    setSubject('');
    setDescription('');
    closeForm();
    setSuccessMessage('Chamado aberto com sucesso.');
    void query.refetch();
  }

  return (
    <div className="page-stack mx-auto max-w-[1120px]">
      <header className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 ref={pageTitleRef} tabIndex={-1} className="text-[28px] font-bold leading-[34px] tracking-[-0.01em] outline-none">Suporte</h1>
          <p className="mt-1 text-sm leading-5 text-muted-foreground">Atendimento da equipe TCS para dúvidas, falhas e pedidos do seu escopo.</p>
        </div>
        {mayCreate && <Button ref={triggerRef} className="shrink-0" variant={open ? 'outline' : 'default'} aria-expanded={open} aria-controls="portal-support-form" onClick={() => open ? closeForm() : setOpen(true)}>{open ? <X aria-hidden="true" /> : <Plus aria-hidden="true" />}{open ? 'Fechar formulário' : 'Abrir chamado'}</Button>}
      </header>
      {!mayCreate && <p className="rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground" role="status">Seu acesso permite consultar chamados, mas não abrir novas solicitações.</p>}
      {successMessage && <p className="rounded-lg border border-success/25 bg-success-soft p-3 text-sm" role="status">{successMessage}</p>}
      {errorMessage && <p className="rounded-lg border border-destructive/30 bg-destructive-soft p-3 text-sm text-destructive" role="alert">{errorMessage}</p>}
      {open && mayCreate && (
        <section id="portal-support-form" aria-labelledby="portal-support-form-title" className="rounded-xl border border-border bg-card">
          <div className="border-b border-border px-5 py-3.5">
            <h2 id="portal-support-form-title" ref={formTitleRef} tabIndex={-1} className="text-[17px] font-semibold leading-[22px] outline-none">Novo chamado</h2>
            <p className="mt-0.5 text-[13px] text-muted-foreground">Descreva o que aconteceu. A resposta chega aqui e na Caixa de mensagens.</p>
          </div>
          <form className="grid gap-4 p-5" onSubmit={submit}>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium">Categoria<select className="mt-1.5 h-10 w-full rounded-lg border border-input bg-card px-3 max-lg:h-11" value={category} onChange={(event) => setCategory(event.target.value)}><option value="operacao">Operação</option><option value="tecnico">Técnico</option><option value="financeiro">Financeiro</option></select></label>
              <label className="text-sm font-medium">Prioridade<select className="mt-1.5 h-10 w-full rounded-lg border border-input bg-card px-3 max-lg:h-11" value={priority} onChange={(event) => setPriority(event.target.value)}><option value="low">Baixa</option><option value="normal">Normal</option><option value="high">Alta</option><option value="critical">Crítica</option></select></label>
            </div>
            <label className="text-sm font-medium">Assunto<Input className="mt-1.5" value={subject} onChange={(event) => setSubject(event.target.value)} minLength={3} maxLength={200} required /></label>
            <label className="text-sm font-medium">Descrição<textarea className="mt-1.5 min-h-32 w-full rounded-lg border border-input bg-card p-3 text-sm" value={description} onChange={(event) => setDescription(event.target.value)} minLength={10} required /></label>
            <p className="text-[13px] text-muted-foreground">Preencha o assunto (3 letras ou mais) e a descrição (10 letras ou mais).</p>
            <div className="flex flex-wrap gap-2"><Button disabled={submitting || !mayCreate}>{submitting ? 'Enviando…' : 'Enviar chamado'}</Button><Button type="button" variant="outline" onClick={closeForm}>Cancelar</Button></div>
          </form>
        </section>
      )}

      {query.data && !failed && (
        <section aria-label="Resumo dos chamados" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <PortalStat label="Em aberto" value={summaryOpen} detail={summaryOpen === 1 ? 'chamado' : 'chamados'} />
          <PortalStat label="Aguardando você" value={counts.waiting ?? 0} detail="Pedem uma resposta sua" />
          <PortalStat label="Total" value={typeof query.data.summary.total === 'number' ? query.data.summary.total : all.length} detail="No seu escopo" />
        </section>
      )}

      {all.length > 0 && <PortalSegmented
        label="Situação do chamado"
        value={filter}
        onChange={setFilter}
        className="w-full sm:max-w-[640px]"
        options={[
          { value: 'open', label: 'Em aberto', count: counts.open ?? 0 },
          { value: 'waiting', label: 'Aguardando você', count: counts.waiting ?? 0 },
          { value: 'resolved', label: 'Resolvidos', count: counts.resolved ?? 0 },
          { value: 'all', label: 'Todos', count: all.length },
        ]}
      />}

      <PortalListCard>
        {tickets.length > 0 && (
          <div role="table" aria-label="Chamados">
            <div role="row" className="hidden h-[34px] items-center gap-4 border-b border-border px-4 text-xs font-semibold text-muted-foreground sm:flex">
              <span role="columnheader" className="min-w-0 flex-1">Chamado</span>
              <span role="columnheader" className="w-24 shrink-0">Prioridade</span>
              <span role="columnheader" className="w-44 shrink-0">Situação</span>
              <span role="columnheader" className="w-28 shrink-0 text-right">Aberto em</span>
            </div>
            {tickets.map((ticket) => {
              const title = ticketText(ticket.title, 'Chamado sem assunto');
              return (
                <div role="row" key={String(ticket.id)} className="relative flex min-h-12 flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-4 py-2 text-sm transition-colors last:border-b-0 hover:bg-muted/60 sm:flex-nowrap">
                  <span role="cell" className="min-w-0 flex-1">
                    <button type="button" onClick={() => setSelectedTicket(ticket)} aria-label={`Ver detalhes de ${title}`} className="block max-w-full truncate rounded text-left font-medium outline-none after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-ring">{title}</button>
                    <span className="block truncate text-[13px] text-muted-foreground">{ticketText(ticket.subtitle, 'Sem protocolo')} · {categoryLabel(ticket.category)}</span>
                  </span>
                  <span role="cell" className="text-muted-foreground sm:w-24 sm:shrink-0">{priorityLabel(ticket.priority)}</span>
                  <span role="cell" className="sm:w-44 sm:shrink-0"><Badge variant={statusVariants[ticketText(ticket.status, 'open')] ?? 'secondary'}>{statusLabel(ticket.status)}</Badge></span>
                  <span role="cell" className="text-[13px] text-muted-foreground sm:w-28 sm:shrink-0 sm:text-right">{formatTicketDate(ticket.created_at)}</span>
                </div>
              );
            })}
          </div>
        )}
        {query.isLoading && !timedOut && <p className="px-4 py-10 text-center text-sm text-muted-foreground" role="status">Carregando chamados…</p>}
        {failed && (
          <div className="space-y-3 px-4 py-10 text-center text-sm" role="alert">
            <p className="font-semibold text-destructive">Não foi possível carregar os chamados.</p>
            <Button variant="outline" size="sm" onClick={() => void query.refetch()}>Tentar novamente</Button>
          </div>
        )}
        {query.data && !failed && tickets.length === 0 && (
          <PortalListEmpty
            title={all.length === 0 ? 'Nenhum chamado aberto' : 'Nenhum chamado aqui'}
            description={all.length === 0 ? 'Abra um chamado quando precisar de ajuda da equipe TCS.' : 'Troque o filtro para ver chamados em outra situação.'}
          />
        )}
      </PortalListCard>

      <Dialog open={Boolean(selectedTicket)} onOpenChange={(nextOpen) => !nextOpen && setSelectedTicket(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{ticketText(selectedTicket?.title, 'Chamado')}</DialogTitle>
            <DialogDescription>{ticketText(selectedTicket?.subtitle, 'Sem protocolo')}</DialogDescription>
          </DialogHeader>
          {selectedTicket && <div className="space-y-4 text-sm"><dl className="grid gap-3 rounded-xl bg-muted/60 p-4 sm:grid-cols-2"><TicketInfo label="Situação" value={statusLabel(selectedTicket.status)} /><TicketInfo label="Prioridade" value={priorityLabel(selectedTicket.priority)} /><TicketInfo label="Categoria" value={categoryLabel(selectedTicket.category)} /><TicketInfo label="Aberto em" value={formatTicketDate(selectedTicket.created_at)} /></dl><div><p className="text-xs font-semibold text-muted-foreground">Descrição</p><p className="mt-1.5 whitespace-pre-wrap leading-6 text-foreground">{ticketText(selectedTicket.description, 'Nenhuma descrição disponível.')}</p></div><PublicResponseTimeline ticketId={String(selectedTicket.id ?? '')} userId={access?.userId ?? null} canReply={can('support.create') && !['closed', 'canceled', 'cancelled'].includes(String(selectedTicket.status))} onReplied={() => void query.refetch()} /></div>}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ticketText(value: unknown, fallback: string) {
  return typeof value === 'string' && value.trim() ? value : fallback;
}

function statusLabel(value: unknown) {
  const key = ticketText(value, 'open');
  return statusLabels[key] ?? key;
}

function priorityLabel(value: unknown) {
  const key = ticketText(value, 'normal');
  return priorityLabels[key] ?? key;
}

function categoryLabel(value: unknown) {
  const key = ticketText(value, 'operacao');
  return categoryLabels[key] ?? key;
}

function formatTicketDate(value: unknown) {
  const date = typeof value === 'string' ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return 'Data não disponível';
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function TicketInfo({ label, value }: { label: string; value: string }) {
  return <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 font-medium text-foreground">{value}</dd></div>;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

/**
 * Linha do tempo de respostas públicas do chamado, visível ao cliente municipal.
 *
 * O contrato do portal é fail-closed: eventos sem visibility='shared' são
 * descartados também no cliente como defesa em profundidade.
 */
export function parsePublicSupportTimeline(value: unknown): Array<Record<string, unknown>> {
  const source = asRecord(value);
  if (!source || !Array.isArray(source.events)) return [];
  return source.events.filter((event): event is Record<string, unknown> => {
    const item = asRecord(event);
    return item?.visibility === 'shared';
  });
}

function PublicResponseTimeline({ ticketId, userId, canReply, onReplied }: { ticketId: string; userId: string | null; canReply: boolean; onReplied: () => void }) {
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [replySent, setReplySent] = useState(false);
  const query = useQuery({
    queryKey: ['portal', 'support-events', ticketId],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as PortalRpc)('portal_get_support_timeline', { p_ticket_id: ticketId });
      if (error) throw new Error(error.message);
      return parsePublicSupportTimeline(data);
    },
    retry: 0,
  });
  const timelineTimedOut = useAsyncTimeout(query.isLoading);

  // Resposta do cliente pelo contrato existente (portal_reply_support_ticket): fica visível ao suporte e na conversa.
  async function sendReply(event: FormEvent) {
    event.preventDefault();
    const message = reply.trim();
    if (!message || sending) return;
    setSending(true);
    setReplyError(null);
    setReplySent(false);
    const { error } = await (supabase.rpc as PortalRpc)('portal_reply_support_ticket', { p_ticket_id: ticketId, p_message: message });
    setSending(false);
    if (error) {
      setReplyError('Não foi possível enviar a resposta. O texto continua aqui para tentar de novo.');
      return;
    }
    setReply('');
    setReplySent(true);
    void query.refetch();
    onReplied();
  }

  return (
    <div className="rounded-lg border p-4" aria-label="Conversa do chamado">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <MessageCircle className="h-4 w-4" aria-hidden="true" />Conversa
      </p>

      {query.isLoading && !timelineTimedOut && (
        <p className="mt-3 text-sm text-muted-foreground" role="status">Carregando respostas…</p>
      )}

      {(query.isError || (query.isLoading && timelineTimedOut)) && (
        <div className="mt-3 space-y-3" role="alert">
          <div className="flex items-start gap-3 rounded-md border border-warning/30 bg-warning-soft p-3 text-sm text-foreground">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
            <div>
              <p className="font-medium">Respostas em integração</p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                Acompanhe o andamento do chamado pela situação acima. A linha do tempo de respostas
                da equipe aparecerá aqui assim que o contrato de eventos do portal for liberado, sem
                nova implantação. Suas mensagens permanecem registradas no protocolo.
              </p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Notas internas da equipe nunca são exibidas neste espaço.
          </p>
        </div>
      )}

      {query.data && query.data.length === 0 && (
        <p className="mt-3 text-sm text-muted-foreground">Nenhuma resposta registrada ainda.</p>
      )}

      {query.data && query.data.length > 0 && (() => {
        const publicEvents = query.data.filter((event) => event.visibility === 'shared');
        if (publicEvents.length === 0) return <p className="mt-3 text-sm text-muted-foreground">Nenhuma resposta registrada ainda.</p>;
        return (
          <ol className="mt-3 space-y-3" role="list">
            {publicEvents.map((event) => {
              const message = ticketText(event.message, '');
              const createdAt = formatTicketDate(event.created_at);
              return (
                <li key={String(event.id)} className="rounded-md border bg-muted/30 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs font-medium text-foreground">
                      {event.event_type === 'client_message'
                        ? (userId && event.actor_id === userId ? 'Você' : 'Sua equipe')
                        : message ? 'Suporte TCS' : 'Atualização do atendimento'}
                    </p>
                    <time className="text-xs text-muted-foreground">{createdAt}</time>
                  </div>
                  {message && <p className="mt-1 whitespace-pre-wrap leading-6 text-foreground">{message}</p>}
                </li>
              );
            })}
          </ol>
        );
      })()}

      {canReply && (
        <form className="mt-4 space-y-2 border-t border-border pt-4" onSubmit={sendReply}>
          <label className="block text-sm font-medium" htmlFor={`support-reply-${ticketId}`}>Responder</label>
          <textarea
            id={`support-reply-${ticketId}`}
            className="min-h-20 w-full rounded-lg border border-input bg-card p-3 text-sm"
            value={reply}
            onChange={(changeEvent) => { setReply(changeEvent.target.value); setReplySent(false); }}
            maxLength={8000}
            placeholder="Escreva sua mensagem para o suporte"
          />
          {replyError && <p className="rounded-md border border-destructive/30 bg-destructive-soft p-3 text-sm text-foreground" role="alert">{replyError}</p>}
          <p className="sr-only" role="status">{replySent ? 'Resposta enviada ao suporte.' : ''}</p>
          <Button type="submit" size="sm" disabled={sending || reply.trim().length === 0}>{sending ? 'Enviando…' : 'Enviar resposta'}</Button>
        </form>
      )}
    </div>
  );
}
