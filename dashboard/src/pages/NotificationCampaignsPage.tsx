import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toDateTimeInput } from '@/lib/dateInput';
import { SegmentedFilter } from '@/components/console-comms/SegmentedFilter';
import { KpiCard, KpiGrid } from '@/components/ui/KpiCard';
import { Sym } from '@/components/icons/TcsSymbols';
import { ToolbarActions, ToolbarSearch } from '@/components/layout/Toolbar';
import { PageHeader } from '@/components/domain/PageHeader';
import { Alert, AlertDescription } from '@/components/ui/Alert';
import { AsyncBoundary } from '@/components/states/AsyncBoundary';
import { Badge } from '@/components/ui/Badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/Table';
import { Button } from '@/components/ui/Button';
import { BrazilMunicipalityPicker, BrazilStateSelect } from '@/components/BrazilMunicipalityPicker';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { HighRiskDialog } from '@/components/ui/HighRiskDialog';
import { Inspector, InspectorSection } from '@/components/ui/Inspector';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useAdministrativeMutation } from '@/hooks/useAdministrativeMutation';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';

type Platform = 'android' | 'ios' | 'web';
type CampaignRole = 'agent' | 'supervisor' | 'admin' | 'master_admin';
type CampaignStatus = 'queued' | 'processing' | 'completed' | 'partial' | 'failed' | 'no_recipients';
type Campaign = { id: string; title: string; category: string; priority: string; municipio: string | null; target_platforms: string[]; target_roles: string[]; status: CampaignStatus; recipient_count: number; sent_count: number; failed_count: number; skipped_count?: number; failure_reason?: string | null; created_at: string; completed_at: string | null; scheduled_at?: string | null };
type Category = 'operational' | 'security' | 'token' | 'maintenance';
type Draft = { title: string; body: string; category: Category; priority: 'normal' | 'high'; municipio: string; uf: string; platforms: Platform[]; roles: CampaignRole[]; sendMode: 'now' | 'scheduled'; scheduledFor: string };
type Readiness = { total_active_endpoints?: number; eligible_users?: number; platforms?: { android?: number; ios?: number; web?: number } };

const platformLabels: Record<Platform, string> = { android: 'Android', ios: 'iOS', web: 'Web' };
const roleLabels: Record<CampaignRole, string> = { agent: 'Agente', supervisor: 'Supervisor', admin: 'Administrador', master_admin: 'Master Admin' };
const categoryLabels: Record<Category, string> = { operational: 'Operacional', maintenance: 'Manutenção', security: 'Segurança', token: 'Token' };
const statusLabels: Record<CampaignStatus, string> = { queued: 'Na fila', processing: 'Enviando', completed: 'Concluída', partial: 'Parcial', failed: 'Falhou', no_recipients: 'Sem destinatários' };
const statusTone: Record<CampaignStatus, 'info' | 'warning' | 'success' | 'destructive' | 'secondary'> = { queued: 'info', processing: 'info', completed: 'success', partial: 'warning', failed: 'destructive', no_recipients: 'secondary' };
const statusDescriptions: Record<CampaignStatus, string> = {
  queued: 'Aguardando o processador iniciar a entrega.',
  processing: 'O processador está enviando aos dispositivos elegíveis.',
  completed: 'Todas as tentativas elegíveis foram concluídas.',
  partial: 'Parte da audiência não recebeu; consulte o motivo.',
  failed: 'O processamento não pôde ser concluído.',
  no_recipients: 'Não havia dispositivo ativo, aprovado e compatível com o público e plataforma escolhidos.',
};

const emptyDraft: Draft = { title: '', body: '', category: 'operational', priority: 'normal', municipio: 'all', uf: '', platforms: ['android', 'ios'], roles: [], sendMode: 'now', scheduledFor: '' };

function isScheduled(campaign: Campaign) {
  return Boolean(campaign.scheduled_at && new Date(campaign.scheduled_at).getTime() > Date.now());
}

function audience(campaign: Campaign) {
  const roles = campaign.target_roles.length ? campaign.target_roles.map((role) => roleLabels[role as CampaignRole] ?? role).join(' e ') : 'Todos os perfis';
  return `${roles} · ${campaign.municipio || 'Todos os municípios'}`;
}

function platforms(campaign: Campaign) {
  return campaign.target_platforms.map((platform) => platformLabels[platform as Platform] ?? platform).join(' e ');
}

function delivery(campaign: Campaign) {
  if (isScheduled(campaign) && campaign.recipient_count === 0) return '—';
  return `${campaign.sent_count} de ${campaign.recipient_count}`;
}

export function NotificationCampaignsPage() {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [dispatchError, setDispatchError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | CampaignStatus>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const campaigns = useQuery({
    queryKey: ['notification-campaigns'],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as (fn: string, args?: Record<string, never>) => PromiseLike<{ data: Campaign[] | null; error: { message: string } | null }>)('list_notification_campaigns');
      if (error) throw error;
      return data ?? [];
    },
  });
  const create = useAdministrativeMutation<{ draft: Draft; reason: string }, unknown>({
    mutationFn: async ({ draft: nextDraft, reason }, operationId) => {
      const { data, error } = await (supabase.rpc as (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>)('create_notification_campaign', {
        p_title: nextDraft.title.trim(), p_body: nextDraft.body.trim(), p_category: nextDraft.category, p_priority: nextDraft.priority,
        p_municipio: nextDraft.municipio === 'all' ? null : nextDraft.municipio, p_platforms: nextDraft.platforms, p_roles: nextDraft.roles, p_payload: {},
        p_scheduled_at: nextDraft.sendMode === 'scheduled' && nextDraft.scheduledFor ? new Date(nextDraft.scheduledFor).toISOString() : null,
        p_reason: reason, p_operation_id: operationId,
      });
      if (error) throw error;
      return data;
    },
    invalidate: [['notification-campaigns'], ['audit-timeline']],
  });
  const readiness = useQuery({
    queryKey: ['notification-delivery-readiness'],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as (fn: string, args?: Record<string, never>) => PromiseLike<{ data: Readiness | null; error: { message: string } | null }>)('get_notification_delivery_readiness');
      if (error) throw error;
      return data;
    },
  });
  const all = useMemo(() => campaigns.data ?? [], [campaigns.data]);
  const rows = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('pt-BR');
    return all.filter((campaign) => (statusFilter === 'all' || campaign.status === statusFilter)
      && (!term || `${campaign.title} ${campaign.municipio ?? ''}`.toLocaleLowerCase('pt-BR').includes(term)));
  }, [all, statusFilter, search]);
  const selected = inspectorOpen ? rows.find((campaign) => campaign.id === selectedId) ?? null : null;
  const open = (id: string) => { setSelectedId(id); setInspectorOpen(true); };
  useEffect(() => {
    if (!selected) return undefined;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setInspectorOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected]);
  const summary = useMemo(() => summarize(all), [all]);

  return <section className="page-stack">
    <ToolbarActions>
      <ToolbarSearch value={search} onChange={setSearch} label="Buscar aviso" />
      <Button onClick={() => setDraft(emptyDraft)}><Plus />Novo aviso</Button>
    </ToolbarActions>
    <PageHeader
      title="Avisos push"
      description="Notificações para o app e o portal, com central interna sempre disponível"
    />
    {campaigns.data && <KpiGrid label="Resumo dos avisos">
      <KpiCard icon={Sym.send} tone="blue" label="Enviados" value={summary.sentThisMonth} unit="no mês" />
      <KpiCard icon={Sym.check_circle} tone="green" label="Taxa de entrega" value={summary.rate === null ? '—' : `${summary.rate}%`} foot={summary.recipients ? `${summary.sent.toLocaleString('pt-BR')} de ${summary.recipients.toLocaleString('pt-BR')} destinatários` : 'Sem entregas ainda'} />
      <KpiCard icon={Sym.calendar} tone="indigo" label="Agendados" value={summary.scheduled} foot={summary.nextScheduled ? formatDate(summary.nextScheduled) : 'Nenhum agendado'} />
      <KpiCard icon={Sym.warn} tone="red" label="Com falha" value={summary.failed} foot={summary.failed ? 'Consulte o motivo' : 'Nenhuma falha'} />
    </KpiGrid>}
    {readiness.data && <p className="text-[13px] text-muted-foreground">Prontidão de entrega: {readiness.data.total_active_endpoints ?? 0} dispositivos ativos · {readiness.data.eligible_users ?? 0} usuários elegíveis (Android {readiness.data.platforms?.android ?? 0} · iOS {readiness.data.platforms?.ios ?? 0} · Web {readiness.data.platforms?.web ?? 0}).</p>}
    {dispatchError && <Alert variant="destructive"><AlertDescription>{dispatchError}</AlertDescription></Alert>}
    <div>
      <div className="mb-2.5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-semibold leading-[22px]">Campanhas</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">Clique para ver o público e a linha do tempo de entrega.</p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as 'all' | CampaignStatus)}><SelectTrigger className="w-40" aria-label="Filtrar por situação"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todas as situações</SelectItem>{Object.entries(statusLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select>
          <Button variant="secondary" size="icon" aria-label="Atualizar campanhas" onClick={() => void campaigns.refetch()}><Sym.sync className={cn('!size-[17px]', campaigns.isFetching && 'animate-spin motion-reduce:animate-none')} strokeWidth={2} aria-hidden="true" /></Button>
        </div>
      </div>
      <div className="overflow-hidden rounded-lg bg-card shadow-card">
        <AsyncBoundary loading={campaigns.isLoading} error={campaigns.error} onRetry={() => void campaigns.refetch()} loadingLabel="Carregando campanhas…">
          {rows.length === 0 ? <p className="p-6 text-sm text-muted-foreground">Nenhuma campanha encontrada.</p> : <>
            <div className="overflow-x-auto">
              <Table className="min-w-[680px] table-fixed">
                <colgroup><col /><col className="w-[30%]" /><col className="w-[120px]" /><col className="w-[156px]" /></colgroup>
                <TableHeader><TableRow className="hover:bg-transparent"><TableHead className="pl-4">Aviso</TableHead><TableHead>Público</TableHead><TableHead className="text-right">Entrega</TableHead><TableHead className="pr-4">Situação</TableHead></TableRow></TableHeader>
                <TableBody>{rows.map((campaign) => {
                  const active = selected?.id === campaign.id;
                  return <TableRow key={campaign.id} className={cn('cursor-pointer', active && 'bg-primary/10 hover:bg-primary/10')} onClick={() => open(campaign.id)}>
                    <TableCell className="py-1.5 pl-4">
                      <button type="button" aria-pressed={active} className="block max-w-full truncate text-left font-medium leading-[18px] outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={(event) => { event.stopPropagation(); open(campaign.id); }}>{campaign.title}</button>
                      <p className="truncate text-[13px] leading-[18px] text-muted-foreground">{formatShort(isScheduled(campaign) ? campaign.scheduled_at as string : campaign.created_at)} · {categoryLabels[campaign.category as Category] ?? campaign.category} · {platforms(campaign)}</p>
                    </TableCell>
                    <TableCell className="truncate text-muted-foreground" title={audience(campaign)}>{audience(campaign)}</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{campaign.recipient_count === 0 && !isScheduled(campaign) ? '0 de 0' : delivery(campaign)}</TableCell>
                    <TableCell className="pr-4"><Badge variant={statusTone[campaign.status]} className="whitespace-nowrap">{statusLabels[campaign.status]}</Badge></TableCell>
                  </TableRow>;
                })}</TableBody>
              </Table>
            </div>
            <p className="border-t border-hairline px-4 py-2.5 text-[13px] text-muted-foreground">{rows.length} campanha{rows.length === 1 ? '' : 's'} recente{rows.length === 1 ? '' : 's'}</p>
          </>}
        </AsyncBoundary>
      </div>
    </div>
    {selected && <CampaignInspector campaign={selected} onClose={() => setInspectorOpen(false)} />}
    <CampaignDialog draft={draft} onChange={setDraft} onClose={() => setDraft(null)} onContinue={() => setConfirming(true)} />
    {draft && <HighRiskDialog open={confirming} title="Confirmar envio de aviso" description={`“${draft.title.trim()}” ${draft.sendMode === 'scheduled' ? 'será enviado automaticamente na data e hora escolhidas' : 'começa a ser enviado assim que você confirmar'}. A audiência é calculada no servidor por município, perfis e plataforma. O envio e cada tentativa de entrega ficam registrados. Não é possível retirar a notificação dos aparelhos depois de entregue.`} confirmLabel={draft.sendMode === 'scheduled' ? 'Agendar envio' : 'Enviar agora'} onClose={() => setConfirming(false)} onConfirm={async (reason) => { const result = await create.mutateAsync({ draft, reason }) as { ok?: boolean; error?: string; recipient_count?: number }; if (!result.ok) throw new Error(result.error); if (result.recipient_count === 0) setDispatchError('Não há usuários aprovados no público selecionado. Revise o município, os perfis e as plataformas.'); else if (draft.sendMode === 'scheduled') setDispatchError(null); else { const { error } = await supabase.functions.invoke('dispatch-notification-campaigns', { body: {} }); setDispatchError(error ? 'O aviso foi criado, mas a entrega complementar por Push não pôde iniciar. A central interna continua disponível.' : null); } await campaigns.refetch(); setConfirming(false); setDraft(null); }} />}
  </section>;
}

function summarize(all: Campaign[]) {
  const now = new Date();
  const thisMonth = (value: string) => { const date = new Date(value); return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth(); };
  const delivered = all.filter((campaign) => campaign.status !== 'queued' && campaign.recipient_count > 0);
  const sent = delivered.reduce((total, campaign) => total + campaign.sent_count, 0);
  const recipients = delivered.reduce((total, campaign) => total + campaign.recipient_count, 0);
  const scheduled = all.filter(isScheduled).sort((a, b) => String(a.scheduled_at).localeCompare(String(b.scheduled_at)));
  return {
    sentThisMonth: all.filter((campaign) => campaign.status !== 'queued' && thisMonth(campaign.created_at)).length,
    sent,
    recipients,
    rate: recipients ? Math.round((sent / recipients) * 100) : null,
    scheduled: scheduled.length,
    nextScheduled: scheduled[0]?.scheduled_at ?? null,
    failed: all.filter((campaign) => campaign.status === 'failed').length,
  };
}

function CampaignInspector({ campaign, onClose }: { campaign: Campaign; onClose: () => void }) {
  const reason = campaign.failure_reason === 'no_eligible_recipients'
    ? statusDescriptions.no_recipients
    : campaign.failure_reason === 'web_push_not_configured'
      ? 'Web Push ainda não configurado. O aviso continua na central interna.'
      : statusDescriptions[campaign.status];
  const timeline = [
    { label: 'Criada', when: formatDate(campaign.created_at), tone: 'bg-muted-foreground' },
    ...(campaign.scheduled_at ? [{ label: 'Agendada para', when: formatDate(campaign.scheduled_at), tone: 'bg-primary' }] : []),
    ...(campaign.completed_at ? [{ label: statusLabels[campaign.status], when: formatDate(campaign.completed_at), tone: campaign.status === 'failed' ? 'bg-destructive' : campaign.status === 'partial' ? 'bg-warning' : 'bg-success' }] : [{ label: statusLabels[campaign.status], when: 'Em andamento', tone: 'bg-primary' }]),
  ];
  const warn = ['partial', 'failed', 'no_recipients'].includes(campaign.status) || Boolean(campaign.failure_reason);
  const fields: Array<[string, string | number]> = [
    ['Categoria', categoryLabels[campaign.category as Category] ?? campaign.category],
    ['Prioridade', campaign.priority === 'high' ? 'Alta' : 'Normal'],
    ['Público', audience(campaign)],
    ['Plataformas', platforms(campaign)],
    ['Entregues', delivery(campaign)],
    ...(campaign.failed_count ? [['Falharam', campaign.failed_count] as [string, number]] : []),
    ...(campaign.skipped_count ? [['Não entregues', campaign.skipped_count] as [string, number]] : []),
  ];
  return <Inspector
    title="Campanha"
    onClose={onClose}
    aria-label={`Detalhe: ${campaign.title}`}
    className="fixed inset-y-0 right-0 z-40 !w-full rounded-none shadow-[0_0_0_0.5px_rgba(0,0,0,0.08),-12px_0_40px_rgba(0,0,0,0.12)] sm:!w-[380px]"
  >
    <InspectorSection>
      <Badge variant={statusTone[campaign.status]} className="w-fit">{statusLabels[campaign.status]}</Badge>
      <h3 className="text-[17px] font-semibold leading-[22px]">{campaign.title}</h3>
      {!warn && <p className="text-sm text-muted-foreground">{reason}</p>}
      <dl className="!mt-3 border-t border-hairline">
        {fields.map(([label, value]) => <div key={label} className="flex min-h-[41px] items-center justify-between gap-4 border-b border-hairline py-2 text-sm"><dt className="shrink-0 text-muted-foreground">{label}</dt><dd className="min-w-0 text-right font-medium">{value}</dd></div>)}
      </dl>
      {warn && <p role="note" className="!mt-4 rounded-[10px] bg-fill/[0.1] px-3.5 py-3 text-[13px] leading-[18px]">{reason}</p>}
    </InspectorSection>
    <InspectorSection title="Linha do tempo">
      <ol className="space-y-3">{timeline.map((step) => <li key={step.label} className="flex items-start gap-3"><span aria-hidden="true" className={cn('mt-[5px] h-2.5 w-2.5 shrink-0 rounded-full', step.tone)} /><span className="min-w-0"><span className="block text-sm font-semibold">{step.label}</span><span className="block text-[13px] text-muted-foreground">{step.when}</span></span></li>)}</ol>
    </InspectorSection>
  </Inspector>;
}

function ChipToggle({ on, label, onToggle }: { on: boolean; label: string; onToggle: () => void }) {
  return <button type="button" aria-pressed={on} onClick={onToggle} className={cn('h-8 rounded-full px-3 text-sm font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none', on ? 'bg-primary text-primary-foreground' : 'border border-border bg-card text-foreground hover:bg-muted')}>{label}</button>;
}

function CampaignDialog({ draft, onChange, onClose, onContinue }: { draft: Draft | null; onChange: (draft: Draft) => void; onClose: () => void; onContinue: () => void }) {
  if (!draft) return null;
  const toggle = (platform: Platform) => onChange({ ...draft, platforms: draft.platforms.includes(platform) ? draft.platforms.filter((value) => value !== platform) : [...draft.platforms, platform] });
  const toggleRole = (role: CampaignRole) => onChange({ ...draft, roles: draft.roles.includes(role) ? draft.roles.filter((value) => value !== role) : [...draft.roles, role] });
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto"><DialogHeader><DialogTitle>Novo aviso push</DialogTitle><DialogDescription>Escolha precisamente quem deve receber a comunicação.</DialogDescription></DialogHeader>
    <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_260px]">
      <div className="space-y-4">
        <div className="space-y-2"><Label htmlFor="campaign-title">Título</Label><Input id="campaign-title" value={draft.title} onChange={(event) => onChange({ ...draft, title: event.target.value })} /></div>
        <div className="space-y-2"><Label htmlFor="campaign-body">Mensagem</Label><Textarea id="campaign-body" rows={4} value={draft.body} onChange={(event) => onChange({ ...draft, body: event.target.value })} /></div>
        <div className="space-y-2"><p className="text-sm font-medium">Categoria</p><SegmentedFilter label="Categoria" value={draft.category} options={[['operational', 'Operacional'], ['maintenance', 'Manutenção'], ['security', 'Segurança'], ['token', 'Token']]} onChange={(category) => onChange({ ...draft, category })} className="grid-flow-row grid-cols-2 sm:grid-flow-col sm:grid-cols-none" /></div>
        <div className="space-y-2"><p className="text-sm font-medium">Prioridade</p><SegmentedFilter label="Prioridade" value={draft.priority} options={[['normal', 'Normal'], ['high', 'Alta']]} onChange={(priority) => onChange({ ...draft, priority })} className="sm:w-64" /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2"><Label>Estado</Label><BrazilStateSelect value={draft.uf} onValueChange={(uf) => onChange({ ...draft, uf, municipio: uf ? '' : 'all' })} includeAll /></div>
          <div className="space-y-2"><Label htmlFor="campaign-municipio">Município</Label>{draft.uf ? <BrazilMunicipalityPicker id="campaign-municipio" uf={draft.uf} value={draft.municipio} onValueChange={(municipio) => onChange({ ...draft, municipio })} /> : <Input id="campaign-municipio" value="Todos os municípios" disabled readOnly />}</div>
        </div>
        {draft.uf && !draft.municipio && <p className="text-xs text-muted-foreground">Escolha o município. O envio por estado inteiro não existe; para todo o país, selecione “Todos os estados”.</p>}
        <fieldset className="space-y-2"><legend className="text-sm font-medium">Perfis</legend><div className="flex flex-wrap gap-2">{(Object.keys(roleLabels) as CampaignRole[]).map((role) => <ChipToggle key={role} on={draft.roles.includes(role)} label={roleLabels[role]} onToggle={() => toggleRole(role)} />)}</div><p className="text-xs text-muted-foreground">Sem seleção, todos os perfis aprovados do município recebem.</p></fieldset>
        <fieldset className="space-y-2"><legend className="text-sm font-medium">Plataformas</legend><div className="flex flex-wrap gap-2">{(Object.keys(platformLabels) as Platform[]).map((platform) => <ChipToggle key={platform} on={draft.platforms.includes(platform)} label={platformLabels[platform]} onToggle={() => toggle(platform)} />)}</div></fieldset>
        <div className="space-y-2"><p className="text-sm font-medium">Envio</p><SegmentedFilter label="Envio" value={draft.sendMode} options={[['now', 'Enviar agora'], ['scheduled', 'Agendar']]} onChange={(sendMode) => onChange({ ...draft, sendMode })} className="sm:w-64" /></div>
        {draft.sendMode === 'scheduled' && <div className="space-y-2"><Label htmlFor="campaign-scheduled-for">Data e hora</Label><Input id="campaign-scheduled-for" type="datetime-local" value={draft.scheduledFor} min={toDateTimeInput(new Date(Date.now() + 5 * 60_000).toISOString())} onChange={(event) => onChange({ ...draft, scheduledFor: event.target.value })} /></div>}
      </div>
      <aside aria-label="Prévia da notificação" className="space-y-3">
        <p className="text-sm font-medium">Prévia</p>
        <div className="rounded-lg border border-border bg-muted p-3">
          <div className="rounded-lg bg-card p-3 shadow-sm">
            <p className="flex items-center justify-between text-xs text-muted-foreground"><span className="font-semibold text-foreground">TCS</span><span>agora</span></p>
            <p className="mt-1 break-words text-sm font-semibold">{draft.title.trim() || 'Título do aviso'}</p>
            <p className="mt-0.5 line-clamp-4 break-words text-sm text-muted-foreground">{draft.body.trim() || 'A mensagem aparece aqui.'}</p>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">O público é calculado no servidor por município, perfis e plataforma.</p>
      </aside>
    </div>
    <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button disabled={!draft.title.trim() || !draft.body.trim() || (Boolean(draft.uf) && !draft.municipio) || !draft.platforms.length || (draft.sendMode === 'scheduled' && !draft.scheduledFor)} onClick={onContinue}>Revisar envio</Button></DialogFooter></DialogContent></Dialog>;
}

function formatShort(value: string) { return new Date(value).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', ''); }
function formatDate(value: string) { return new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); }
