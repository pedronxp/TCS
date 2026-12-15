import { supabase } from '@/lib/supabase';
import { normalizeRisk, type RiskCode } from '@/pages/portal/portalPresentation';

/**
 * Leituras complementares do Início do portal.
 *
 * Nada aqui cria regra nova: são leituras diretas que a RLS atual já libera
 * para a conta do portal.
 * - `vistorias`: política `vistorias_portal_select` (organização atual +
 *   `private.portal_agent_allowed`, ou as próprias vistorias no uso individual).
 * - `revisoes_qe`: política `revisoes_qe_read` (membros ativos da organização).
 *   A fila é lida com junção obrigatória em `vistorias`, então cada pessoa só
 *   conta revisões de vistorias que já pode ver.
 */

export const HOME_WINDOW_LIMIT = 500;
export const QE_QUEUE_LIMIT = 100;

const INSPECTION_COLUMNS = 'id, protocolo, status, "nivelRisco", "dataVistoria", "criadoEm", endereco, "enderecoRua", "enderecoNumero", "enderecoBairro", "agenteNome", "formularioId"';

export type QeStatus = 'pendente' | 'aprovada' | 'devolvida';

export interface HomeInspection {
  id: string;
  protocol: string | null;
  status: string | null;
  qeStatus: QeStatus | null;
  risk: RiskCode | null;
  occurredAt: string | null;
  address: string | null;
  neighborhood: string | null;
  agentName: string | null;
  formularioId: string | null;
}

export interface HomeInspectionWindow {
  /** Vistorias do escopo desde `since`, mais recentes primeiro. */
  items: HomeInspection[];
  /** Verdadeiro quando o limite da leitura foi atingido: contagens são parciais. */
  truncated: boolean;
}

export interface HomeQeItem {
  reviewId: string;
  inspectionId: string;
  cycle: number;
  queuedAt: string | null;
  inspection: HomeInspection;
}

export interface HomeQeQueue {
  items: HomeQeItem[];
  truncated: boolean;
}

type Row = Record<string, unknown>;

function text(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function readInspection(row: Row): HomeInspection {
  const street = text(row.enderecoRua);
  const number = text(row.enderecoNumero);
  const composed = street ? [street, number].filter(Boolean).join(', ') : null;
  return {
    id: String(row.id),
    protocol: text(row.protocolo),
    status: text(row.status),
    qeStatus: null,
    risk: normalizeRisk(row.nivelRisco),
    occurredAt: text(row.dataVistoria) ?? text(row.criadoEm),
    address: composed ?? text(row.endereco),
    neighborhood: text(row.enderecoBairro),
    agentName: text(row.agenteNome),
    formularioId: text(row.formularioId),
  };
}

function isQeStatus(value: unknown): value is QeStatus {
  return value === 'pendente' || value === 'aprovada' || value === 'devolvida';
}

/** Revisão mais recente (maior ciclo) de cada vistoria. */
async function latestReviews(inspectionIds: string[]) {
  const latest = new Map<string, { cycle: number; status: QeStatus }>();
  if (inspectionIds.length === 0) return latest;
  const { data, error } = await supabase
    .from('revisoes_qe')
    .select('vistoria_id, ciclo, status')
    .in('vistoria_id', inspectionIds);
  if (error) throw new Error(error.message);
  for (const row of (data ?? []) as Row[]) {
    const id = text(row.vistoria_id);
    const cycle = typeof row.ciclo === 'number' ? row.ciclo : null;
    if (!id || cycle === null || !isQeStatus(row.status)) continue;
    const current = latest.get(id);
    if (!current || cycle > current.cycle) latest.set(id, { cycle, status: row.status });
  }
  return latest;
}

/**
 * Vistorias do escopo a partir de `since` (data da vistoria ou, sem ela, do
 * registro). Sem `since`, devolve só as mais recentes até `limit`.
 */
export async function fetchHomeInspections({ since, limit = HOME_WINDOW_LIMIT, agentUid }: { since?: Date; limit?: number; agentUid?: string } = {}): Promise<HomeInspectionWindow> {
  let request = supabase.from('vistorias').select(INSPECTION_COLUMNS);
  if (since) request = request.or(sinceFilter(since));
  if (agentUid) request = request.eq('agenteUid', agentUid);
  const { data, error } = await request
    .order('dataVistoria', { ascending: false, nullsFirst: false })
    .order('criadoEm', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  const rows = ((data ?? []) as unknown as Row[]).filter((row) => typeof row.id === 'string');
  return { items: rows.map(readInspection), truncated: rows.length >= limit };
}

/** Data da vistoria a partir de `since` ou, sem ela, data do registro. */
export function sinceFilter(since: Date) {
  const iso = since.toISOString();
  return `dataVistoria.gte."${iso}",and(dataVistoria.is.null,criadoEm.gte."${iso}")`;
}

/** Contagem exata (sem trazer linhas) das vistorias de uma pessoa desde `since`, no escopo da RLS. */
export async function countAgentInspections(agentUid: string, since: Date): Promise<number> {
  const { count, error } = await supabase
    .from('vistorias')
    .select('id', { count: 'exact', head: true })
    .eq('agenteUid', agentUid)
    .or(sinceFilter(since));
  if (error) throw new Error(error.message);
  if (typeof count !== 'number') throw new Error('count_unavailable');
  return count;
}

/** Acrescenta a situação de QE (última revisão) às vistorias listadas. Falha = sem situação de QE. */
export async function withQeStatus(items: HomeInspection[]): Promise<HomeInspection[]> {
  try {
    const latest = await latestReviews(items.map((item) => item.id));
    return items.map((item) => ({ ...item, qeStatus: latest.get(item.id)?.status ?? null }));
  } catch {
    return items;
  }
}

/** Fila de QE: revisão mais recente de cada vistoria ainda pendente. */
export async function fetchHomeQeQueue(): Promise<HomeQeQueue> {
  const { data, error } = await supabase
    .from('revisoes_qe')
    .select(`id, vistoria_id, ciclo, criado_em, vistoria:vistorias!inner(${INSPECTION_COLUMNS})`)
    .eq('status', 'pendente')
    .order('criado_em', { ascending: true })
    .limit(QE_QUEUE_LIMIT);
  if (error) throw new Error(error.message);
  const rows = ((data ?? []) as unknown as Row[]).filter((row) => typeof row.id === 'string' && typeof row.vistoria_id === 'string');
  const latest = await latestReviews(Array.from(new Set(rows.map((row) => String(row.vistoria_id)))));
  const seen = new Set<string>();
  const items: HomeQeItem[] = [];
  for (const row of rows) {
    const inspectionId = String(row.vistoria_id);
    const cycle = typeof row.ciclo === 'number' ? row.ciclo : 1;
    const newest = latest.get(inspectionId);
    if (seen.has(inspectionId) || (newest && (newest.cycle !== cycle || newest.status !== 'pendente'))) continue;
    const embedded = Array.isArray(row.vistoria) ? row.vistoria[0] : row.vistoria;
    if (!embedded || typeof embedded !== 'object') continue;
    seen.add(inspectionId);
    items.push({
      reviewId: String(row.id),
      inspectionId,
      cycle,
      queuedAt: text(row.criado_em),
      inspection: { ...readInspection(embedded as Row), qeStatus: 'pendente' },
    });
  }
  return { items, truncated: rows.length >= QE_QUEUE_LIMIT };
}

const RISK_ORDER: Record<RiskCode, number> = { R4: 0, R3: 1, R2: 2, R1: 3 };

/** Mesma ordem da fila do revisor: risco mais alto primeiro, depois a mais antiga. */
export function sortQeQueue(items: HomeQeItem[]) {
  return [...items].sort((a, b) => {
    const risk = (a.inspection.risk ? RISK_ORDER[a.inspection.risk] : 4) - (b.inspection.risk ? RISK_ORDER[b.inspection.risk] : 4);
    if (risk !== 0) return risk;
    return (a.queuedAt ?? '').localeCompare(b.queuedAt ?? '');
  });
}

export function startOfDay(date: Date, offsetDays = 0) {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  result.setDate(result.getDate() + offsetDays);
  return result;
}

/** "há 5 min", "há 3 h", "há 2 dias". */
export function relativeAge(value: string | null, now = new Date()) {
  if (!value) return null;
  const time = Date.parse(value);
  if (Number.isNaN(time)) return null;
  const minutes = Math.max(0, Math.floor((now.getTime() - time) / 60_000));
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  return `há ${days} ${days === 1 ? 'dia' : 'dias'}`;
}

/** Cinco agentes com mais vistorias e o restante agrupado, sem inventar nomes. */
export function groupByAgent(window: HomeInspectionWindow) {
  const counts = new Map<string, number>();
  window.items.forEach((item) => {
    const name = item.agentName ?? 'Agente não identificado';
    counts.set(name, (counts.get(name) ?? 0) + 1);
  });
  const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'));
  const top = sorted.slice(0, 5).map(([label, count]) => ({ label, count }));
  const rest = sorted.slice(5);
  if (rest.length > 0) {
    top.push({ label: `Outros ${rest.length} ${rest.length === 1 ? 'agente' : 'agentes'}`, count: rest.reduce((sum, [, count]) => sum + count, 0) });
  }
  return { rows: top, total: window.items.length, truncated: window.truncated };
}
