/** Lixeira de vistorias: chamadas e mensagens. A permissão é conferida no servidor. */
import { supabase } from '@/lib/supabase';

export type TrashedInspection = {
  id: string;
  protocol: string | null;
  address: string | null;
  municipality: string | null;
  agentName: string | null;
  deletedAt: string;
  deletedByName: string | null;
  reason: string | null;
  hasDocuments: boolean;
};

export class TrashUnavailableError extends Error {
  constructor() {
    super('A exclusão de vistorias ainda não está disponível neste servidor. Nada foi excluído.');
    this.name = 'TrashUnavailableError';
  }
}

const MESSAGES: Record<string, string> = {
  inspection_trash_forbidden: 'Só o Master ou o dono podem usar a lixeira.',
  aal2_required: 'Confirme a sua senha novamente.',
  reason_required: 'Informe um motivo de 5 a 500 caracteres.',
  inspection_not_found: 'Vistoria não encontrada.',
  inspection_not_in_trash: 'Esta vistoria não está mais na lixeira.',
  protocol_confirmation_mismatch: 'O protocolo mudou. Atualize a lixeira e tente de novo.',
  inspection_has_documents: 'Há documento emitido para esta vistoria: ela fica na lixeira e não pode ser apagada.',
  inspection_has_linked_records: 'Há outros registros ligados a esta vistoria: ela fica na lixeira.',
};

type RpcError = { code?: string; message?: string };

function toError(error: RpcError): Error {
  // Função ausente (migração não aplicada): nunca cair na exclusão antiga.
  if (error.code === 'PGRST202' || error.code === '42883' || /could not find the function/i.test(error.message ?? '')) {
    return new TrashUnavailableError();
  }
  const key = Object.keys(MESSAGES).find((name) => (error.message ?? '').includes(name));
  return new Error(key ? MESSAGES[key] : 'Não foi possível concluir a operação. Tente novamente.');
}

async function call(name: string, args?: Record<string, unknown>): Promise<unknown> {
  const rpc = supabase.rpc.bind(supabase) as unknown as (
    fn: string, params?: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: RpcError | null }>;
  const { data, error } = await rpc(name, args);
  if (error) throw toError(error);
  return data;
}

const text = (value: unknown) => (typeof value === 'string' && value ? value : null);

export async function listTrashedInspections(): Promise<TrashedInspection[]> {
  const data = await call('list_trashed_inspections');
  return (Array.isArray(data) ? data as Array<Record<string, unknown>> : []).map((row) => ({
    id: String(row.id),
    protocol: text(row.protocol),
    address: text(row.address),
    municipality: text(row.municipality),
    agentName: text(row.agent_name),
    deletedAt: String(row.deleted_at),
    deletedByName: text(row.deleted_by_name),
    reason: text(row.reason),
    // Na dúvida, trata como se houvesse documento.
    hasDocuments: row.has_documents !== false,
  }));
}

export const trashInspection = (id: string, reason: string) =>
  call('trash_inspection', { p_inspection_id: id, p_reason: reason });
export const restoreInspection = (id: string, reason: string) =>
  call('restore_inspection', { p_inspection_id: id, p_reason: reason });
export const purgeInspection = (id: string, reason: string, protocol: string | null) =>
  call('purge_inspection', { p_inspection_id: id, p_reason: reason, p_protocol: protocol ?? '' });
