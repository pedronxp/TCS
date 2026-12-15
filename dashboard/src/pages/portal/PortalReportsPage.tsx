import { csvCell } from '@/lib/csv';
import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ChartNoAxesCombined, ClipboardCheck, FileCheck2, FileSpreadsheet, FileText, LoaderCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { FilterSelect as SharedFilterSelect } from '@/components/ui/FilterSelect';
import { KpiCard, type KpiTone } from '@/components/ui/KpiCard';
import type { IconComponent } from '@/components/icons/TcsSymbols';
import { PageHeader } from '@/components/domain/PageHeader';
import { RiskBadge } from '@/components/domain/Badges';
import { ToolbarActions } from '@/components/layout/Toolbar';
import { PortalState, RetryButton, Segmented } from '@/pages/portal/PortalParts';
import { normalizeRisk, riskOptionLabel, type RiskCode } from '@/pages/portal/portalPresentation';
import { usePortalAuth } from '@/contexts/PortalAuthContext';
import { portalHome, portalRestrictionMessage } from '@/lib/portal';
import { supabase } from '@/lib/supabase';
import { useAsyncTimeout } from '@/pages/portal/useAsyncTimeout';

type PortalRpc = (name: string, args: Record<string, unknown>) => PromiseLike<{
  data: unknown;
  error: { message: string } | null;
}>;

type Filters = {
  period: string;
  form: string;
  risk: string;
  neighborhood: string;
  team: string;
};

const DEFAULT_FILTERS: Filters = {
  period: 'last_30_days',
  form: 'all',
  risk: 'all',
  neighborhood: 'all',
  team: 'all',
};

const periodOptions: Array<{ value: string; label: string }> = [
  { value: 'last_7_days', label: '7 dias' },
  { value: 'last_30_days', label: '30 dias' },
  { value: 'last_90_days', label: '90 dias' },
  { value: 'this_year', label: 'Este ano' },
];

// Os valores seguem o contrato da RPC; os rótulos usam a escala oficial R1–R4.
const riskOptions: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'Todos os riscos' },
  ...['baixo', 'médio', 'alto', 'crítico'].map((value) => ({ value, label: riskOptionLabel(value) ?? value })),
];

type ReportingResult = {
  indicators: Array<{ key: string; label: string; value: number | string; detail?: string }>;
  rows: Array<Record<string, unknown>>;
  charts: Array<{ key: string; label: string; subtitle?: string; kind?: 'bars' | 'columns'; series: Array<{ label: string; value: number; detail?: string }> }>;
  teamMembers?: Array<{ id: string; label: string }>;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function asRecords(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => Boolean(asRecord(item)))
    : [];
}

function countEntries(value: unknown, countKey: string) {
  return asRecords(value).reduce((total, entry) => {
    const count = Number(entry[countKey]);
    return total + (Number.isFinite(count) ? count : 0);
  }, 0);
}

function chart(key: string, label: string, entries: Array<Record<string, unknown>>, labelKey: string, valueKey: string) {
  return {
    key,
    label,
    series: entries.flatMap((entry) => {
      const value = Number(entry[valueKey]);
      const itemLabel = typeof entry[labelKey] === 'string' ? entry[labelKey] : null;
      const displayLabel = key === 'risk' && itemLabel ? riskOptionLabel(itemLabel) ?? itemLabel : itemLabel;
      return displayLabel && Number.isFinite(value) ? [{ label: displayLabel, value }] : [];
    }),
  };
}

export function parseReportingResult(value: unknown): ReportingResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('invalid_reporting_response');
  }
  const source = value as Record<string, unknown>;
  const risk = asRecord(source.risk) ?? {};
  const schedule = asRecord(source.schedule) ?? {};
  const documents = asRecord(source.documents) ?? {};
  const consumption = asRecord(source.consumption) ?? {};
  const exported = asRecord(source.export) ?? {};
  const riskBreakdown = asRecords(risk.breakdown);
  const scheduleDistribution = asRecords(schedule.distribution);
  const documentDistribution = asRecords(documents.documents);
  const acknowledgementDistribution = asRecords(documents.acknowledgements);
  const productivity = asRecords(source.productivity);
  const resources = asRecords(consumption.resources);
  const volume = Number(source.volume);
  const indicators = [
    { key: 'inspections', label: 'Vistorias', value: Number.isFinite(volume) ? volume : 0 },
    { key: 'appointments', label: 'Agendamentos', value: countEntries(scheduleDistribution, 'count') },
    { key: 'documents', label: 'Documentos', value: countEntries(documentDistribution, 'count') },
    { key: 'acknowledgements', label: 'Ciências', value: countEntries(acknowledgementDistribution, 'count') },
  ];
  const rows = asRecords(exported.rows);
  const riskChart: ReportingResult['charts'][number] = chart('risk', 'Distribuição de risco', riskBreakdown, 'risk', 'count');
  const riskTotal = riskChart.series.reduce((sum, point) => sum + point.value, 0);
  const riskHigh = riskChart.series.filter((point) => point.label.startsWith('R3') || point.label.startsWith('R4')).reduce((sum, point) => sum + point.value, 0);
  if (riskTotal > 0) riskChart.subtitle = `${riskHigh.toLocaleString('pt-BR')} ${riskHigh === 1 ? 'vistoria' : 'vistorias'} em R3 ou R4 (${Math.round((riskHigh / riskTotal) * 100)}%)`;
  const charts: ReportingResult['charts'] = [
    trendChart(asRecords(risk.trend)),
    riskChart,
    neighborhoodChart(rows),
    chart('team', 'Vistorias por integrante', productivity, 'memberName', 'inspections'),
    chart('schedule', 'Situação dos agendamentos', scheduleDistribution, 'status', 'count'),
    chart('consumption', 'Consumo no período', resources, 'resourceCode', 'consumed'),
  ].filter((item) => item.series.length > 0);
  const teamMembers = productivity.flatMap((member) => {
    const id = typeof member.memberId === 'string' ? member.memberId : null;
    const label = typeof member.memberName === 'string' ? member.memberName : null;
    return id && label ? [{ id, label }] : [];
  });
  return { indicators, rows, charts, teamMembers };
}

/** Série diária de `risk.trend` do próprio RPC; acima de 31 dias, agrupa por semana. */
function trendChart(points: Array<Record<string, unknown>>): ReportingResult['charts'][number] {
  const daily = points.flatMap((point) => {
    const date = typeof point.date === 'string' ? point.date : null;
    const total = Number(point.total);
    return date && Number.isFinite(total) ? [{ date, total }] : [];
  });
  const label = (iso: string) => {
    const [, month, day] = iso.slice(0, 10).split('-');
    return day && month ? `${day}/${month}` : iso;
  };
  const weekly = daily.length > 31;
  const series = weekly
    ? Array.from({ length: Math.ceil(daily.length / 7) }, (_, index) => {
      const bucket = daily.slice(index * 7, index * 7 + 7);
      return { label: label(bucket[0].date), value: bucket.reduce((sum, point) => sum + point.total, 0) };
    })
    : daily.map((point) => ({ label: label(point.date), value: point.total }));
  const average = series.length > 0 ? series.reduce((sum, point) => sum + point.value, 0) / series.length : 0;
  return {
    key: 'trend',
    label: weekly ? 'Vistorias por semana' : 'Vistorias por dia',
    subtitle: series.length > 0 ? `Média de ${average.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} por ${weekly ? 'semana' : 'dia'}` : undefined,
    kind: 'columns',
    series,
  };
}

const EXPORT_ROW_LIMIT = 500;

/** Bairros com mais vistorias, a partir das linhas exportáveis do mesmo recorte. */
function neighborhoodChart(rows: Array<Record<string, unknown>>): ReportingResult['charts'][number] {
  const groups = new Map<string, { total: number; high: number }>();
  rows.forEach((row) => {
    const location = typeof row.location === 'string' ? row.location.trim() : '';
    if (!location) return;
    const group = groups.get(location) ?? { total: 0, high: 0 };
    group.total += 1;
    const risk = normalizeRisk(row.riskLevel);
    if (risk === 'R3' || risk === 'R4') group.high += 1;
    groups.set(location, group);
  });
  const series = Array.from(groups.entries())
    .sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0], 'pt-BR'))
    .slice(0, 6)
    .map(([location, group]) => ({ label: location, value: group.total, detail: group.high > 0 ? `${group.high} em R3–R4` : undefined }));
  return {
    key: 'neighborhood',
    label: 'Por bairro',
    subtitle: `Bairros com mais vistorias${rows.length >= EXPORT_ROW_LIMIT ? ` · entre as ${EXPORT_ROW_LIMIT} mais recentes` : ''}`,
    series,
  };
}

export function toReportingRpcFilters(filters: Filters, now = new Date()): Record<string, string> {
  const daysByPeriod: Record<string, number> = { last_7_days: 6, last_30_days: 29, last_90_days: 89 };
  const from = new Date(now.getTime());
  from.setHours(0, 0, 0, 0);
  from.setDate(from.getDate() - (daysByPeriod[filters.period] ?? 0));
  if (filters.period === 'this_year') from.setMonth(0, 1);
  const payload: Record<string, string> = { from: from.toISOString(), to: now.toISOString() };
  if (filters.form !== 'all') payload.formId = filters.form;
  if (filters.risk !== 'all') payload.risk = filters.risk;
  if (filters.neighborhood !== 'all') payload.location = filters.neighborhood;
  if (filters.team !== 'all') payload.teamMemberId = filters.team;
  return payload;
}

export function PortalReportsPage() {
  const { access } = usePortalAuth();
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [exporting, setExporting] = useState<null | 'csv' | 'pdf'>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const reportsIncluded = access?.features.reports === true
    || access?.features.reports_basic === true
    || access?.features.reports_advanced === true;

  const query = useQuery({
    queryKey: ['portal', 'reporting', access?.userId, access?.accountKind, access?.organizationId ?? null, access?.role ?? null, filters],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as PortalRpc)('portal_get_reporting', {
        p_filters: toReportingRpcFilters(filters),
      });
      if (error) throw new Error(error.message);
      return parseReportingResult(data);
    },
    enabled: reportsIncluded,
  });
  const timedOut = useAsyncTimeout(query.isLoading);

  const neighborhoods = useMemo(() => Array.from(new Set((query.data?.rows ?? []).map((row) => String(row.location ?? '')).filter(Boolean))), [query.data]);
  const teams = query.data?.teamMembers ?? [];
  const forms = useMemo(() => Array.from(new Set((query.data?.rows ?? []).map((row) => String(row.formId ?? '')).filter(Boolean))), [query.data]);

  if (!access) return null;
  const root = portalHome(access.accountKind);
  const subscriptionBlocks = !access.creationAllowed;

  function updateFilter<Key extends keyof Filters>(key: Key, value: string) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  function exportRecorte(format: 'csv' | 'pdf') {
    if (!query.data || query.data.rows.length === 0) {
      setExportError('Não há recorte disponível para exportar com os filtros atuais.');
      return;
    }
    setExportError(null);
    setExporting(format);
    try {
      const rows = query.data.rows;
      const columns = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
      if (format === 'csv') {
        const csv = [columns.map(csvCell).join(';'), ...rows.map((row) => columns.map((column) => csvCell(row[column])).join(';'))].join('\n');
        const suffix = suffixFromFilters(filters);
        const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `tcs-relatorio-${suffix}.csv`;
        anchor.click();
        URL.revokeObjectURL(url);
      } else {
        const popup = window.open('', '_blank');
        if (!popup) {
          setExportError('Permita novas janelas neste site para abrir o relatório e salvar em PDF.');
          return;
        }
        popup.opener = null;
        const escape = (value: unknown) => {
          const element = document.createElement('span');
          element.textContent = String(value ?? '');
          return element.innerHTML;
        };
        const range = toReportingRpcFilters(filters);
        const indicators = query.data.indicators.map((item) =>
          `<li><strong>${escape(item.label)}</strong> ${escape(formatIndicator(item.value))}</li>`,
        ).join('');
        const headers = columns.map((column) => `<th>${escape(humanize(column))}</th>`).join('');
        const body = rows.map((row) =>
          `<tr>${columns.map((column) => `<td>${escape(formatCell(row[column], column))}</td>`).join('')}</tr>`,
        ).join('');
        popup.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
          <title>TCS - Relatório de indicadores</title>
          <style>@page{size:A4 landscape;margin:14mm}body{font:12px/1.5 Inter,Arial,sans-serif;color:#172033}h1{font-size:22px}table{width:100%;border-collapse:collapse;font-size:10px;table-layout:fixed}th,td{border:1px solid #CBD5E1;padding:6px;text-align:left;overflow-wrap:anywhere}th{background:#F8FAFC}tr{break-inside:avoid}thead{display:table-header-group}ul{display:flex;flex-wrap:wrap;gap:24px;list-style:none;padding:0}</style>
          </head><body><h1>Relatório de indicadores</h1>
          <p>${escape(access?.organizationName ?? access?.displayName ?? 'TCS')} · ${escape(new Date(range.from).toLocaleDateString('pt-BR'))} a ${escape(new Date(range.to).toLocaleDateString('pt-BR'))}</p>
          <ul>${indicators}</ul><table><thead><tr>${headers}</tr></thead><tbody>${body}</tbody></table>
          </body></html>`);
        popup.document.close();
        popup.focus();
        popup.print();
      }
    } catch {
      setExportError('Não foi possível gerar o arquivo. Tente novamente.');
    } finally {
      setExporting(null);
    }
  }

  const scope = access.organizationName ? `de ${access.organizationName}` : 'do seu trabalho';
  const hasRows = Boolean(query.data && query.data.rows.length > 0);
  const exportDisabled = !hasRows || exporting !== null || subscriptionBlocks;
  const exportTitle = subscriptionBlocks ? 'A assinatura não permite exportar agora.' : undefined;

  if (!reportsIncluded) {
    return (
      <div className="page-stack">
        <PageHeader title="Relatórios" description={`Indicadores ${scope} no recorte autorizado para o seu papel`} />
        <div className="rounded-lg bg-card shadow-card">
          <PortalState
            kind="locked"
            icon={ChartNoAxesCombined}
            title="Relatórios não incluídos neste plano"
            description="Os demais módulos e os dados já produzidos continuam disponíveis. Para incluir indicadores e exportações, fale com a equipe TCS."
            action={<Button asChild><Link to={`${root}/suporte`}>Falar com a equipe</Link></Button>}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="page-stack">
      {subscriptionBlocks && (
        <p className="rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-foreground" role="status">
          Relatórios em consulta: {portalRestrictionMessage(access.restrictionCause ?? null)} A exportação de recortes volta após a regularização da assinatura.
        </p>
      )}
      <PageHeader
        title="Relatórios"
        description={`Indicadores ${scope} no recorte autorizado para o seu papel`}
        segments={<Segmented label="Período" value={filters.period} options={periodOptions} onChange={(value) => updateFilter('period', value)} />}
      />
      <ToolbarActions>
            <Button variant="secondary" onClick={() => exportRecorte('csv')} disabled={exportDisabled} title={exportTitle}>
              {exporting === 'csv' ? <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <FileSpreadsheet aria-hidden="true" />}Exportar CSV
            </Button>
            <Button onClick={() => exportRecorte('pdf')} disabled={exportDisabled} title={exportTitle}>
              {exporting === 'pdf' ? <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <FileText aria-hidden="true" />}Exportar PDF
            </Button>
      </ToolbarActions>

      <div role="group" aria-label="Filtros do recorte">
        <div className="flex flex-wrap items-center gap-1.5">
          <ReportSelect label="Formulário" value={filters.form} onChange={(value) => updateFilter('form', value)}>
            <option value="all">Todos os formulários</option>
            {forms.map((form) => <option key={form} value={form}>{form}</option>)}
          </ReportSelect>
          <ReportSelect label="Risco" value={filters.risk} onChange={(value) => updateFilter('risk', value)}>
            {riskOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </ReportSelect>
          <ReportSelect label="Bairro" value={filters.neighborhood} onChange={(value) => updateFilter('neighborhood', value)}>
            <option value="all">Todos os bairros</option>
            {neighborhoods.map((neighborhood) => <option key={neighborhood} value={neighborhood}>{neighborhood}</option>)}
          </ReportSelect>
          <ReportSelect label="Equipe" value={filters.team} onChange={(value) => updateFilter('team', value)}>
            <option value="all">Toda a equipe</option>
            {teams.map((team) => <option key={team.id} value={team.id}>{team.label}</option>)}
          </ReportSelect>
        </div>
      </div>

      {exportError && <p className="rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-foreground" role="alert">{exportError}</p>}

      {query.isLoading && !timedOut && (
        <div className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-lg bg-card shadow-card p-8 text-center" role="status" aria-label="Carregando relatório" aria-busy="true">
          <LoaderCircle className="h-6 w-6 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">Carregando indicadores do escopo…</p>
        </div>
      )}

      {(query.isError || (query.isLoading && timedOut)) && (
        <div className="rounded-lg bg-card shadow-card">
          <PortalState
            kind="error"
            title="Não foi possível carregar os relatórios"
            description="Nenhum indicador foi estimado. Tente novamente em instantes."
            action={(
              <>
                <RetryButton onRetry={() => void query.refetch()} />
                <Button asChild variant="ghost"><Link to={root}>Voltar para o início</Link></Button>
              </>
            )}
          />
        </div>
      )}

      {query.data && query.data.indicators.length === 0 && query.data.rows.length === 0 && (
        <div className="rounded-lg bg-card shadow-card">
          <PortalState icon={FileText} title="Nenhum dado para este recorte" description="Ajuste os filtros ou amplie o período. Nenhum valor foi estimado ou substituído." />
        </div>
      )}

      {query.data && query.data.indicators.length > 0 && (
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Indicadores do recorte">
          {query.data.indicators.map((indicator) => (
            <KpiCard key={indicator.key} label={indicator.label} value={formatIndicator(indicator.value)} foot={indicator.detail} {...(INDICATOR_LOOK[indicator.key] ?? {})} />
          ))}
        </section>
      )}

      {query.data && query.data.charts.length > 0 && (
        <section className="grid gap-4 lg:grid-cols-2" aria-label="Gráficos do recorte">
          {query.data.charts.map((chart) => (
            <BarChartCard key={chart.key} chart={chart} />
          ))}
        </section>
      )}

      {query.data && query.data.rows.length > 0 && (
        <section className="overflow-hidden rounded-lg bg-card shadow-card" aria-labelledby="report-table-title">
          <header className="px-4 pb-2 pt-4 sm:px-5">
            <h2 id="report-table-title" className="text-[17px] font-semibold leading-[22px]">Tabela do recorte</h2>
            <p className="mt-0.5 text-[13px] text-muted-foreground">{query.data.rows.length} registros no filtro atual</p>
          </header>
          <div className="overflow-x-auto border-t border-hairline" role="region" aria-label="Tabela de resultados do recorte" tabIndex={0}>
            <table className="w-full text-sm">
              <thead className="border-b border-hairline text-left">
                <tr>{Object.keys(query.data.rows[0] ?? {}).map((column) => (
                  <th key={column} scope="col" className="h-9 whitespace-nowrap px-4 text-xs font-semibold text-muted-foreground">{humanize(column)}</th>
                ))}</tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {query.data.rows.map((row, index) => (
                  <tr key={String(row.id ?? index)} className="hover:bg-fill/[0.07]">
                    {Object.keys(query.data.rows[0] ?? {}).map((column) => (
                      <td key={column} className="h-[52px] whitespace-nowrap px-4">{formatCell(row[column], column)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {query.data && (query.data.indicators.length > 0 || query.data.rows.length > 0) && (
        <p className="text-xs leading-5 text-muted-foreground">Nenhum valor é estimado: os números vêm do mesmo recorte que vai para o PDF e para a planilha. Risco segue a escala R1–R4 do formulário.</p>
      )}
    </div>
  );
}

// Prancha: cada indicador com o seu ícone e cor (azul, verde-petróleo, índigo, laranja).
const INDICATOR_LOOK: Record<string, { icon: IconComponent; tone: KpiTone }> = {
  inspections: { icon: ClipboardCheck, tone: 'blue' },
  appointments: { icon: CalendarDays, tone: 'teal' },
  documents: { icon: FileText, tone: 'indigo' },
  acknowledgements: { icon: FileCheck2, tone: 'orange' },
};

function ReportSelect({ label, value, onChange, children }: { label: string; value: string; onChange: (value: string) => void; children: ReactNode }) {
  return <SharedFilterSelect label={label} value={value} onChange={onChange}>{children}</SharedFilterSelect>;
}

const RISK_BAR: Record<RiskCode, string> = { R1: 'bg-[#1E7A4A]', R2: 'bg-[#F2C230]', R3: 'bg-[#DF6510]', R4: 'bg-[#C62A21]' };

function BarChartCard({ chart }: { chart: ReportingResult['charts'][number] }) {
  const maxValue = Math.max(1, ...chart.series.map((point) => point.value));
  const total = chart.series.reduce((sum, point) => sum + point.value, 0);
  if (chart.kind === 'columns') return <ColumnChartCard chart={chart} maxValue={maxValue} />;
  return (
    <section className="rounded-lg bg-card shadow-card p-4 sm:p-5" aria-label={chart.label}>
      <h2 className="text-[17px] font-semibold leading-[22px]">{chart.label}</h2>
      <p className="mt-0.5 text-[13px] text-muted-foreground">{chart.subtitle ?? `${total.toLocaleString('pt-BR')} no recorte`}</p>
      <ul className="mt-4 space-y-3" role="list">
        {chart.series.map((point) => {
          const percent = Math.round((point.value / maxValue) * 100);
          const risk = chart.key === 'risk' ? normalizeRisk(point.label.split(' ')[0]) : null;
          const share = total > 0 ? Math.round((point.value / total) * 100) : 0;
          return (
            <li key={point.label} className="space-y-1.5">
              <div className="flex items-center justify-between gap-3 text-[13px]">
                {risk
                  ? <RiskBadge risk={risk} />
                  : <span className="text-foreground">{point.label}{point.detail && <span className="text-muted-foreground"> · {point.detail}</span>}</span>}
                <span className="tabular-nums"><span className="font-semibold">{point.value.toLocaleString('pt-BR')}</span>{risk && <span className="text-muted-foreground"> · {share}%</span>}</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted" role="presentation">
                <div className={`h-full rounded-full ${risk ? RISK_BAR[risk] : 'bg-primary'}`} style={{ width: `${percent}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Colunas por dia/semana; os valores ficam também em texto para leitor de tela. */
function ColumnChartCard({ chart, maxValue }: { chart: ReportingResult['charts'][number]; maxValue: number }) {
  const last = chart.series.length - 1;
  return (
    <section className="rounded-lg bg-card shadow-card p-4 sm:p-5 lg:col-span-2" aria-label={chart.label}>
      <h2 className="text-[17px] font-semibold leading-[22px]">{chart.label}</h2>
      {chart.subtitle && <p className="mt-0.5 text-[13px] text-muted-foreground">{chart.subtitle}</p>}
      <ul className="mt-4 flex h-40 items-end gap-1" role="list">
        {chart.series.map((point, index) => (
          <li key={`${point.label}-${index}`} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
            <span className="sr-only">{point.label}: {point.value.toLocaleString('pt-BR')}</span>
            <span
              aria-hidden="true"
              className={`w-full max-w-8 rounded-t ${index === last || point.value === maxValue ? 'bg-primary' : 'bg-primary/30'}`}
              style={{ height: `${Math.max(2, Math.round((point.value / maxValue) * 100))}%` }}
            />
            {(chart.series.length <= 14 || index % Math.ceil(chart.series.length / 7) === 0 || index === last) && (
              <span aria-hidden="true" className="text-[11px] tabular-nums text-muted-foreground">{point.label}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function formatIndicator(value: number | string) {
  if (typeof value === 'number') return value.toLocaleString('pt-BR');
  return value;
}

function formatCell(value: unknown, column = '') {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'number') return value.toLocaleString('pt-BR');
  if (typeof value === 'string' && /risc|risk/i.test(column)) return riskOptionLabel(value) ?? humanize(value);
  if (typeof value === 'string') {
    if (!Number.isNaN(Date.parse(value)) && value.length > 10) return new Date(value).toLocaleDateString('pt-BR');
    return humanize(value);
  }
  return String(value);
}

function suffixFromFilters(filters: Filters) {
  return `${filters.period}-${filters.risk}`.replace(/[^a-z0-9-]/gi, '').slice(0, 32);
}

function humanize(value: string) {
  const normalized = value.replace(/_/g, ' ');
  return normalized.charAt(0).toLocaleUpperCase('pt-BR') + normalized.slice(1);
}

export { DEFAULT_FILTERS };
