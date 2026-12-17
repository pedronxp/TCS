import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarPlus, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';
import { ToolbarActions } from '@/components/layout/Toolbar';
import { cn } from '@/lib/utils';
import { PortalState, RetryButton, Segmented, StatusPill } from '@/pages/portal/PortalParts';
import { longDateTime, officialProtocol, shortTime, statusTone, weekdayDate } from '@/pages/portal/portalPresentation';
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
  const [anchor, setAnchor] = useState<Date | null>(null);
  const [view, setView] = useState<AgendaView>('week');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [month, setMonth] = useState<Date | null>(null);
  const events = useMemo(() => (agenda.data?.items ?? []).map(toAgendaEvent).sort((left, right) => (left.at?.getTime() ?? Infinity) - (right.at?.getTime() ?? Infinity)), [agenda.data?.items]);
  const eventDays = useMemo(() => new Set(events.map((event) => event.day).filter((day): day is string => Boolean(day))), [events]);
  const anchorDate = anchor ?? defaultAnchor(events);
  const selectedDay = dayKey(anchorDate);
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

  const dayEvents = events.filter((event) => event.day === selectedDay);
  const selectedEvent = events.find((event) => event.id === selectedEventId) ?? null;
  const calendarMonth = month ?? firstOfMonth(anchorDate);
  const formMessage = open && message?.kind === 'error' ? message : null;
  const pageMessage = formMessage ? null : message;
  const days = view === 'day' ? [startOfDay(anchorDate)] : view === 'week' ? weekDays(anchorDate) : [];
  const monthTitle = capitalize(anchorDate.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }));
  const rangeLabel = view === 'week'
    ? weekRangeLabel(days)
    : view === 'day' ? weekdayDate(anchorDate) : `${events.filter((event) => event.at && event.at.getMonth() === anchorDate.getMonth() && event.at.getFullYear() === anchorDate.getFullYear()).length} compromissos no mês`;

  function pickDay(date: Date) {
    setAnchor(startOfDay(date));
    setMonth(null);
  }
  function step(direction: -1 | 1) {
    const next = new Date(anchorDate);
    if (view === 'month') next.setMonth(next.getMonth() + direction, 1);
    else next.setDate(next.getDate() + direction * (view === 'week' ? 7 : 1));
    pickDay(next);
    setSelectedEventId(null);
  }
  function selectEvent(event: AgendaEvent) {
    setSelectedEventId(event.id);
    if (event.at) pickDay(event.at);
  }

  return (
    <div className="flex flex-col lg:h-[calc(100dvh-52px)] lg:min-h-[560px] lg:flex-row">
      <ToolbarActions>
        <Button ref={formTriggerRef} onClick={() => setFormOpen(true)} disabled={!access.creationAllowed} aria-expanded={open} aria-haspopup="dialog"><CalendarPlus aria-hidden="true" />Novo agendamento</Button>
      </ToolbarActions>

      <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-card" aria-busy={agenda.isLoading} aria-labelledby="agenda-title">
        <header className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 pb-3 pt-5 sm:px-6">
          <div className="mr-auto flex min-w-0 items-baseline gap-3">
            <h1 id="agenda-title" className="text-[28px] font-bold leading-[34px] tracking-[-0.01em]"><span className="sr-only">Agenda · </span>{monthTitle}</h1>
            <p className="truncate text-[15px] text-muted-foreground">{rangeLabel}</p>
          </div>
          <div className="flex items-center gap-1.5">
            <Button type="button" variant="secondary" size="icon" className="h-[30px] w-[30px] max-lg:h-11 max-lg:w-11" aria-label={view === 'month' ? 'Mês anterior' : view === 'week' ? 'Semana anterior' : 'Dia anterior'} onClick={() => step(-1)}><ChevronLeft className="h-4 w-4" aria-hidden="true" /></Button>
            <Button type="button" variant="secondary" size="sm" className="h-[30px] max-lg:h-11" onClick={() => { pickDay(new Date()); setSelectedEventId(null); }}>Hoje</Button>
            <Button type="button" variant="secondary" size="icon" className="h-[30px] w-[30px] max-lg:h-11 max-lg:w-11" aria-label={view === 'month' ? 'Próximo mês' : view === 'week' ? 'Próxima semana' : 'Próximo dia'} onClick={() => step(1)}><ChevronRight className="h-4 w-4" aria-hidden="true" /></Button>
          </div>
          <Segmented label="Visualização da agenda" value={view} onChange={setView} options={[{ value: 'day', label: 'Dia' }, { value: 'week', label: 'Semana' }, { value: 'month', label: 'Mês' }]} className="sm:flex" />
        </header>

        {!access.creationAllowed && (
          <p className="mx-4 mb-3 rounded-lg bg-fill/[0.08] p-3 text-sm text-muted-foreground sm:mx-6" role="status">{portalRestrictionMessage(access.restrictionCause) || 'Novos agendamentos estão indisponíveis para este acesso.'}</p>
        )}
        {pageMessage && <p className={cn('mx-4 mb-3 rounded-lg p-3 text-sm sm:mx-6', pageMessage.kind === 'error' ? 'bg-destructive-soft text-destructive-ink' : 'bg-success-soft text-foreground')} role={pageMessage.kind === 'error' ? 'alert' : 'status'}>{pageMessage.text}</p>}

        {agenda.isLoading && !agendaTimedOut && <div className="space-y-2 px-4 sm:px-6" role="status" aria-label="Carregando agenda"><span className="sr-only">Carregando agenda…</span>{Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className="h-14 motion-reduce:animate-none" />)}</div>}
        {(agenda.isError || (agenda.isLoading && agendaTimedOut)) && <PortalState kind="error" title="Não foi possível carregar a agenda" description="Tente novamente sem perder os dados do formulário." action={<RetryButton onRetry={() => void agenda.refetch()} />} />}
        {agenda.data && (view === 'month'
          ? <MonthGrid month={firstOfMonth(anchorDate)} events={events} selectedDay={selectedDay} selectedEventId={selectedEvent?.id ?? null} onSelectDay={(date) => { pickDay(date); setSelectedEventId(null); }} onSelectEvent={selectEvent} />
          : <TimeGrid days={days} events={events} selectedEventId={selectedEvent?.id ?? null} onSelectEvent={selectEvent} />)}
      </section>

      <aside className="w-full shrink-0 border-t-[0.5px] border-hairline bg-card lg:w-[300px] lg:overflow-y-auto lg:border-l-[0.5px] lg:border-t-0" aria-label="Calendário e compromissos do dia">
        <MiniCalendar
          month={calendarMonth}
          selectedDay={selectedDay}
          eventDays={eventDays}
          onMonthChange={setMonth}
          onSelectDay={(day) => { pickDay(dayToDate(day)); setSelectedEventId(null); }}
        />
        <section className="border-t-[0.5px] border-hairline px-4 py-4" aria-labelledby="agenda-day-title">
          <h2 id="agenda-day-title" className="text-[17px] font-semibold leading-[22px]">{weekdayDate(anchorDate)}</h2>
          <p className="text-[13px] text-muted-foreground">{dayEvents.length === 0 ? 'Nenhum compromisso' : `${dayEvents.length} ${dayEvents.length === 1 ? 'compromisso' : 'compromissos'}`}</p>
          {dayEvents.length > 0 && (
            <ul className="mt-3 space-y-3">
              {dayEvents.map((event) => (
                <li key={event.id}>
                  <button type="button" aria-pressed={event.id === selectedEvent?.id} onClick={() => setSelectedEventId(event.id)} className="flex w-full items-stretch gap-3 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <span className="w-11 shrink-0 pt-0.5 text-xs tabular-nums text-muted-foreground">{event.at ? shortTime(event.at.toISOString()) : '—'}</span>
                    <span className={cn('w-[3px] shrink-0 rounded-full', EVENT_TONE[eventTone(event.status)].bar)} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className={cn('block text-sm font-semibold leading-5', event.id === selectedEvent?.id && 'text-primary')}>{event.title}</span>
                      {event.subtitle && <span className="block truncate text-xs text-muted-foreground">{event.subtitle}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        {selectedEvent && (
          <section className="mx-4 mb-4 rounded-lg bg-fill/[0.06] p-4" aria-label={`Detalhe: ${selectedEvent.title}`}>
            <div className="flex items-start justify-between gap-2">
              <StatusPill value={selectedEvent.status} />
              <Button type="button" variant="ghost" size="icon" className="-mr-2 -mt-1 h-7 w-7 shrink-0" onClick={() => setSelectedEventId(null)} aria-label="Fechar detalhe"><X className="h-4 w-4" aria-hidden="true" /></Button>
            </div>
            <h3 className="mt-2 text-[17px] font-semibold leading-[22px]">{selectedEvent.title}</h3>
            <p className="mt-0.5 text-[13px] text-muted-foreground">{selectedEvent.at ? longDateTime(selectedEvent.at.toISOString()) : 'Data não informada'}</p>
            <dl className="mt-3 divide-y divide-hairline text-sm">
              {selectedEvent.subtitle && <div className="flex justify-between gap-4 py-2"><dt className="text-muted-foreground">Local</dt><dd className="text-right font-medium">{selectedEvent.subtitle}</dd></div>}
              <div className="flex justify-between gap-4 py-2"><dt className="text-muted-foreground">Vistoria</dt><dd className="text-right font-medium">{selectedEvent.inspectionId ? 'Vinculada' : 'Sem vínculo'}</dd></div>
            </dl>
            {selectedEvent.inspectionId && (
              <Button asChild variant="secondary" className="mt-3 w-full text-primary"><Link to={`${root}/vistorias/${encodeURIComponent(selectedEvent.inspectionId)}?returnTo=${encodeURIComponent(`${root}/agenda`)}`}>Abrir vistoria</Link></Button>
            )}
          </section>
        )}
      </aside>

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

type AgendaView = 'day' | 'week' | 'month';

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

const HOUR_PX = 52;
const EVENT_PX = 46;

type EventTone = 'blue' | 'orange' | 'green' | 'gray';
const EVENT_TONE: Record<EventTone, { block: string; bar: string }> = {
  blue: { block: 'bg-[color-mix(in_srgb,var(--tile-blue)_13%,hsl(var(--card)))] text-[color:color-mix(in_srgb,var(--tile-blue)_75%,hsl(var(--foreground)))]', bar: 'bg-tile-blue' },
  orange: { block: 'bg-[color-mix(in_srgb,var(--tile-orange)_13%,hsl(var(--card)))] text-[color:color-mix(in_srgb,var(--tile-orange)_75%,hsl(var(--foreground)))]', bar: 'bg-tile-orange' },
  green: { block: 'bg-[color-mix(in_srgb,var(--tile-green)_13%,hsl(var(--card)))] text-[color:color-mix(in_srgb,var(--tile-green)_75%,hsl(var(--foreground)))]', bar: 'bg-tile-green' },
  gray: { block: 'bg-fill/[0.1] text-muted-foreground line-through', bar: 'bg-tile-gray' },
};

/** Cor pela situação que já vem do compromisso: agendado (azul), pendente (laranja), confirmado/concluído (verde), cancelado (cinza). */
function eventTone(status: string): EventTone {
  const key = status.toLowerCase();
  if (['pendente', 'pending', 'waiting'].includes(key)) return 'orange';
  if (['cancelado', 'cancelada', 'cancelled', 'canceled'].includes(key)) return 'gray';
  if (statusTone(key) === 'success') return 'green';
  return 'blue';
}

/** Semana com compromisso → hoje; senão o próximo compromisso; senão o último; senão hoje. */
function defaultAnchor(events: AgendaEvent[]) {
  const today = startOfToday();
  const week = weekDays(today);
  const end = new Date(week[6]); end.setDate(end.getDate() + 1);
  if (events.some((event) => event.at && event.at >= week[0] && event.at < end)) return today;
  const next = events.find((event) => event.at && event.at >= today)?.at;
  const last = [...events].reverse().find((event) => event.at)?.at;
  return startOfDay(next ?? last ?? today);
}

function startOfDay(date: Date) {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function weekDays(date: Date) {
  const start = startOfDay(date);
  start.setDate(start.getDate() - start.getDay());
  return Array.from({ length: 7 }, (_, index) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + index));
}

function weekRangeLabel(days: Date[]) {
  const first = days[0];
  const last = days[days.length - 1];
  if (!first || !last) return '';
  const sameMonth = first.getMonth() === last.getMonth();
  const end = sameMonth ? String(last.getDate()) : last.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '');
  const start = sameMonth ? String(first.getDate()) : first.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '');
  return `Semana de ${start} a ${end}`;
}

function capitalize(text: string) {
  return text.charAt(0).toLocaleUpperCase('pt-BR') + text.slice(1);
}

const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/** Grade por hora (Dia e Semana). O compromisso não traz duração: o bloco marca só o início. */
function TimeGrid({ days, events, selectedEventId, onSelectEvent }: { days: Date[]; events: AgendaEvent[]; selectedEventId: string | null; onSelectEvent: (event: AgendaEvent) => void }) {
  const keys = days.map(dayKey);
  const visible = events.filter((event) => event.day && keys.includes(event.day) && event.at);
  const hours = visible.map((event) => event.at!.getHours());
  const firstHour = Math.min(7, ...hours);
  const lastHour = Math.max(19, ...hours.map((hour) => hour + 1));
  const hourList = Array.from({ length: lastHour - firstHour + 1 }, (_, index) => firstHour + index);
  const today = dayKey(new Date());
  const now = new Date();
  const nowTop = (now.getHours() - firstHour + now.getMinutes() / 60) * HOUR_PX;
  const columns = { gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))` };
  return (
    <div className="relative min-h-0 flex-1 overflow-auto border-t-[0.5px] border-hairline" role="region" aria-label={days.length === 1 ? 'Compromissos do dia por hora' : 'Compromissos da semana por hora'} tabIndex={0}>
      <div className={cn(days.length > 1 && 'min-w-[720px]')}>
        <div className="sticky top-0 z-10 grid border-b-[0.5px] border-hairline bg-card" style={columns}>
          <span aria-hidden="true" />
          {days.map((date, index) => {
            const isToday = keys[index] === today;
            return (
              <div key={keys[index]} className="flex items-center justify-center gap-2 py-2.5 text-[13px]">
                <span className="text-muted-foreground">{WEEKDAY_SHORT[date.getDay()]}</span>
                <span className={cn('grid h-7 min-w-7 place-items-center rounded-full px-1 text-[15px] font-semibold tabular-nums', isToday && 'bg-tile-red text-white')}>{date.getDate()}</span>
              </div>
            );
          })}
        </div>
        <div className="grid pt-2" style={columns}>
          <div aria-hidden="true">
            {hourList.map((hour) => <div key={hour} className="relative" style={{ height: HOUR_PX }}><span className="absolute -top-2 right-2 text-[11px] tabular-nums text-muted-foreground">{String(hour).padStart(2, '0')}:00</span></div>)}
          </div>
          {days.map((date, index) => {
            const key = keys[index];
            const dayEvents = visible.filter((event) => event.day === key);
            return (
              <div key={key} className="relative border-l-[0.5px] border-hairline" style={{ height: hourList.length * HOUR_PX, backgroundImage: `repeating-linear-gradient(to bottom, hsl(var(--hairline)) 0 0.5px, transparent 0.5px ${HOUR_PX}px)` }}>
                {key === today && nowTop >= 0 && nowTop <= hourList.length * HOUR_PX && (
                  <span className="pointer-events-none absolute inset-x-0 z-[1] h-0.5 bg-tile-red" style={{ top: nowTop }} aria-hidden="true"><span className="absolute -left-1 -top-[3px] h-2 w-2 rounded-full bg-tile-red" /></span>
                )}
                {dayEvents.map((event) => {
                  const top = (event.at!.getHours() - firstHour + event.at!.getMinutes() / 60) * HOUR_PX;
                  const tone = EVENT_TONE[eventTone(event.status)];
                  const active = event.id === selectedEventId;
                  return (
                    <button
                      key={event.id}
                      type="button"
                      aria-pressed={active}
                      aria-label={`${event.title}, ${weekdayDate(date)} às ${shortTime(event.at!.toISOString())}`}
                      onClick={() => onSelectEvent(event)}
                      className={cn('absolute inset-x-1 overflow-hidden rounded-[7px] px-2 py-1 text-left text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', tone.block, active && 'ring-2 ring-current')}
                      style={{ top: top + 1, height: EVENT_PX }}
                    >
                      <span className="block truncate font-semibold">{event.title}</span>
                      <span className="block truncate">{[shortTime(event.at!.toISOString()), event.subtitle].filter(Boolean).join(' · ')}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function MonthGrid({ month, events, selectedDay, selectedEventId, onSelectDay, onSelectEvent }: { month: Date; events: AgendaEvent[]; selectedDay: string; selectedEventId: string | null; onSelectDay: (date: Date) => void; onSelectEvent: (event: AgendaEvent) => void }) {
  const start = new Date(month.getFullYear(), month.getMonth(), 1 - month.getDay());
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const weeks = Math.ceil((month.getDay() + daysInMonth) / 7);
  const cells = Array.from({ length: weeks * 7 }, (_, index) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + index));
  const today = dayKey(new Date());
  return (
    <div className="relative min-h-0 flex-1 overflow-auto border-t-[0.5px] border-hairline" role="region" aria-label="Compromissos do mês" tabIndex={0}>
      <div className="grid min-w-[720px] grid-cols-7 border-b-[0.5px] border-hairline text-center text-[13px] text-muted-foreground" aria-hidden="true">
        {WEEKDAY_SHORT.map((label) => <span key={label} className="py-2">{label}</span>)}
      </div>
      <div className="grid min-w-[720px] grid-cols-7">
        {cells.map((date) => {
          const key = dayKey(date);
          const inMonth = date.getMonth() === month.getMonth();
          const dayEvents = events.filter((event) => event.day === key);
          return (
            <div key={key} className={cn('min-h-[104px] border-b-[0.5px] border-r-[0.5px] border-hairline p-1.5', !inMonth && 'bg-fill/[0.04]', key === selectedDay && 'bg-primary/[0.06]')}>
              <button type="button" onClick={() => onSelectDay(date)} aria-label={weekdayDate(date)} className={cn('grid h-6 min-w-6 place-items-center rounded-full px-1 text-[13px] tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', key === today ? 'bg-tile-red font-semibold text-white' : inMonth ? 'text-foreground' : 'text-muted-foreground')}>{date.getDate()}</button>
              <ul className="mt-1 space-y-0.5">
                {dayEvents.slice(0, 3).map((event) => (
                  <li key={event.id}>
                    <button type="button" aria-pressed={event.id === selectedEventId} onClick={() => onSelectEvent(event)} className={cn('block w-full truncate rounded-[5px] px-1.5 py-0.5 text-left text-[11px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', EVENT_TONE[eventTone(event.status)].block)}>
                      {event.at ? `${shortTime(event.at.toISOString())} ` : ''}{event.title}
                    </button>
                  </li>
                ))}
                {dayEvents.length > 3 && <li><button type="button" onClick={() => onSelectDay(date)} className="px-1.5 text-[11px] text-muted-foreground hover:text-foreground">+{dayEvents.length - 3} mais</button></li>}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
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
    <section className="px-3 pb-3 pt-4" aria-label="Calendário do mês">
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
                selected ? 'bg-tile-red font-semibold text-white' : key === today ? 'font-semibold text-tile-red hover:bg-fill/[0.08]' : 'hover:bg-fill/[0.08]',
              )}
            >
              {date.getDate()}
              {hasEvents && <span className={cn('absolute bottom-0.5 h-1 w-1 rounded-full', selected ? 'bg-white' : 'bg-foreground/50')} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </section>
  );
}
