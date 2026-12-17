import { SignedFileLink } from '@/components/domain/SignedFileLink';
import { csvCell } from '@/lib/csv';
import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, CalendarPlus, ClipboardCheck, Download, Eye, FileText, LockKeyhole, MapPin, Search, Users, X } from 'lucide-react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { BlockError } from '@/components/domain/QueryBlock';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { FilterSelect as SharedFilterSelect } from '@/components/ui/FilterSelect';
import { Inspector, InspectorField, InspectorSection } from '@/components/ui/Inspector';
import { Skeleton } from '@/components/ui/Skeleton';
import { PageHeader } from '@/components/domain/PageHeader';
import { ToolbarActions } from '@/components/layout/Toolbar';
import { usePortalAuth } from '@/contexts/PortalAuthContext';
import { fetchPortalWorkspace, portalHome } from '@/lib/portal';
import { cn } from '@/lib/utils';
import { useAsyncTimeout } from '@/pages/portal/useAsyncTimeout';
import { useInspectionDocument } from '@/pages/portal/useInspectionDocument';
import { fetchInspectionFacts, isUuid, type InspectionFacts } from '@/pages/portal/portalInspectionReads';
import { HOME_WINDOW_LIMIT, fetchHomeInspections, groupByAgent } from '@/pages/portal/portalHomeData';
import { PortalState, RetryButton, RiskTag, Segmented, StatusPill } from '@/pages/portal/PortalParts';
import {
  RISK_CODES,
  RISK_LABELS,
  downloadCsv,
  formularioLabel,
  longDateTime,
  normalizeRisk,
  officialProtocol,
  shortDate,
  shortTime,
  statusLabel,
  type RiskCode,
} from '@/pages/portal/portalPresentation';

const moduleCopy: Record<string, { title: string; description: string; action?: string; eyebrow: string }> = {
  vistorias: { title: 'Vistorias', description: 'Consulte os registros técnicos autorizados para o seu escopo.', action: 'Novo agendamento', eyebrow: 'Operação' },
  documentos: { title: 'Documentos', description: 'Acesse laudos disponíveis por meio de links temporários e auditáveis.', eyebrow: 'Documentos' },
  relatorios: { title: 'Relatórios', description: 'Veja indicadores calculados para seu escopo e exporte o recorte disponível.', eyebrow: 'Análise' },
  consumo: { title: 'Consumo', description: 'Compare o uso registrado com os limites da versão do seu plano.', eyebrow: 'Conta' },
  equipe: { title: 'Equipe', description: 'Pessoas e papéis que compõem a operação municipal.', eyebrow: 'Gestão municipal' },
  convites: { title: 'Convites', description: 'Acompanhe convites pendentes, aceitos, expirados ou revogados.', action: 'Convidar pessoa', eyebrow: 'Gestão municipal' },
  assinatura: { title: 'Assinatura', description: 'Plano, ciclo financeiro e ações de cobrança disponíveis.', eyebrow: 'Conta' },
  suporte: { title: 'Suporte', description: 'Solicitações próprias ou da organização conforme seu escopo.', action: 'Abrir chamado', eyebrow: 'Atendimento' },
  configuracoes: { title: 'Configurações', description: 'Preferências da operação municipal com alterações auditáveis.', eyebrow: 'Gestão municipal' },
  perfil: { title: 'Perfil e segurança', description: 'Seus dados, sessões e opções de segurança da conta.', eyebrow: 'Conta' },
};

export function hasPortalReports(features: Record<string, boolean> | undefined) {
  return features?.reports === true
    || features?.reports_basic === true
    || features?.reports_advanced === true;
}

export function PortalModulePage({ section }: { section: string }) {
  if (section === 'vistorias' || section === 'documentos') return <RecordsModule section={section} />;
  if (section === 'consumo') return <ConsumptionModule />;
  return <GenericModule section={section} />;
}

function useWorkspace(section: string, enabled = true) {
  const { access } = usePortalAuth();
  return useQuery({
    queryKey: ['portal', 'workspace', section, access?.userId, access?.accountKind, access?.organizationId, access?.role],
    queryFn: () => fetchPortalWorkspace(section),
    enabled: Boolean(access && enabled),
  });
}

/* ------------------------------------------------------------------ */
/* Vistorias e Documentos: tabela estilo Finder + inspetor de 380 px   */
/* ------------------------------------------------------------------ */

type RecordRow = {
  id: string;
  protocol: string;
  address: string;
  status: string;
  occurredAt: string | null;
  risk: RiskCode | null;
  agent: string | null;
  neighborhood: string | null;
  score: number | null;
  formulario: string | null;
  documentAvailable: boolean | null;
  latitude: number | null;
  longitude: number | null;
  search: string;
};

type Period = 'tudo' | 'hoje' | '7d' | '30d';

const periodOptions: Array<{ value: Period; label: string }> = [
  { value: 'hoje', label: 'Hoje' },
  { value: '7d', label: '7 dias' },
  { value: '30d', label: '30 dias' },
  { value: 'tudo', label: 'Tudo' },
];

function toRecordRow(item: Record<string, unknown>, index: number, facts?: Map<string, InspectionFacts>): RecordRow {
  const extra = facts?.get(String(item.id));
  const protocol = officialProtocol(item.protocol ?? item.title);
  const address = typeof item.address === 'string' && item.address
    ? item.address
    : typeof item.subtitle === 'string' && item.subtitle ? item.subtitle : 'Endereço não informado';
  const agent = typeof item.agent_name === 'string' && item.agent_name ? item.agent_name : extra?.agentName ?? null;
  const neighborhood = extra?.neighborhood ?? null;
  const coordinate = (value: unknown, limit: number) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit ? value : null;
  const row = {
    id: String(item.id ?? index),
    protocol,
    address,
    status: String(item.status ?? ''),
    occurredAt: typeof item.occurred_at === 'string' ? item.occurred_at : null,
    risk: normalizeRisk(item.risk_level) ?? extra?.risk ?? null,
    agent,
    neighborhood,
    score: extra?.score ?? null,
    formulario: typeof item.formulario_id === 'string' ? item.formulario_id : extra?.formularioId ?? null,
    documentAvailable: typeof item.document_available === 'boolean' ? item.document_available : null,
    latitude: coordinate(item.latitude, 90),
    longitude: coordinate(item.longitude, 180),
  };
  const haystack = [item.title, item.name, item.protocol, item.subtitle, item.address, agent, neighborhood].filter(Boolean).join(' ');
  return { ...row, search: haystack.toLocaleLowerCase('pt-BR') };
}

function withinPeriod(value: string | null, period: Period, now = new Date()) {
  if (period === 'tudo') return true;
  if (!value) return false;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (period === '7d') start.setDate(start.getDate() - 6);
  if (period === '30d') start.setDate(start.getDate() - 29);
  return date >= start;
}

function RecordsModule({ section }: { section: 'vistorias' | 'documentos' }) {
  const { access } = usePortalAuth();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const query = useWorkspace(section);
  const timedOut = useAsyncTimeout(query.isLoading);
  const isInspections = section === 'vistorias';
  const search = searchParams.get('busca') ?? '';
  const status = searchParams.get('status') ?? 'all';
  const risk = searchParams.get('risco') ?? 'all';
  const agent = searchParams.get('agente') ?? 'all';
  const periodParam = searchParams.get('periodo');
  const period: Period = periodOptions.some((option) => option.value === periodParam) ? periodParam as Period : 'tudo';
  const root = portalHome(access?.accountKind ?? 'individual');
  const canOpenInspection = access?.permissions?.includes('inspection.read') !== false;
  const canSchedule = access?.creationAllowed === true && access.permissions?.includes('appointment.read') !== false;
  // Risco, agente, bairro e pontuação vêm da leitura direta de `vistorias` (RLS do portal);
  // sem ela, as colunas correspondentes ficam ocultas como antes.
  const ids = useMemo(() => (query.data?.items ?? []).map((item) => item.id).filter(isUuid), [query.data?.items]);
  const factsQuery = useQuery({
    queryKey: ['portal', 'inspection-facts', access?.userId, access?.organizationId ?? null, ids.join(',')],
    queryFn: () => fetchInspectionFacts(ids),
    enabled: Boolean(access) && ids.length > 0,
  });
  const facts = factsQuery.data instanceof Map ? factsQuery.data : undefined;
  const rows = useMemo(() => (query.data?.items ?? []).map((item, index) => toRecordRow(item, index, facts)), [query.data?.items, facts]);
  const statusOptions = useMemo(() => Array.from(new Set(rows.map((row) => row.status).filter(Boolean))), [rows]);
  const riskCounts = useMemo(() => RISK_CODES.map((code) => [code, rows.filter((row) => row.risk === code).length] as const).filter(([, count]) => count > 0), [rows]);
  const agentOptions = useMemo(() => Array.from(new Set(rows.map((row) => row.agent).filter((value): value is string => Boolean(value)))), [rows]);
  const term = search.trim().toLocaleLowerCase('pt-BR');
  const visibleRows = rows.filter((row) => row.search.includes(term)
    && (status === 'all' || row.status === status)
    && (risk === 'all' || row.risk === risk)
    && (agent === 'all' || row.agent === agent)
    && (!isInspections || withinPeriod(row.occurredAt, period)));
  const selected = visibleRows.find((row) => row.id === selectedId) ?? null;
  const hasFilters = Boolean(search || status !== 'all' || risk !== 'all' || agent !== 'all' || period !== 'tudo');
  const showRisk = riskCounts.length > 0;
  const showAgent = agentOptions.length > 0;
  // No portal individual só existe uma pessoa: coluna e filtro de agente ficam ocultos (a exportação não muda).
  const showAgentUi = showAgent && access?.accountKind === 'organization';
  const returnTo = `${location.pathname}${location.search}`;
  const scopeName = access?.organizationName ?? null;
  const total = rows.length;
  const noun = isInspections ? (total === 1 ? 'vistoria' : 'vistorias') : (total === 1 ? 'documento' : 'documentos');
  const description = query.data
    ? isInspections
      ? `${total.toLocaleString('pt-BR')} ${noun} no seu escopo${scopeName ? ` · ${scopeName}` : ''}`
      : `Laudos das vistorias${scopeName ? ` de ${scopeName}` : ' do seu escopo'} · ${total.toLocaleString('pt-BR')} ${noun}`
    : moduleCopy[section].description;

  function updateFilter(key: 'busca' | 'status' | 'risco' | 'agente' | 'periodo', value: string) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (!value || value === 'all' || (key === 'periodo' && value === 'tudo')) next.delete(key);
      else next.set(key, value);
      return next;
    }, { replace: true });
  }

  function clearFilters() {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      ['busca', 'status', 'risco', 'agente', 'periodo'].forEach((key) => next.delete(key));
      return next;
    }, { replace: true });
  }

  function select(row: RecordRow) {
    setSelectedId((current) => current === row.id ? null : row.id);
    if (typeof window !== 'undefined' && window.matchMedia?.('(max-width: 1279px)').matches) {
      requestAnimationFrame(() => document.getElementById('portal-record-inspector')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    }
  }

  function exportRows() {
    downloadCsv(visibleRows.map((row) => ({
      protocolo: row.protocol,
      endereco: row.address,
      situacao: statusLabel(row.status),
      ...(showRisk ? { risco: row.risk ? `${row.risk} ${RISK_LABELS[row.risk]}` : '' } : {}),
      ...(showAgent ? { agente: row.agent ?? '' } : {}),
      ...(row.neighborhood ? { bairro: row.neighborhood } : {}),
      data: longDateTime(row.occurredAt, ''),
    })), `tcs-${section}-${new Date().toISOString().slice(0, 10)}.csv`, csvCell);
  }

  const moduleError = (
    <PortalState
      kind="error"
      title="Não foi possível carregar este módulo"
      description="Nenhum dado foi estimado ou substituído."
      action={<RetryButton onRetry={() => void query.refetch()} />}
    />
  );

  return (
    <div className="page-stack">
      <ToolbarActions>
        <Button variant={isInspections ? 'secondary' : 'default'} onClick={exportRows} disabled={visibleRows.length === 0}>
          <Download aria-hidden="true" />{isInspections ? 'Exportar' : 'Exportar lista'}
        </Button>
        {isInspections && (canSchedule
          ? <Button asChild><Link to={`${root}/agenda?novo=1`}><CalendarPlus aria-hidden="true" />Novo agendamento</Link></Button>
          : <Button disabled title="Ação indisponível para este acesso"><CalendarPlus aria-hidden="true" />Novo agendamento</Button>)}
      </ToolbarActions>
      <PageHeader
        title={moduleCopy[section].title}
        description={description}
        segments={isInspections
          ? <Segmented label="Período" value={period} options={periodOptions} onChange={(value) => updateFilter('periodo', value)} />
          : undefined}
      />

      <div className="flex flex-col items-start gap-4 xl:flex-row">
        <div className="w-full min-w-0 flex-1 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <label className="relative min-w-0 sm:w-[300px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <span className="sr-only">Buscar em {moduleCopy[section].title}</span>
              <Input
                type="search"
                className="border-0 bg-fill/[0.12] pl-8"
                placeholder={isInspections ? 'Buscar endereço, protocolo ou agente' : 'Buscar por nome, protocolo ou endereço'}
                value={search}
                onChange={(event) => updateFilter('busca', event.target.value)}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              {showRisk && (
                <FilterSelect label="Filtrar por risco" value={risk} onChange={(value) => updateFilter('risco', value)}>
                  <option value="all">Todos os riscos</option>
                  {riskCounts.map(([code, count]) => <option key={code} value={code}>{code} · {RISK_LABELS[code]} ({count})</option>)}
                </FilterSelect>
              )}
              <FilterSelect label="Filtrar por situação" value={status} onChange={(value) => updateFilter('status', value)}>
                <option value="all">Todas as situações</option>
                {statusOptions.map((option) => <option key={option} value={option}>{statusLabel(option)}</option>)}
              </FilterSelect>
              {showAgentUi && (
                <FilterSelect label="Filtrar por agente" value={agent} onChange={(value) => updateFilter('agente', value)}>
                  <option value="all">Todos os agentes</option>
                  {agentOptions.map((option) => <option key={option} value={option}>{option}</option>)}
                </FilterSelect>
              )}
              {hasFilters && <Button type="button" variant="ghost" size="sm" onClick={clearFilters}><X aria-hidden="true" />Limpar</Button>}
            </div>
          </div>
        <section className="w-full min-w-0 overflow-hidden rounded-lg bg-card shadow-card" aria-busy={query.isLoading} aria-label={`Lista de ${moduleCopy[section].title.toLocaleLowerCase('pt-BR')}`}>
          <p className="sr-only" aria-live="polite">{query.isFetching && !query.isLoading ? 'Atualizando dados sem alterar sua posição…' : ''}</p>

          {query.isLoading && (timedOut ? moduleError : <ModuleSkeleton />)}
          {query.isError && moduleError}
          {query.data && visibleRows.length === 0 && (
            rows.length > 0
              ? <PortalState
                  icon={Search}
                  title={isInspections ? 'Nenhuma vistoria com esses filtros' : 'Nenhum documento encontrado'}
                  description="Ajuste a busca ou o filtro sem perder sua posição na lista."
                  action={hasFilters ? <Button variant="outline" onClick={clearFilters}>Limpar filtros</Button> : undefined}
                />
              : <PortalState
                  icon={isInspections ? ClipboardCheck : FileText}
                  title={isInspections ? 'Nenhuma vistoria no escopo' : 'Nenhum documento disponível'}
                  description={isInspections ? 'Nenhuma vistoria foi registrada neste escopo.' : 'Nenhum laudo está disponível para as vistorias deste escopo. Laudos aparecem aqui assim que a vistoria é enviada.'}
                />
          )}
          {query.data && visibleRows.length > 0 && (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-hairline text-left text-xs text-muted-foreground">
                    <tr>
                      <th scope="col" className="h-9 w-full px-4 font-semibold">{isInspections ? 'Endereço e protocolo' : 'Nome'}</th>
                      {isInspections && showRisk && <th scope="col" className="hidden h-9 px-3 font-semibold md:table-cell">Risco</th>}
                      {isInspections && showAgentUi && <th scope="col" className="hidden h-9 px-3 font-semibold lg:table-cell">Agente</th>}
                      {!isInspections && <th scope="col" className="hidden h-9 px-3 font-semibold md:table-cell">Tipo</th>}
                      <th scope="col" className="h-9 px-3 font-semibold">Situação</th>
                      <th scope="col" className="hidden h-9 px-4 text-right font-semibold sm:table-cell">Data</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {visibleRows.map((row) => (
                      <tr key={row.id} className={cn('h-[52px] cursor-pointer transition-colors hover:bg-fill/[0.07]', row.id === selected?.id && 'bg-fill/[0.12] hover:bg-fill/[0.12]')} onClick={() => select(row)}>
                        <td className="max-w-0 px-4 py-[7px]">
                          <span className="flex min-w-0 items-center gap-3">
                          {!isInspections && <span aria-hidden="true" className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-[7px] bg-tile-blue text-white dark:text-black"><FileText className="h-4 w-4" /></span>}
                          <button
                            type="button"
                            className="block w-full min-w-0 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            aria-pressed={row.id === selected?.id}
                            onClick={(event) => { event.stopPropagation(); select(row); }}
                          >
                            <span className="block truncate font-medium leading-[19px]">{isInspections ? row.address : 'Laudo técnico de vistoria'}</span>
                            <span className="block truncate text-[13px] leading-[18px] text-muted-foreground">
                              {isInspections
                                ? [row.protocol, row.neighborhood, row.formulario ? formularioLabel(row.formulario) : null].filter(Boolean).join(' · ')
                                : `${row.protocol} · ${row.address}`}
                            </span>
                          </button>
                          </span>
                        </td>
                        {isInspections && showRisk && <td className="hidden px-3 py-2 md:table-cell"><RiskTag risk={row.risk} /></td>}
                        {isInspections && showAgentUi && <td className="hidden whitespace-nowrap px-3 py-2 lg:table-cell">{row.agent ?? '—'}</td>}
                        {!isInspections && <td className="hidden px-3 py-2 md:table-cell">Laudo</td>}
                        <td className="px-3 py-2">{isInspections || row.documentAvailable === null ? <StatusPill value={row.status} /> : <StatusPill value={row.documentAvailable ? 'completed' : 'pending'} label={row.documentAvailable ? 'Disponível' : 'Em preparação'} />}</td>
                        <td className="hidden whitespace-nowrap px-4 py-2 text-right text-xs tabular-nums text-muted-foreground sm:table-cell">
                          {shortDate(row.occurredAt) ?? '—'}<span className="block">{shortTime(row.occurredAt) ?? ''}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="border-t border-hairline px-4 py-2.5 text-[13px] text-muted-foreground">
                {visibleRows.length.toLocaleString('pt-BR')} de {rows.length.toLocaleString('pt-BR')} {isInspections ? 'vistorias' : 'documentos'} · selecione uma linha para ver o resumo
              </p>
            </>
          )}
        </section>
        </div>

        {selected && (
          <div id="portal-record-inspector" className="w-full scroll-mt-20 xl:sticky xl:top-20 xl:w-auto">
            {isInspections
              ? <InspectionInspector row={selected} root={root} returnTo={returnTo} canOpen={canOpenInspection} onClose={() => setSelectedId(null)} />
              : <DocumentInspector row={selected} root={root} returnTo={returnTo} canOpen={canOpenInspection} canReadDocument={access?.permissions?.includes('document.read') !== false} onClose={() => setSelectedId(null)} />}
          </div>
        )}
      </div>
    </div>
  );
}

function FilterSelect({ label, value, onChange, children }: { label: string; value: string; onChange: (value: string) => void; children: ReactNode }) {
  return <SharedFilterSelect label={label} value={value} onChange={onChange}>{children}</SharedFilterSelect>;
}

function inspectionLink(root: string, id: string, returnTo: string) {
  return `${root}/vistorias/${encodeURIComponent(id)}?returnTo=${encodeURIComponent(returnTo)}`;
}

function InspectionInspector({ row, root, returnTo, canOpen, onClose }: { row: RecordRow; root: string; returnTo: string; canOpen: boolean; onClose: () => void }) {
  const located = row.latitude !== null && row.longitude !== null;
  return (
    <Inspector
      title={row.address}
      subtitle={row.protocol}
      onClose={onClose}
      footer={(
        <>
          {canOpen && <Button asChild size="sm"><Link to={inspectionLink(root, row.id, returnTo)}>Abrir vistoria</Link></Button>}
          {located && <Button asChild size="sm" variant="outline"><Link to={`${root}/mapa?busca=${encodeURIComponent(row.protocol)}`}><MapPin aria-hidden="true" />Ver no mapa</Link></Button>}
        </>
      )}
    >
      <InspectorSection>
        <div className="flex flex-wrap items-center gap-2">
          {row.risk && <RiskTag risk={row.risk} />}
          <StatusPill value={row.status} />
        </div>
        {!located && <p className="text-xs leading-5 text-muted-foreground">Sem coordenadas: o aparelho não registrou GPS nesta vistoria.</p>}
      </InspectorSection>
      <InspectorSection title="Registro">
        <dl className="space-y-2">
          <InspectorField label="Protocolo">{row.protocol}</InspectorField>
          {row.neighborhood && <InspectorField label="Bairro">{row.neighborhood}</InspectorField>}
          {row.formulario && <InspectorField label="Formulário">{formularioLabel(row.formulario)}</InspectorField>}
          {row.agent && <InspectorField label="Agente">{row.agent}</InspectorField>}
          <InspectorField label="Data">{longDateTime(row.occurredAt)}</InspectorField>
          {row.score !== null && <InspectorField label="Pontuação">{row.score.toLocaleString('pt-BR')}</InspectorField>}
          <InspectorField label="GPS">{located ? `${row.latitude!.toFixed(5)}, ${row.longitude!.toFixed(5)}` : 'Não registrado'}</InspectorField>
          {row.documentAvailable !== null && <InspectorField label="Laudo">{row.documentAvailable ? 'Disponível' : 'Ainda não emitido'}</InspectorField>}
        </dl>
      </InspectorSection>
    </Inspector>
  );
}

function DocumentInspector({ row, root, returnTo, canOpen, canReadDocument, onClose }: { row: RecordRow; root: string; returnTo: string; canOpen: boolean; canReadDocument: boolean; onClose: () => void }) {
  const doc = useInspectionDocument();
  const available = row.documentAvailable !== false;
  const authorized = doc.authorizedDocument?.inspectionId === row.id ? doc.authorizedDocument : null;
  return (
    <Inspector
      title="Laudo técnico de vistoria"
      subtitle={row.protocol}
      onClose={onClose}
      footer={(
        <>
          {canReadDocument && available && (
            <>
              <Button size="sm" onClick={() => void doc.openDocument(row.id, 'view')} disabled={doc.documentMode !== null}><Eye aria-hidden="true" />{doc.documentMode === 'view' ? 'Autorizando…' : 'Visualizar'}</Button>
              <Button size="sm" variant="outline" onClick={() => void doc.openDocument(row.id, 'download')} disabled={doc.documentMode !== null}><Download aria-hidden="true" />{doc.documentMode === 'download' ? 'Autorizando…' : 'Baixar'}</Button>
            </>
          )}
          {canOpen && <Button asChild size="sm" variant="ghost"><Link to={inspectionLink(root, row.id, returnTo)}>Abrir vistoria</Link></Button>}
        </>
      )}
    >
      <InspectorSection>
        <p className="text-sm">{row.address}</p>
        <div className="flex flex-wrap items-center gap-2">
          {row.risk && <RiskTag risk={row.risk} />}
          <StatusPill value={available ? 'completed' : 'pending'} label={available ? 'Disponível' : 'Em preparação'} />
        </div>
      </InspectorSection>
      <InspectorSection title="Arquivo">
        <dl className="space-y-2">
          <InspectorField label="Tipo">Laudo</InspectorField>
          <InspectorField label="Vistoria">{row.protocol}</InspectorField>
          <InspectorField label="Formato">PDF</InspectorField>
          <InspectorField label="Data da vistoria">{longDateTime(row.occurredAt)}</InspectorField>
          {row.agent && <InspectorField label="Responsável">{row.agent}</InspectorField>}
        </dl>
      </InspectorSection>
      <InspectorSection>
        {authorized && (
          <div className="rounded-md border border-success/30 bg-success-soft p-3" role="status">
            <p className="text-sm">Link temporário autorizado.</p>
            <Button asChild className="mt-2" size="sm">
              {authorized.mode === 'download' ? <a href={authorized.url} target="_blank" rel="noopener noreferrer">Baixar arquivo autorizado</a> : <SignedFileLink href={authorized.url}>Abrir laudo autorizado</SignedFileLink>}
            </Button>
          </div>
        )}
        {doc.documentError && <p className="text-sm text-destructive" role="alert">{doc.documentError}</p>}
        <p className="text-xs leading-5 text-muted-foreground">
          {canReadDocument ? 'Os arquivos abrem por link temporário e auditável. Cada acesso fica registrado.' : 'Seu perfil pode consultar a vistoria, mas não possui permissão para acessar o laudo.'}
        </p>
      </InspectorSection>
    </Inspector>
  );
}

/* ------------------------------------------------------------------ */
/* Consumo                                                             */
/* ------------------------------------------------------------------ */

const resourceLabels: Record<string, string> = {
  inspections: 'Vistorias',
  users: 'Usuários ativos',
  storage: 'Armazenamento',
  documents: 'Documentos',
};

function ConsumptionModule() {
  const { access } = usePortalAuth();
  const query = useWorkspace('consumo');
  const timedOut = useAsyncTimeout(query.isLoading);
  const root = portalHome(access?.accountKind ?? 'individual');
  const canAskSupport = access?.permissions?.includes('support.read') === true;
  const renewal = access?.billingActive === true && access.periodEnd && !Number.isNaN(Date.parse(access.periodEnd))
    ? new Date(access.periodEnd).toLocaleDateString('pt-BR')
    : null;
  const meters = [
    { key: 'inspections', label: 'Vistorias no ciclo', noun: 'disponíveis', used: access?.usage.inspections ?? 0, limit: access?.limits.inspections ?? null, icon: ClipboardCheck, tone: 'blue' as const },
    ...(access?.limits.users !== undefined || access?.usage.users !== undefined
      ? [{ key: 'users', label: 'Usuários ativos', noun: 'vagas para convidar', used: access?.usage.users ?? 0, limit: access?.limits.users ?? null, icon: Users, tone: 'indigo' as const }]
      : []),
  ];
  const nearLimit = meters.find((meter) => meter.limit !== null && meter.limit > 0 && meter.used / meter.limit >= 0.8);
  const items = query.data?.items ?? [];
  // Vistorias por agente no ciclo: leitura direta de `vistorias` (RLS do portal) desde o início do ciclo.
  const cycleStart = access?.periodStart && !Number.isNaN(Date.parse(access.periodStart)) ? new Date(access.periodStart) : null;
  const showByAgent = access?.accountKind === 'organization' && access.permissions?.includes('inspection.read') === true && cycleStart !== null;
  const byAgentQuery = useQuery({
    queryKey: ['portal', 'consumption-by-agent', access?.userId, access?.organizationId ?? null, access?.periodStart ?? null],
    queryFn: () => fetchHomeInspections({ since: cycleStart ?? new Date(), limit: HOME_WINDOW_LIMIT }),
    enabled: showByAgent,
  });
  const byAgent = showByAgent && byAgentQuery.data && 'truncated' in byAgentQuery.data ? groupByAgent(byAgentQuery.data) : null;

  return (
    <div className="page-stack">
      {canAskSupport && (
        <ToolbarActions>
          <Button asChild><Link to={`${root}/suporte`}><ArrowRight aria-hidden="true" />Falar com a equipe</Link></Button>
        </ToolbarActions>
      )}
      <PageHeader
        title="Consumo"
        description={[access?.planName ? `Plano ${access.planName}` : 'Plano não definido', renewal ? `renova em ${renewal}` : null].filter(Boolean).join(' · ')}
      />

      {nearLimit && nearLimit.limit !== null && (
        <div className="flex gap-3 rounded-lg bg-warning-soft px-4 py-3.5 text-[13px] leading-5" role="status">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-foreground" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold">{nearLimit.used >= nearLimit.limit ? `${nearLimit.label}: limite do plano atingido` : `${nearLimit.label}: acima de 80% do limite`}</p>
            <p className="mt-0.5">
              {nearLimit.used < nearLimit.limit && `Restam ${(nearLimit.limit - nearLimit.used).toLocaleString('pt-BR')} de ${nearLimit.limit.toLocaleString('pt-BR')}. `}
              Para ampliar os limites, fale com a equipe TCS.
            </p>
          </div>
        </div>
      )}

      <section className={cn('grid gap-3 sm:grid-cols-2 lg:gap-4', meters.length > 2 && 'xl:grid-cols-3')} aria-label="Consumo disponível">
        {meters.map(({ key, ...meter }) => <UsageMeter key={key} {...meter} />)}
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-2">
      {showByAgent && byAgentQuery.isError && !byAgentQuery.data && <BlockError message="Não foi possível carregar as vistorias por agente." onRetry={() => void byAgentQuery.refetch()} busy={byAgentQuery.isFetching}  />}
      {byAgent && (
        <section className="overflow-hidden rounded-lg bg-card shadow-card" aria-labelledby="consumption-by-agent">
          <header className="px-4 pb-2 pt-4 sm:px-5">
            <h2 id="consumption-by-agent" className="text-[17px] font-semibold leading-[22px]">Vistorias por agente</h2>
            <p className="mt-0.5 text-[13px] text-muted-foreground">
              Desde {cycleStart?.toLocaleDateString('pt-BR')} · {byAgent.total.toLocaleString('pt-BR')}{byAgent.truncated ? '+' : ''} no total
            </p>
          </header>
          {byAgent.rows.length === 0 ? (
            <p className="border-t border-hairline px-5 py-6 text-center text-sm text-muted-foreground">Nenhuma vistoria no ciclo atual.</p>
          ) : (
            <ul className="divide-y divide-hairline border-t border-hairline">
              {byAgent.rows.map((row) => (
                <li key={row.label} className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-[7px] text-sm sm:px-5">
                  <span className="font-medium">{row.label}</span>
                  <span className="tabular-nums">{row.count.toLocaleString('pt-BR')}</span>
                </li>
              ))}
            </ul>
          )}
          {byAgent.truncated && <p className="border-t border-hairline px-4 py-2.5 text-[13px] text-muted-foreground sm:px-5">Contagem parcial: a leitura parou nas {HOME_WINDOW_LIMIT} vistorias mais recentes.</p>}
        </section>
      )}

      <section className="overflow-hidden rounded-lg bg-card shadow-card" aria-labelledby="consumption-resources" aria-busy={query.isLoading}>
        <header className="px-4 pb-2 pt-4 sm:px-5">
          <h2 id="consumption-resources" className="text-[17px] font-semibold leading-[22px]">Recursos medidos no ciclo</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">Contadores registrados pelo servidor para o seu plano</p>
        </header>
        {query.isLoading && (timedOut
          ? <PortalState kind="error" title="Não foi possível carregar este módulo" description="Nenhum dado foi estimado ou substituído." action={<RetryButton onRetry={() => void query.refetch()} />} />
          : <ModuleSkeleton />)}
        {query.isError && <PortalState kind="error" title="Não foi possível carregar este módulo" description="Nenhum dado foi estimado ou substituído." action={<RetryButton onRetry={() => void query.refetch()} />} />}
        {query.data && items.length === 0 && <PortalState title="Nenhum consumo registrado" description="Nenhum consumo foi registrado para o período atual." headingLevel={3} className="min-h-40" />}
        {query.data && items.length > 0 && (
          <ul className="divide-y divide-hairline border-t border-hairline">
            {items.map((item, index) => {
              const title = String(item.title ?? `Recurso ${index + 1}`);
              return (
                <li key={String(item.id ?? index)} className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-[7px] text-sm sm:px-5">
                  <span className="font-medium">{resourceLabels[title] ?? statusLabel(title, title)}</span>
                  <span className="text-right tabular-nums text-muted-foreground">{String(item.subtitle ?? '—')}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      </div>
    </div>
  );
}

const METER_TONE = {
  blue: { label: 'text-tile-blue', ring: 'var(--tile-blue)' },
  indigo: { label: 'text-tile-indigo', ring: 'var(--tile-indigo)' },
} as const;

function UsageMeter({ label, noun, used, limit, icon: Icon, tone }: { label: string; noun: string; used: number; limit: number | null; icon: typeof Users; tone: keyof typeof METER_TONE }) {
  const percent = limit && limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : null;
  const state = percent === null ? null : percent >= 100 ? 'Limite atingido' : percent >= 80 ? 'Passou de 80%' : 'Dentro do limite';
  const ring = percent === null ? METER_TONE[tone].ring : percent >= 100 ? 'var(--tile-red)' : percent >= 80 ? 'var(--tile-orange)' : METER_TONE[tone].ring;
  const radius = 42;
  const length = 2 * Math.PI * radius;
  return (
    <div className="rounded-lg bg-card p-5 shadow-card">
      <p className={cn('flex items-center gap-1.5 text-[13px] font-medium', METER_TONE[tone].label)}><Icon className="h-4 w-4" aria-hidden="true" />{label}</p>
      <div className="mt-3 flex items-center gap-4">
        {percent !== null && (
          <div className="relative h-[100px] w-[100px] shrink-0" role="progressbar" aria-label={`${label}: ${percent}% usado`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
              <circle cx="50" cy="50" r={radius} fill="none" strokeWidth="9" style={{ stroke: `color-mix(in srgb, ${ring} 18%, transparent)` }} />
              <circle cx="50" cy="50" r={radius} fill="none" strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(percent / 100) * length} ${length}`} style={{ stroke: ring }} />
            </svg>
            <span className="absolute inset-0 grid place-items-center text-xl font-bold tabular-nums">{percent}%</span>
          </div>
        )}
        <div className="min-w-0">
          <p className="tabular-nums"><span className="text-[34px] font-bold leading-[40px] tracking-[-0.01em]">{used.toLocaleString('pt-BR')}</span>{limit !== null && <span className="ml-1.5 text-[15px] text-muted-foreground">de {limit.toLocaleString('pt-BR')}</span>}</p>
          <p className="text-[13px] text-muted-foreground">{limit === null ? 'Sem limite no plano' : `${Math.max(limit - used, 0).toLocaleString('pt-BR')} ${noun}`}</p>
          {state && (
            <p className={cn('mt-1.5 flex items-center gap-1 text-[13px] font-medium', percent! >= 100 ? 'text-destructive-ink' : percent! >= 80 ? 'text-warning-foreground' : 'text-tile-green')}>
              {percent! >= 80 && <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />}{state}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Demais seções (sem rota própria hoje)                               */
/* ------------------------------------------------------------------ */

function GenericModule({ section }: { section: string }) {
  const { access } = usePortalAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.get('busca') ?? '';
  const copy = moduleCopy[section] ?? { title: section, description: 'Módulo do portal.', eyebrow: 'Portal' };
  const locked = section === 'relatorios' && !hasPortalReports(access?.features);
  const query = useWorkspace(section, !locked);
  const root = portalHome(access?.accountKind ?? 'individual');
  const timedOut = useAsyncTimeout(query.isLoading);
  const isSummaryOnly = section === 'relatorios';
  const visibleItems = (query.data?.items ?? []).filter((item) => `${item.title ?? ''} ${item.name ?? ''} ${item.subtitle ?? ''}`.toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR')));
  const moduleError = <PortalState kind="error" title="Não foi possível carregar este módulo" description="Nenhum dado foi estimado ou substituído." action={<RetryButton onRetry={() => void query.refetch()} />} />;

  return (
    <div className="page-stack">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} description={copy.description} />
      {locked ? (
        <PlanLockedState root={root} canReadBilling={access?.permissions?.includes('billing.read') === true} />
      ) : (
        <Card aria-busy={query.isLoading}>
          <CardHeader className="gap-3 border-b border-border sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="text-[17px]">{isSummaryOnly ? 'Recorte disponível' : 'Itens disponíveis'}</CardTitle>
            {!isSummaryOnly && (
              <label className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <span className="sr-only">Buscar em {copy.title}</span>
                <Input className="pl-9 sm:w-64" placeholder={`Buscar em ${copy.title.toLocaleLowerCase('pt-BR')}`} value={search} onChange={(event) => setSearchParams(event.target.value ? { busca: event.target.value } : {}, { replace: true })} />
              </label>
            )}
          </CardHeader>
          <CardContent className="p-0">
            {query.isLoading && (timedOut ? moduleError : <ModuleSkeleton />)}
            {query.isError && moduleError}
            {query.data && isSummaryOnly && (
              <PortalState
                icon={FileText}
                title={Object.keys(query.data.summary).length > 0 ? 'Relatório pronto para exportação' : 'Nenhum indicador disponível'}
                description={Object.keys(query.data.summary).length > 0 ? 'O arquivo usa exatamente os indicadores mostrados acima.' : 'Seu plano permite relatórios, mas este escopo ainda não possui indicadores.'}
              />
            )}
            {query.data && !isSummaryOnly && visibleItems.length === 0 && <PortalState title="Nenhum item encontrado" description="Quando houver registros neste escopo, eles aparecerão aqui." />}
            {query.data && !isSummaryOnly && visibleItems.length > 0 && (
              <ul className="divide-y divide-border">
                {visibleItems.map((item, index) => (
                  <li key={String(item.id ?? index)} className="px-5 py-3 text-sm">
                    <p className="truncate font-semibold">{String(item.title ?? item.name ?? `Registro ${index + 1}`)}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{String(item.subtitle ?? '')}{item.status ? ` · ${statusLabel(item.status)}` : ''}</p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function PlanLockedState({ root, canReadBilling }: { root: string; canReadBilling: boolean }) {
  return (
    <div className="rounded-xl border border-border bg-card">
      <PortalState
        kind="locked"
        icon={LockKeyhole}
        title="Relatórios não incluídos neste plano"
        description="Os demais módulos e dados já produzidos continuam disponíveis conforme suas permissões."
        action={<Button asChild><Link to={canReadBilling ? `${root}/assinatura` : '/planos'}>{canReadBilling ? 'Consultar assinatura' : 'Comparar planos'}</Link></Button>}
      />
    </div>
  );
}

function ModuleSkeleton() {
  return (
    <div className="space-y-2 p-4" role="status" aria-label="Carregando itens">
      <span className="sr-only">Carregando itens…</span>
      {Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-12 motion-reduce:animate-none" />)}
    </div>
  );
}
