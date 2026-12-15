import { useDeferredValue, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Copy, Download, FileSearch, Search, UsersRound } from 'lucide-react';
import { ConsoleKpi, ConsoleKpiGrid, ConsoleStatus } from '@/components/console/ConsoleKpi';
import { PageHeader } from '@/components/domain/PageHeader';
import { AsyncBoundary } from '@/components/states/AsyncBoundary';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Inspector, InspectorField, InspectorSection } from '@/components/ui/Inspector';
import { Segmented } from '@/components/ui/Segmented';
import { ToolbarActions, useHideGlobalSearch } from '@/components/layout/Toolbar';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/Table';
import { jsonArray, jsonObject, jsonString } from '@/lib/json';
import { ptBrLabel } from '@/lib/ptBrLabels';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import type { Json } from '@/types/supabase';

interface AuditRow {
  source: string;
  id: string;
  type: string;
  entity: string;
  entityId: string | null;
  actor: string;
  result: string;
  reason: string | null;
  createdAt: string;
}

type TimeRange = 'today' | '7d' | '30d';
type SourceFilter = 'all' | 'access' | 'configuration' | 'links' | 'technical';
type ResultFilter = 'all' | 'allowed' | 'review';

const timeRanges: ReadonlyArray<{ value: TimeRange; label: string }> = [
  { value: 'today', label: 'Hoje' },
  { value: '7d', label: '7 dias' },
  { value: '30d', label: '30 dias' },
];
const sourceFilters: ReadonlyArray<{ value: SourceFilter; label: string }> = [
  { value: 'all', label: 'Todas as fontes' },
  { value: 'access', label: 'Acesso' },
  { value: 'configuration', label: 'Configuração' },
  { value: 'links', label: 'Vínculos' },
  { value: 'technical', label: 'Eventos técnicos' },
];
const resultFilters: ReadonlyArray<{ value: ResultFilter; label: string }> = [
  { value: 'all', label: 'Todos' },
  { value: 'allowed', label: 'Sucesso' },
  { value: 'review', label: 'Exigem revisão' },
];
const reviewResults = ['denied', 'failed', 'error'];

export function AuditPage() {
  const { user, profile } = useAuth();
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [resultFilter, setResultFilter] = useState<ResultFilter>('all');
  const [timeRange, setTimeRange] = useState<TimeRange>('today');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const deferredSearch = useDeferredValue(search);
  const from = rangeStart(timeRange);
  const source = sourceFilter === 'technical' ? 'technical' : 'all';
  const result = resultFilter === 'allowed' ? 'allowed' : 'all';
  const query = useQuery({
    queryKey: ['audit-timeline', user?.id, profile?.role, deferredSearch, source, result, timeRange],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_internal_audit_timeline', {
        p_search: deferredSearch || undefined,
        p_source: source === 'all' ? undefined : source,
        p_result: result === 'all' ? undefined : result,
        p_from: from,
        p_to: undefined,
        p_limit: 250,
      });
      if (error) throw error;
      return jsonArray(data).map(parseAuditRow).filter((row): row is AuditRow => row !== null);
    },
  });
  const rows = useMemo(
    () => consolidateAuditRows(query.data ?? [])
      .filter((row) => (sourceFilter === 'technical' ? row.source === 'technical' : row.source !== 'technical'))
      .filter((row) => sourceFilter === 'technical' || matchesCategory(row, sourceFilter))
      .filter((row) => resultFilter !== 'review' || reviewResults.includes(row.result)),
    [query.data, resultFilter, sourceFilter],
  );
  const selected = rows.find((row) => auditKey(row) === selectedKey) ?? null;
  const metrics = useMemo(() => ({
    total: rows.length,
    successful: rows.filter((row) => row.result === 'allowed').length,
    needsReview: rows.filter((row) => reviewResults.includes(row.result)).length,
    actors: new Set(rows.map((row) => row.actor).filter((actor) => actor !== 'Sistema')).size,
  }), [rows]);

  // Prancha: a barra leva só "Exportar trilha"; a busca é a da trilha.
  useHideGlobalSearch();

  function copyRecord(row: AuditRow) {
    const text = [
      `Ação: ${auditActionLabel(row.type)}`,
      `Quando: ${formatDateTime(row.createdAt)}`,
      `Responsável: ${row.actor}`,
      `Recurso: ${auditEntityLabel(row.entity)}${row.entityId ? ` · ${row.entityId}` : ''}`,
      `Origem: ${auditSourceLabel(row.source)}`,
      `Resultado: ${auditResultLabel(row.result)}`,
      `Identificador: ${row.id}`,
      `Motivo: ${row.reason || '—'}`,
    ].join('\n');
    void navigator.clipboard?.writeText(text).then(() => setCopied(row.id)).catch(() => setCopied(null));
  }

  return (
    <div className="page-stack">
      <ToolbarActions>
        <Button disabled={!rows.length} onClick={() => exportAuditRows(rows)}>
          <Download />
          Exportar trilha
        </Button>
      </ToolbarActions>

      <PageHeader
        title="Auditoria"
        description="Trilha imutável de ações na plataforma · contexto sanitizado"
        segments={<Segmented label="Período" value={timeRange} options={timeRanges} onChange={setTimeRange} />}
      />

      <ConsoleKpiGrid label="Resumo da auditoria">
        <ConsoleKpi label="Registros" value={metrics.total} hint="No período e filtros atuais" icon={FileSearch} tone="info" />
        <ConsoleKpi label="Ações concluídas" value={metrics.successful} hint="Resultado: sucesso" icon={CheckCircle2} tone="success" />
        <ConsoleKpi label="Exigem revisão" value={metrics.needsReview} hint="Negadas ou com falha" icon={AlertTriangle} tone={metrics.needsReview ? 'warning' : 'neutral'} />
        <ConsoleKpi label="Responsáveis" value={metrics.actors} hint="Pessoas diferentes" icon={UsersRound} tone="neutral" />
      </ConsoleKpiGrid>

      <div className="flex flex-col items-start gap-5 xl:flex-row">
        <div className="w-full min-w-0 flex-1 space-y-3">
          <div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center xl:flex-nowrap">
            <label className="relative lg:w-60 lg:shrink-0 xl:mr-auto">
              <span className="sr-only">Buscar auditoria</span>
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Pessoa, recurso ou identificador" className="h-[30px] border-0 bg-fill/[0.12] pl-8" />
            </label>
            <Segmented label="Fonte" value={sourceFilter} options={sourceFilters} onChange={setSourceFilter} className="sm:flex" />
            <Segmented label="Resultado" value={resultFilter} options={resultFilters} onChange={setResultFilter} className="sm:flex" />
          </div>

          <div className="overflow-hidden rounded-lg bg-card shadow-card">
            <AsyncBoundary
              loading={query.isLoading}
              error={query.error}
              onRetry={() => void query.refetch()}
            >
              {rows.length ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="hidden h-[34px] pl-4 sm:table-cell">Quando</TableHead>
                      <TableHead className="h-[34px] pl-4 sm:pl-2">Ação</TableHead>
                      <TableHead className="hidden h-[34px] md:table-cell">Responsável</TableHead>
                      <TableHead className="hidden h-[34px] xl:table-cell">Recurso</TableHead>
                      <TableHead className="h-[34px] pr-4">Resultado</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => {
                      const isSelected = selected ? auditKey(selected) === auditKey(row) : false;
                      return (
                        <TableRow
                          key={auditKey(row)}
                          data-state={isSelected ? 'selected' : undefined}
                          className="cursor-pointer data-[state=selected]:bg-accent"
                          onClick={() => setSelectedKey(auditKey(row))}
                        >
                          <TableCell className="hidden whitespace-nowrap py-[6.5px] pl-4 tabular-nums text-muted-foreground sm:table-cell">
                            <time dateTime={row.createdAt}>{formatShort(row.createdAt)}</time>
                          </TableCell>
                          <TableCell className="w-full max-w-0 py-[6.5px] pl-4 sm:pl-2">
                            <Button
                              type="button"
                              variant="link"
                              className="block h-auto min-h-0 max-w-full truncate p-0 text-left font-medium text-foreground max-lg:min-h-0"
                              aria-pressed={isSelected}
                              onClick={(event) => { event.stopPropagation(); setSelectedKey(auditKey(row)); }}
                            >
                              {auditActionLabel(row.type)}
                            </Button>
                            <p className="truncate text-[13px] leading-[18px] text-muted-foreground">
                              <span className="sm:hidden">{formatShort(row.createdAt)} · </span>
                              {auditSourceLabel(row.source)}
                              <span className="md:hidden"> · {row.actor}</span>
                            </p>
                          </TableCell>
                          <TableCell className="hidden max-w-[12rem] truncate py-[6.5px] md:table-cell">{row.actor}</TableCell>
                          <TableCell className="hidden max-w-[14rem] truncate py-[6.5px] text-[13px] text-muted-foreground xl:table-cell">
                            {auditEntityLabel(row.entity)}{row.entityId ? ` · ${shortId(row.entityId)}` : ''}
                          </TableCell>
                          <TableCell className="py-[6.5px] pr-4"><ConsoleStatus tone={resultTone(row.result)}>{auditResultLabel(row.result)}</ConsoleStatus></TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              ) : (
                <div className="px-6 py-10 text-center">
                  <p className="font-semibold">Nenhum registro neste recorte</p>
                  <p className="mt-1 text-sm text-muted-foreground">Amplie o período ou troque a fonte.</p>
                  {timeRange === 'today' && (
                    <Button className="mt-3" size="sm" variant="outline" onClick={() => setTimeRange('7d')}>Ver 7 dias</Button>
                  )}
                </div>
              )}
            </AsyncBoundary>
            <p className="border-t border-hairline px-4 py-2.5 text-[13px] text-muted-foreground">
              {rows.length.toLocaleString('pt-BR')} {rows.length === 1 ? 'registro exibido' : 'registros exibidos'} no período · eventos técnicos repetidos de uma mesma ação ficam agrupados.
            </p>
          </div>
        </div>

        {selected && (
          <Inspector
            title="Evento selecionado"
            onClose={() => setSelectedKey(null)}
            footer={(
              <Button size="sm" variant="outline" onClick={() => copyRecord(selected)}>
                <Copy />
                {copied === selected.id ? 'Registro copiado' : 'Copiar registro'}
              </Button>
            )}
          >
            <InspectorSection>
              <div className="flex flex-wrap items-center gap-2">
                <ConsoleStatus tone={resultTone(selected.result)}>{auditResultLabel(selected.result)}</ConsoleStatus>
                <span className="text-[13px] text-muted-foreground">{auditSourceLabel(selected.source)}</span>
              </div>
              <p className="text-[17px] font-semibold leading-[22px]">{auditActionLabel(selected.type)}</p>
              <p className="text-[13px] text-muted-foreground">{formatDateTime(selected.createdAt)}</p>
            </InspectorSection>
            <InspectorSection>
              <dl className="space-y-2">
                <InspectorField label="Responsável">{selected.actor}</InspectorField>
                <InspectorField label="Recurso">{selected.entityId ? `${auditEntityLabel(selected.entity)} · ${shortId(selected.entityId)}` : auditEntityLabel(selected.entity)}</InspectorField>
                <InspectorField label="Identificador"><span className="font-mono text-[13px]">{shortId(selected.id, 18)}</span></InspectorField>
                <InspectorField label="Origem">{auditSourceLabel(selected.source)}</InspectorField>
              </dl>
            </InspectorSection>
            <InspectorSection title="Contexto sanitizado">
              <p className="whitespace-pre-wrap break-words text-sm">
                {selected.reason || 'Nenhum motivo adicional informado para este evento.'}
              </p>
            </InspectorSection>
          </Inspector>
        )}
      </div>
    </div>
  );
}

function resultTone(value: string): 'green' | 'red' | 'amber' {
  if (reviewResults.includes(value)) return 'red';
  if (value === 'allowed') return 'green';
  return 'amber';
}

function formatShort(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(date);
}

function parseAuditRow(value: Json): AuditRow | null {
  const row = jsonObject(value);
  const source = jsonString(row?.source);
  const id = jsonString(row?.event_id);
  const type = jsonString(row?.event_type);
  const entity = jsonString(row?.entity_type);
  const actor = jsonString(row?.actor_name);
  const result = jsonString(row?.result);
  const createdAt = jsonString(row?.created_at);
  if (!source || !id || !type || !entity || !actor || !result || !createdAt || Number.isNaN(new Date(createdAt).getTime())) {
    return null;
  }
  return {
    source,
    id,
    type,
    entity,
    entityId: jsonString(row?.entity_id),
    actor,
    result,
    reason: jsonString(row?.reason),
    createdAt,
  };
}

function auditKey(row: AuditRow) {
  return `${row.source}:${row.id}`;
}

function consolidateAuditRows(rows: AuditRow[]) {
  return rows.filter((row, index, allRows) => {
    if (!isTechnicalMutation(row)) return true;
    return !allRows.some((candidate, candidateIndex) => (
      candidateIndex !== index
      && !isTechnicalMutation(candidate)
      && Boolean(row.entityId)
      && candidate.entityId === row.entityId
      && candidate.actor === row.actor
      && Math.abs(new Date(candidate.createdAt).getTime() - new Date(row.createdAt).getTime()) <= 120_000
    ));
  });
}

function isTechnicalMutation(row: AuditRow) {
  return /^(insert|update|delete)$/i.test(row.type.trim());
}

function matchesCategory(row: AuditRow, category: Exclude<SourceFilter, 'technical'>) {
  if (category === 'all') return true;
  // Gravados pelas RPCs da aba Vínculos.
  if (category === 'links') return /^(account\.|account_link|inspections_assigned|member_inspections)/.test(row.type);
  const haystack = `${row.type} ${row.entity} ${row.source}`.toLowerCase();
  if (category === 'access') return /(session|sess|access|acesso|login|auth|staff|user|usu)/.test(haystack);
  return /(config|risk|risco|form|version|vers|build|setting|policy|política)/.test(haystack);
}

function rangeStart(range: TimeRange) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  if (range === '7d') date.setDate(date.getDate() - 6);
  if (range === '30d') date.setDate(date.getDate() - 29);
  return date.toISOString();
}

const auditActionLabels: Record<string, string> = {
  account_link_inspections: 'Vistorias levadas no vínculo',
  inspections_assigned_without_membership: 'Vistorias atribuídas sem vínculo de membro',
  member_inspections_backfilled: 'Vistorias de membros corrigidas',
  'account.block': 'Conta bloqueada',
  'account.unblock': 'Conta liberada',
  'account.archive': 'Conta arquivada',
  'account.archive_test': 'Conta marcada como teste',
  'configuration.published': 'Configuração publicada',
  'customer.appointment.create': 'Agendamento criado pela web',
  'customer.sensitive.read': 'Dados sensíveis consultados',
  'customer_bootstrap_completed': 'Conta individual ativada',
  'first_organization_administrator_created': 'Implantação municipal iniciada',
  'onboarding_viewed': 'Onboarding de cliente iniciado',
  'account_kind_selected': 'Tipo de conta selecionado',
  'terms_accepted': 'Termos aceitos',
  'bootstrap_submitted': 'Implantação enviada',
  'onboarding_resumed': 'Onboarding de cliente retomado',
  'customer_onboarding_item_updated': 'Etapa de implantação atualizada',
  'customer_first_operation_completed': 'Primeira operação concluída',
  'session.review': 'Sessão revisada',
  'session.terminate': 'Sessão revogada remotamente',
  'session.revoke': 'Sessão revogada remotamente',
  'password.reset': 'Senha redefinida',
  'user.block': 'Acesso de membro bloqueado',
  'user.unblock': 'Acesso de membro liberado',
};

const auditEntityLabels: Record<string, string> = {
  active_session: 'Sessão ativa',
  appointment: 'Agendamento',
  configuration: 'Configuração',
  customer_onboarding: 'Onboarding de cliente',
  individual_customer: 'Conta individual',
  organization: 'Organização',
  support_ticket: 'Chamado de suporte',
  technical_event: 'Evento técnico',
  user: 'Usuário',
};

function auditActionLabel(value: string) {
  const normalized = value.trim().toLowerCase();
  const exact = auditActionLabels[normalized];
  if (exact) return exact;

  const telemetry = /^telemetry\.([a-z_]+)\.([a-z_]+)$/.exec(normalized);
  if (telemetry) {
    return `Telemetria de ${ptBrLabel(telemetry[1]).toLowerCase()}: ${ptBrLabel(telemetry[2]).toLowerCase()}`;
  }

  const label = normalized
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => ptBrLabel(part))
    .join(' ');
  return label ? label.charAt(0).toUpperCase() + label.slice(1) : 'Evento registrado';
}

function auditEntityLabel(value: string) {
  return auditEntityLabels[value.toLowerCase()] ?? ptBrLabel(value);
}

function shortId(value: string, limit = 12) {
  return value.length > limit ? `${value.slice(0, limit)}…` : value;
}

function formatDateTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(date);
}

function exportAuditRows(rows: AuditRow[]) {
  if (!rows.length) return;
  const values = [
    ['Data', 'Fonte', 'Ação', 'Responsável', 'Alvo', 'Identificador', 'Resultado', 'Motivo'],
    ...rows.map((row) => [
      row.createdAt,
      auditSourceLabel(row.source),
      auditActionLabel(row.type),
      row.actor,
      auditEntityLabel(row.entity),
      row.entityId || '',
      auditResultLabel(row.result),
      row.reason || '',
    ]),
  ];
  const csv = values.map((line) => line.map(csvCell).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `auditoria-tcs-${new Date().toISOString().slice(0, 10)}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

function csvCell(value: string) {
  return `"${value.replace(/"/g, '""')}"`;
}

function auditSourceLabel(value: string) {
  if (value === 'internal') return 'TCS Console';
  if (value === 'commercial') return 'Comercial';
  if (value === 'support') return 'Suporte';
  if (value === 'technical') return 'Telemetria';
  return ptBrLabel(value);
}

function auditResultLabel(value: string) {
  if (value === 'allowed') return 'Sucesso';
  if (value === 'denied') return 'Negado';
  return ptBrLabel(value);
}
