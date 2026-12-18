import { protocolDisplay } from '../../../../utils/protocoloDisplay';
import { ptBrLabel } from '@/lib/ptBrLabels';

/**
 * Apresentação compartilhada das páginas do portal (V4).
 * Risco segue a escala oficial R1–R4 do design system (00-fonte-de-verdade §3)
 * e os termos legados são lidos como em utils/riscoUtils.ts do app.
 */
export type RiskCode = 'R1' | 'R2' | 'R3' | 'R4';

export const RISK_CODES: RiskCode[] = ['R1', 'R2', 'R3', 'R4'];

export const RISK_LABELS: Record<RiskCode, string> = {
  R1: 'Risco baixo',
  R2: 'Risco médio',
  R3: 'Risco alto',
  R4: 'Risco muito alto',
};

const LEGACY_RISK: Record<string, RiskCode> = {
  r1: 'R1', baixo: 'R1', muito_baixo: 'R1', baixo_risco: 'R1', nao_iminente: 'R1', sem_risco: 'R1',
  r2: 'R2', medio: 'R2', medio_baixo: 'R2', risco_medio: 'R2',
  r3: 'R3', alto: 'R3', medio_alto: 'R3', risco_alto: 'R3',
  r4: 'R4', iminente: 'R4', critico: 'R4', muito_alto: 'R4', risco_critico: 'R4', risco_muito_alto: 'R4', risco_iminente: 'R4',
};

export function normalizeRisk(value: unknown): RiskCode | null {
  if (typeof value !== 'string') return null;
  const key = value.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[-\s]+/g, '_');
  return LEGACY_RISK[key] ?? null;
}

/** "R3 · Risco alto" para opções de filtro e textos corridos. */
export function riskOptionLabel(value: unknown) {
  const risk = normalizeRisk(value);
  return risk ? `${risk} · ${RISK_LABELS[risk]}` : null;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Protocolo oficial; nunca o id técnico da vistoria. */
export function officialProtocol(value: unknown) {
  const raw = typeof value === 'string' && !UUID_PATTERN.test(value.trim()) ? value : null;
  return protocolDisplay(raw).value;
}

export function statusLabel(value: unknown, fallback = 'Sem situação') {
  if (typeof value !== 'string' || !value.trim()) return fallback;
  const extra: Record<string, string> = {
    em_andamento: 'Em andamento', em_revisao: 'Em revisão', devolvida: 'Devolvida', aprovada: 'Aprovada',
    pendente: 'Pendente', confirmado: 'Confirmado', agendado: 'Agendado', scheduled: 'Agendado',
    sincronizada: 'Sincronizada', enviada: 'Enviada', current: 'Ciclo atual',
  };
  const label = extra[value.toLowerCase()] ?? ptBrLabel(value, fallback);
  return label.charAt(0).toLocaleUpperCase('pt-BR') + label.slice(1);
}

export type StatusTone = 'success' | 'warning' | 'destructive' | 'secondary';

export function statusTone(value: unknown): StatusTone {
  const key = typeof value === 'string' ? value.toLowerCase() : '';
  if (['concluida', 'concluída', 'completed', 'aprovada', 'approved', 'confirmado', 'resolved', 'acknowledged'].includes(key)) return 'success';
  if (['devolvida', 'rejected', 'failed', 'cancelled', 'canceled', 'refused'].includes(key)) return 'destructive';
  if (['pendente', 'pending', 'em_revisao', 'em_andamento', 'in_progress', 'waiting', 'agendado', 'scheduled'].includes(key)) return 'warning';
  return 'secondary';
}

function validDate(value: unknown) {
  if (typeof value !== 'string' || !value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "12/12" */
export function shortDate(value: unknown) {
  const date = validDate(value);
  return date ? date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : null;
}

/** "13:40" */
export function shortTime(value: unknown) {
  const date = validDate(value);
  return date ? date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : null;
}

/** "12/12/2026 às 13:40" */
export function longDateTime(value: unknown, fallback = 'Data não informada') {
  const date = validDate(value);
  if (!date) return fallback;
  return `${date.toLocaleDateString('pt-BR')} às ${date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

/** "Sábado, 12 de dezembro" */
export function weekdayDate(value: Date | string) {
  const date = typeof value === 'string' ? validDate(value) : value;
  if (!date) return 'Data não informada';
  const label = date.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  return label.charAt(0).toLocaleUpperCase('pt-BR') + label.slice(1);
}

export function formularioLabel(value: string) {
  return ({
    inspecao_bueiro_drenagem_v1: 'Bueiro e drenagem',
    risco_incendio_vegetacao_v1: 'Incêndio em vegetação',
    risco_inundacao_v1: 'Alagamento e inundação',
    avaliacao_arvore_cbmmg_v1: 'Vistoria de árvores',
  } as Record<string, string>)[value] ?? statusLabel(value, value);
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return `${parts[0][0] ?? ''}${parts.length > 1 ? parts[parts.length - 1][0] ?? '' : ''}`.toLocaleUpperCase('pt-BR');
}

export function downloadCsv(rows: Array<Record<string, unknown>>, filename: string, cell: (value: unknown) => string) {
  if (rows.length === 0) return;
  const columns = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
  const csv = [columns.map(cell).join(';'), ...rows.map((row) => columns.map((column) => cell(row[column])).join(';'))].join('\n');
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
