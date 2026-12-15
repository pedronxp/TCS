import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';
import { PageHeader } from '@/components/domain/PageHeader';
import { cn } from '@/lib/utils';
import { PortalState, RetryButton, StatusPill } from '@/pages/portal/PortalParts';
import { longDateTime, officialProtocol, shortTime, weekdayDate } from '@/pages/portal/portalPresentation';
import { usePortalAuth } from '@/contexts/PortalAuthContext';
import { fetchPortalWorkspace, portalHome, portalRestrictionMessage } from '@/lib/portal';
import { supabase } from '@/lib/supabase';
import { useAsyncTimeout } from '@/pages/portal/useAsyncTimeout';

export function PortalAgendaPage() {
  const { access } = usePortalAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedOpen = searchParams.get('novo') === '1';
  const open = requestedOpen && access?.creationAllowed === true;
  const formTriggerRef = useRef<HTMLButtonElement>(null);
  const agenda = useQuery({
    queryKey: ['portal', 'workspace', 'agenda', access?.userId, access?.accountKind, access?.organizationId, access?.role],
    queryFn: () => fetchPortalWorkspace('agenda'),
    enabled: Boolean(access),
  });
  const inspections = useQuery({
    queryKey: ['portal', 'workspace', 'vistorias', 'agenda', access?.userId, access?.accountKind, access?.organizationId, access?.role],
    queryFn: () => fetchPortalWorkspace('vistorias'),
    enabled: Boolean(access && open),
  });
  const [title, setTitle] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [inspectionId, setInspectionId] = useState('');
  const [notes, setNotes] = useState('');
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [month, setMonth] = useState<Date | null>(null);
  const events = useMemo(() => (agenda.data?.items ?? []).map(toAgendaEvent).sort((left, right) => (left.at?.getTime() ?? Infinity) - (right.at?.getTime() ?? Infinity)), [agenda.data?.items]);
  const eventDays = useMemo(() => new Set(events.map((event) => event.day).filter((day): day is string => Boolean(day))), [events]);
  const agendaTimedOut = useAsyncTimeout(agenda.isLoading);
  const inspectionsTimedOut = useAsyncTimeout(inspections.isLoading);
  const inspectionsUnavailable = inspections.isError || inspectionsTimedOut;

  useEffect(() => {
    if (!access || !requestedOpen || access.creationAllowed) return;
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.delete('novo');
      return next;
    }, { replace: true });
  }, [access, requestedOpen, setSearchParams]);

  if (!access) return null;
  const root = portalHome(access.accountKind);

  function setFormOpen(nextOpen: boolean, restoreFocus = false) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (nextOpen) next.set('novo', '1');
      else next.delete('novo');
      return next;
    }, { replace: true });
    if (nextOpen) setMessage(null);
    if (!nextOpen && restoreFocus) requestAnimationFrame(() => formTriggerRef.current?.focus());
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsedDate = new Date(scheduledAt);
    if (!title.trim() || Number.isNaN(parsedDate.getTime())) {
      setMessage({ kind: 'error', text: 'Revise o título, a data e a hora do compromisso.' });
      return;
    }
    setSubmitting(true);
    setMessage(null);
    try {
      const { error } = await supabase.rpc('portal_create_appointment', {
        p_inspection_id: inspectionId || undefined,
        p_title: title.trim(),
        p_scheduled_at: parsedDate.toISOString(),
        p_notes: notes.trim() || undefined,
      });
      if (error) throw new Error(error.message);
      setFormOpen(false);
      setTitle('');
      setScheduledAt('');
      setInspectionId('');
      setNotes('');
      setMessage({ kind: 'success', text: 'Agendamento criado e incluído na agenda.' });
      void agenda.refetch();
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : '';
      setMessage({
        kind: 'error',
        text: detail.includes('invalid_appointment')
          ? 'Escolha uma data e hora futura e um título entre 3 e 150 caracteres.'
          : detail.includes('appointment_create_not_allowed')
            ? 'Seu vínculo ou assinatura não permite criar agendamentos neste momento.'
            : 'Não foi possível criar o agendamento. Nenhuma alteração foi salva.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  const visibleEvents = selectedDay ? events.filter((event) => event.day === selectedDay) : events;
  const groups = groupByDay(visibleEvents);
  const selectedEvent = events.find((event) => event.id === selectedEventId) ?? null;
  const calendarMonth = month ?? firstOfMonth(events.find((event) => event.at && event.at >= startOfToday())?.at ?? events[0]?.at ?? new Date());
  const formMessage = open && message?.kind === 'error' ? message : null;
  const pageMessage = formMessage ? null : message;
  const countLabel = `${events.length} ${events.length === 1 ? 'compromisso' : 'compromissos'}`;

  return (
    <div className="page-stack">
      <PageHeader
        title="Agenda"
        description={agenda.data ? `${countLabel} no seu escopo` : 'Compromissos vinculados às vistorias autorizadas para o seu escopo.'}
        actions={<Button ref={formTriggerRef} onClick={() => setFormOpen(true)} disabled={!access.creationAllowed} aria-expanded={open} aria-haspopup="dialog"><CalendarPlus aria-hidden="true" />Novo agendamento</Button>}
      />

      {!access.creationAllowed && (
        <p className="rounded-xl border border-border bg-muted p-4 text-sm text-muted-foreground" role="status">{portalRestrictionMessage(access.restrictionCause) || 'Novos agendamentos estão indisponíveis para este acesso.'}</p>
      )}
      {pageMessage && <p className={`rounded-xl border p-3 text-sm ${pageMessage.kind === 'error' ? 'border-destructive/30 bg-destructive-soft text-destructive' : 'border-success/30 bg-success-soft text-foreground'}`} role={pageMessage.kind === 'error' ? 'alert' : 'status'}>{pageMessage.text}</p>}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <section className="overflow-hidden rounded-xl border border-border bg-card" aria-busy={agenda.isLoading} aria-labelledby="agenda-list-title">
          <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
            <h2 id="agenda-list-title" className="text-[17px] font-semibold leading-[22px]">{selectedDay ? weekdayDate(dayToDate(selectedDay)) : 'Próximos compromissos'}</h2>
            {selectedDay && <Button variant="ghost" size="sm" className="text-primary" onClick={() => setSelectedDay(null)}>Ver todos</Button>}
          </header>
          {agenda.isLoading && !agendaTimedOut && <div className="space-y-2 p-4" role="status" aria-label="Carregando agenda"><span className="sr-only">Carregando agenda…</span>{Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className="h-14 motion-reduce:animate-none" />)}</div>}
          {(agenda.isError || (agenda.isLoading && agendaTimedOut)) && <PortalState kind="error" title="Não foi possível carregar a agenda" description="Tente novamente sem perder os dados do formulário." action={<RetryButton onRetry={() => void agenda.refetch()} />} />}
          {agenda.data && visibleEvents.length === 0 && (
            <PortalState
              icon={CalendarDays}
              title={selectedDay ? 'Nenhum compromisso neste dia' : 'Nenhum compromisso agendado'}
              description={selectedDay ? 'Escolha outro dia no calendário ou veja todos os compromissos.' : access.creationAllowed ? 'Crie o primeiro compromisso para organizar a próxima ação.' : 'Quando um compromisso for criado no seu escopo, ele aparecerá aqui.'}
            />
          )}
          {agenda.data && groups.map((group) => (
            <div key={group.key}>
              <h3 className="flex items-baseline justify-between bg-muted/60 px-4 py-1.5 text-xs font-semibold text-muted-foreground sm:px-5">
                <span>{group.label}</span>
                <span className="font-normal">{group.items.length} {group.items.length === 1 ? 'compromisso' : 'compromissos'}</span>
              </h3>
              <ul className="divide-y divide-border">
                {group.items.map((event) => {
                  const active = event.id === selectedEvent?.id;
                  return (
                    <li key={event.id}>
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedEventId(active ? null : event.id)}
                        className={cn('flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted focus-visible:outline-none sm:px-5', active && 'bg-primary/10 hover:bg-primary/10')}
                      >
                        <span className="w-12 shrink-0 text-sm font-semibold tabular-nums">{event.at ? shortTime(event.at.toISOString()) : '—'}</span>
                        <span className="h-10 w-1 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium">{event.title}</span>
                          <span className="block truncate text-xs text-muted-foreground">{[event.subtitle, event.inspectionId ? 'Vinculado a uma vistoria' : null].filter(Boolean).join(' · ') || 'Sem vínculo'}</span>
                        </span>
                        <StatusPill value={event.status} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>

        <aside className="w-full space-y-4 sm:max-w-md xl:max-w-none" aria-label="Calendário">
          <MiniCalendar
            month={calendarMonth}
            selectedDay={selectedDay}
            eventDays={eventDays}
            onMonthChange={setMonth}
            onSelectDay={(day) => { setSelectedDay(day === selectedDay ? null : day); setSelectedEventId(null); }}
          />
          {selectedEvent && (
            <section className="overflow-hidden rounded-xl border border-border bg-card" aria-label={`Detalhe: ${selectedEvent.title}`}>
              <header className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
                <div className="min-w-0">
                  <h2 className="text-[17px] font-semibold leading-[22px]">{selectedEvent.title}</h2>
                  <p className="text-xs text-muted-foreground">{selectedEvent.at ? longDateTime(selectedEvent.at.toISOString()) : 'Data não informada'}</p>
                </div>
                <Button type="button" variant="ghost" size="icon" className="-mr-2 h-8 w-8 shrink-0" onClick={() => setSelectedEventId(null)} aria-label="Fechar detalhe"><X className="h-4 w-4" aria-hidden="true" /></Button>
              </header>
              <dl className="space-y-2 px-4 py-3 text-sm">
                <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Situação</dt><dd><StatusPill value={selectedEvent.status} /></dd></div>
                {selectedEvent.subtitle && <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Local</dt><dd className="text-right font-medium">{selectedEvent.subtitle}</dd></div>}
                <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Vistoria</dt><dd className="text-right font-medium">{selectedEvent.inspectionId ? 'Vinculada' : 'Sem vínculo'}</dd></div>
              </dl>
              {selectedEvent.inspectionId && (
                <footer className="border-t border-border bg-muted px-4 py-3">
                  <Button asChild size="sm"><Link to={`${root}/vistorias/${encodeURIComponent(selectedEvent.inspectionId)}?returnTo=${encodeURIComponent(`${root}/agenda`)}`}>Ver vistoria</Link></Button>
                </footer>
              )}
            </section>
          )}
        </aside>
      </div>

      <Dialog open={open && access.creationAllowed} onOpenChange={(next) => { if (!next && !submitting) setFormOpen(false, true); }}>
        <DialogContent className="max-w-xl" onCloseAutoFocus={(event) => { event.preventDefault(); formTriggerRef.current?.focus(); }}>
          <DialogHeader>
            <DialogTitle className="text-[17px]">Novo agendamento</DialogTitle>
            <DialogDescription>Informe quando acontecerá e vincule uma vistoria somente quando necessário.</DialogDescription>
          </DialogHeader>
          <form id="new-appointment-form" className="grid gap-4" onSubmit={submit}>
            <label className="text-sm font-medium" htmlFor="appointment-title">Título<Input id="appointment-title" className="mt-1.5" value={title} onChange={(event) => setTitle(event.target.value)} minLength={3} maxLength={150} required autoFocus /></label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium" htmlFor="appointment-date">Data e hora<Input id="appointment-date" className="mt-1.5" type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} required /></label>
              <label className="text-sm font-medium" htmlFor="appointment-inspection">Vistoria
                <select id="appointment-inspection" className="mt-1.5 h-11 w-full rounded-md border border-border bg-card px-3 text-sm" value={inspectionId} onChange={(event) => setInspectionId(event.target.value)} disabled={inspections.isLoading || inspectionsUnavailable}>
                  <option value="">{inspections.isLoading && !inspectionsTimedOut ? 'Carregando vistorias…' : inspectionsUnavailable ? 'Vistorias indisponíveis' : 'Sem vínculo'}</option>
                  {inspections.data?.items.map((item) => <option key={String(item.id)} value={String(item.id)}>{[officialProtocol(item.protocol ?? item.title), typeof item.address === 'string' ? item.address : null].filter(Boolean).join(' · ')}</option>)}
                </select>
              </label>
            </div>
            {inspectionsUnavailable && <p className="text-sm text-destructive" role="alert">Não foi possível carregar as vistorias. Você ainda pode salvar o compromisso sem vínculo. <button type="button" className="font-semibold underline underline-offset-4" onClick={() => void inspections.refetch()}>Tentar novamente</button></p>}
            <label className="text-sm font-medium" htmlFor="appointment-notes">Observações<textarea id="appointment-notes" className="mt-1.5 min-h-24 w-full rounded-md border border-border bg-card p-3 text-sm" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={1000} /></label>
            {formMessage && <p className="rounded-md border border-destructive/30 bg-destructive-soft p-3 text-sm text-destructive" role="alert">{formMessage.text}</p>}
            <p className="text-xs text-muted-foreground">O título precisa ter de 3 a 150 caracteres.</p>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setFormOpen(false, true)} disabled={submitting}>Cancelar</Button>
            <Button type="submit" form="new-appointment-form" disabled={submitting}>{submitting ? 'Salvando…' : 'Salvar agendamento'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

type AgendaEvent = { id: string; title: string; subtitle: string | null; status: string; at: Date | null; day: string | null; inspectionId: string | null };

function toAgendaEvent(item: Record<string, unknown>, index: number): AgendaEvent {
  const raw = typeof item.scheduled_at === 'string' ? new Date(item.scheduled_at) : null;
  const at = raw && !Number.isNaN(raw.getTime()) ? raw : null;
  return {
    id: String(item.id ?? index),
    title: String(item.title ?? 'Compromisso'),
    subtitle: typeof item.subtitle === 'string' && item.subtitle ? item.subtitle : null,
    status: String(item.status ?? 'agendado'),
    at,
    day: at ? dayKey(at) : null,
    inspectionId: item.inspection_id ? String(item.inspection_id) : null,
  };
}

function dayKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function dayToDate(day: string) {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
}

function startOfToday() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
}

function firstOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function groupByDay(events: AgendaEvent[]) {
  const groups = new Map<string, { key: string; label: string; items: AgendaEvent[] }>();
  events.forEach((event) => {
    const key = event.day ?? 'sem-data';
    if (!groups.has(key)) groups.set(key, { key, label: event.at ? weekdayDate(event.at) : 'Data não informada', items: [] });
    groups.get(key)!.items.push(event);
  });
  return Array.from(groups.values());
}

const WEEKDAYS = [['D', 'Domingo'], ['S', 'Segunda'], ['T', 'Terça'], ['Q', 'Quarta'], ['Q', 'Quinta'], ['S', 'Sexta'], ['S', 'Sábado']] as const;

function MiniCalendar({ month, selectedDay, eventDays, onMonthChange, onSelectDay }: { month: Date; selectedDay: string | null; eventDays: Set<string>; onMonthChange: (month: Date) => void; onSelectDay: (day: string) => void }) {
  const today = dayKey(new Date());
  const offset = month.getDay();
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((offset + daysInMonth) / 7) * 7 }, (_, index) => {
    const date = index - offset + 1;
    return date >= 1 && date <= daysInMonth ? new Date(month.getFullYear(), month.getMonth(), date) : null;
  });
  const title = month.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return (
    <section className="rounded-xl border border-border bg-card p-3" aria-label="Calendário do mês">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="pl-1 text-sm font-semibold">{title.charAt(0).toLocaleUpperCase('pt-BR') + title.slice(1)}</h2>
        <div className="flex items-center">
          <Button type="button" variant="ghost" size="sm" className="h-8 px-2 text-primary" onClick={() => onMonthChange(firstOfMonth(new Date()))}>Hoje</Button>
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="Mês anterior" onClick={() => onMonthChange(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft className="h-4 w-4" aria-hidden="true" /></Button>
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="Próximo mês" onClick={() => onMonthChange(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight className="h-4 w-4" aria-hidden="true" /></Button>
        </div>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-muted-foreground" aria-hidden="true">
        {WEEKDAYS.map(([short, long]) => <span key={long} className="py-1">{short}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5">
        {cells.map((date, index) => {
          if (!date) return <span key={`empty-${index}`} />;
          const key = dayKey(date);
          const selected = key === selectedDay;
          const hasEvents = eventDays.has(key);
          return (
            <button
              key={key}
              type="button"
              aria-pressed={selected}
              aria-label={`${weekdayDate(date)}${hasEvents ? ', com compromissos' : ''}`}
              onClick={() => onSelectDay(key)}
              className={cn(
                'relative mx-auto grid h-9 w-9 place-items-center rounded-full text-[13px] tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected ? 'bg-primary font-semibold text-primary-foreground' : key === today ? 'font-semibold text-primary hover:bg-muted' : 'hover:bg-muted',
              )}
            >
              {date.getDate()}
              {hasEvents && <span className={cn('absolute bottom-1 h-1 w-1 rounded-full', selected ? 'bg-primary-foreground' : 'bg-primary')} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </section>
  );
}
