import { riskOptionLabel } from '@/pages/portal/portalPresentation';

export function formatIndicator(value: number | string) {
  if (typeof value === 'number') return value.toLocaleString('pt-BR');
  return value;
}

export function humanize(value: string) {
  const normalized = value.replace(/_/g, ' ');
  return normalized.charAt(0).toLocaleUpperCase('pt-BR') + normalized.slice(1);
}

export function formatCell(value: unknown, column = '') {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'number') return value.toLocaleString('pt-BR');
  if (typeof value === 'string' && /risc|risk/i.test(column)) return riskOptionLabel(value) ?? humanize(value);
  if (typeof value === 'string') {
    if (!Number.isNaN(Date.parse(value)) && value.length > 10) return new Date(value).toLocaleDateString('pt-BR');
    return humanize(value);
  }
  return String(value);
}

const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** Página que o portal abre para salvar o relatório de indicadores em PDF. */
export function buildIndicatorsReportHtml({ owner, from, to, indicators, rows }: {
  owner: string;
  from: string;
  to: string;
  indicators: Array<{ label: string; value: number | string }>;
  rows: Array<Record<string, unknown>>;
}) {
  const columns = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
  const items = indicators.map((item) =>
    `<li><strong>${escape(item.label)}</strong> ${escape(formatIndicator(item.value))}</li>`,
  ).join('');
  const headers = columns.map((column) => `<th>${escape(humanize(column))}</th>`).join('');
  const body = rows.map((row) =>
    `<tr>${columns.map((column) => `<td>${escape(formatCell(row[column], column))}</td>`).join('')}</tr>`,
  ).join('');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
    <title>TCS - Relatório de indicadores</title>
    <style>@page{size:A4 landscape;margin:14mm}body{font:12px/1.5 Inter,Arial,sans-serif;color:#172033}h1{font-size:22px}table{width:100%;border-collapse:collapse;font-size:10px;table-layout:fixed}th,td{border:1px solid #CBD5E1;padding:6px;text-align:left;overflow-wrap:anywhere}th{background:#F8FAFC}tr{break-inside:avoid}thead{display:table-header-group}ul{display:flex;flex-wrap:wrap;gap:24px;list-style:none;padding:0}</style>
    </head><body><h1>Relatório de indicadores</h1>
    <p>${escape(owner)} · ${escape(new Date(from).toLocaleDateString('pt-BR'))} a ${escape(new Date(to).toLocaleDateString('pt-BR'))}</p>
    <ul>${items}</ul><table><thead><tr>${headers}</tr></thead><tbody>${body}</tbody></table>
    </body></html>`;
}
