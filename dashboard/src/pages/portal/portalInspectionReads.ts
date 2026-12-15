import { supabase } from '@/lib/supabase';
import { normalizeRisk, type RiskCode } from '@/pages/portal/portalPresentation';
import type { QeStatus } from '@/pages/portal/portalHomeData';

/**
 * Complementos das vistorias que os RPCs do portal ainda não devolvem
 * (risco, agente, bairro, pontuação, formulário e revisão de QE).
 *
 * Leitura direta pela RLS atual, sem regra nova:
 * - `vistorias`: política `vistorias_portal_select` (mesmo escopo do portal).
 * - `revisoes_qe`: política `revisoes_qe_read` (membros ativos da organização).
 * Falhou a leitura, a tela segue só com o que o RPC entregou.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

export interface InspectionFacts {
  risk: RiskCode | null;
  agentName: string | null;
  neighborhood: string | null;
  score: number | null;
  formularioId: string | null;
}

type Row = Record<string, unknown>;

function text(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function finite(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Fatos das vistorias listadas, por id. Ids que não são UUID são ignorados. */
export async function fetchInspectionFacts(ids: string[]): Promise<Map<string, InspectionFacts>> {
  const wanted = Array.from(new Set(ids.filter(isUuid)));
  const facts = new Map<string, InspectionFacts>();
  if (wanted.length === 0) return facts;
  const { data, error } = await supabase
    .from('vistorias')
    .select('id, "nivelRisco", "agenteNome", "enderecoBairro", "pontuacaoTotal", "formularioId"')
    .in('id', wanted);
  if (error) throw new Error(error.message);
  for (const row of (data ?? []) as unknown as Row[]) {
    if (!isUuid(row.id)) continue;
    facts.set(row.id, {
      risk: normalizeRisk(row.nivelRisco),
      agentName: text(row.agenteNome),
      neighborhood: text(row.enderecoBairro),
      score: finite(row.pontuacaoTotal),
      formularioId: text(row.formularioId),
    });
  }
  return facts;
}

export interface InspectionReview {
  status: QeStatus;
  cycle: number;
  reviewer: string | null;
  queuedAt: string | null;
  answeredAt: string | null;
}

export interface InspectionContext {
  neighborhood: string | null;
  postalCode: string | null;
  formularioId: string | null;
  formularioVersion: number | null;
  /** Revisão de QE mais recente; null quando não há revisão ou a leitura falhou. */
  review: InspectionReview | null;
}

/** Contexto da página da vistoria: bairro, CEP, formulário e revisão de QE. */
export async function fetchInspectionContext(id: string): Promise<InspectionContext> {
  if (!isUuid(id)) throw new Error('invalid_inspection_id');
  const { data, error } = await supabase
    .from('vistorias')
    .select('id, "enderecoBairro", "enderecoCep", "formularioId", "formularioVersao"')
    .eq('id', id)
    .limit(1);
  if (error) throw new Error(error.message);
  const row = ((data ?? []) as unknown as Row[])[0];
  if (!row) throw new Error('inspection_not_visible');
  let review: InspectionReview | null = null;
  const reviews = await supabase
    .from('revisoes_qe')
    .select('ciclo, status, revisor_nome, criado_em, respondida_em')
    .eq('vistoria_id', id)
    .order('ciclo', { ascending: false })
    .limit(1);
  const latest = !reviews.error ? ((reviews.data ?? []) as unknown as Row[])[0] : undefined;
  if (latest && (latest.status === 'pendente' || latest.status === 'aprovada' || latest.status === 'devolvida') && typeof latest.ciclo === 'number') {
    review = {
      status: latest.status,
      cycle: latest.ciclo,
      reviewer: text(latest.revisor_nome),
      queuedAt: text(latest.criado_em),
      answeredAt: text(latest.respondida_em),
    };
  }
  return {
    neighborhood: text(row.enderecoBairro),
    postalCode: text(row.enderecoCep),
    formularioId: text(row.formularioId),
    formularioVersion: finite(row.formularioVersao),
    review,
  };
}

export const QE_STATUS_LABEL: Record<QeStatus, string> = {
  pendente: 'Em revisão',
  aprovada: 'Aprovada',
  devolvida: 'Devolvida',
};
