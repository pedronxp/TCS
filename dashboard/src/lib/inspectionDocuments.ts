import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ISSUANCE_COLUMNS, issuanceLabel, type IssuanceRow } from '@/lib/documentIssuance';
import { openFileTab, showSignedFile } from '@/lib/openSignedFile';
import { supabase } from '@/lib/supabase';

export type InspectionDocumentRow = IssuanceRow & {
  id: string; document_type: string; document_version: number; status: string;
  training_mode: boolean | null; created_at: string | null; storage_path: string | null; technician: string | null;
};

export const DOCUMENT_TYPE_LABELS: Record<string, string> = { report: 'Relatório', technical_report: 'Laudo', interdiction_term: 'Termo' };

/** A versão que vale hoje: a final, se houver; senão a mais nova que não foi substituída. */
export function validVersion(docs: InspectionDocumentRow[] | undefined, type: string): InspectionDocumentRow | undefined {
  const valid = (docs ?? []).filter(doc => doc.document_type === type && !doc.training_mode && doc.status !== 'superseded');
  return valid.find(doc => issuanceLabel(doc) === 'Final') ?? valid[0];
}

/** Uma emissão muda a lista de versões e as telas da vistoria; sem isto elas mostravam o estado antigo. */
export function useRefreshInspection(inspectionId: string) {
  const client = useQueryClient();
  return () => Promise.all(['protocol-laudo-versions', 'protocol-inspection', 'protocol-document-workspace']
    .map(key => client.invalidateQueries({ queryKey: [key, inspectionId] })));
}

/** Relatórios, laudos e termos emitidos para a vistoria, do mais novo ao mais antigo, com a ciência de cada versão. */
export function useInspectionDocuments(inspectionId: string) {
  return useQuery({
    queryKey: ['protocol-laudo-versions', inspectionId],
    enabled: Boolean(inspectionId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('generated_documents')
        .select(`id, document_type, document_version, status, training_mode, created_at, storage_path, technician:content_snapshot->payload->>agenteNome, ${ISSUANCE_COLUMNS}`)
        .eq('vistoria_id', inspectionId)
        .in('document_type', ['report', 'technical_report', 'interdiction_term'])
        .order('created_at', { ascending: false });
      if (error) throw error;
      const docs = (data ?? []) as unknown as InspectionDocumentRow[];
      if (!docs.length) return { docs, outcomes: {} as Record<string, string> };

      const { data: events, error: eventsError } = await supabase
        .from('document_acknowledgement_events')
        .select('document_id, outcome, recorded_at_server')
        .in('document_id', docs.map(doc => doc.id))
        .order('recorded_at_server', { ascending: false });
      // Sem os registros de ciência, "pendente" seria afirmação falsa.
      if (eventsError) throw eventsError;
      const outcomes: Record<string, string> = {};
      for (const event of (events ?? []) as { document_id: string; outcome: string }[]) {
        if (!outcomes[event.document_id]) outcomes[event.document_id] = event.outcome;
      }
      return { docs, outcomes };
    },
  });
}

/** Chame direto no clique. Devolve a mensagem de erro, ou null quando abriu. */
export async function openPreservedPdf(path: string): Promise<string | null> {
  const popup = openFileTab();
  if (!popup) return 'O navegador bloqueou a nova janela. Libere pop-ups para abrir o PDF.';
  const { data, error } = await supabase.storage.from('document-evidence').createSignedUrl(path, 300);
  if (error || !data?.signedUrl) {
    popup.close();
    return 'Não foi possível abrir o PDF. Verifique o acesso e tente novamente.';
  }
  await showSignedFile(popup, data.signedUrl);
  return null;
}
