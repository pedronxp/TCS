import { supabase } from '../utils/supabase';

/** Marca, no nome do arquivo da fila, que o PDF é preliminar: a conferência só é possível ao enviar. */
export const PRELIMINARY_QUEUE_SUFFIX = '-preliminar.pdf';

/**
 * A vistoria guarda uma única cópia oficial do laudo. Uma versão preliminar não
 * pode entrar no lugar da final já emitida: mesma regra do servidor para as
 * versões guardadas. Falha de consulta lança erro, para não arriscar a troca.
 */
export async function officialCopyIsFinal(vistoriaId: string): Promise<boolean> {
  const { data, error } = await supabase.from('generated_documents')
    .select('issuance_status, payload_status:content_snapshot->payload->>documentStatus')
    .eq('vistoria_id', vistoriaId)
    .in('document_type', ['report', 'technical_report'])
    .eq('training_mode', false)
    .neq('status', 'superseded');
  if (error) throw error;
  return ((data ?? []) as Array<{ issuance_status?: string | null; payload_status?: string | null }>)
    .some(row => row.issuance_status === 'final' || row.payload_status === 'final');
}
