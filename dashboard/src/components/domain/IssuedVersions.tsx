import { useState } from 'react';
import { BlockError } from '@/components/domain/QueryBlock';
import { SignedFileLink } from '@/components/domain/SignedFileLink';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useDocumentTerms } from '@/hooks/useDocumentTerms';
import { buildAcknowledgementUrl } from '@/lib/documentAcknowledgementLinks';
import { issuanceLabel } from '@/lib/documentIssuance';
import { DOCUMENT_TYPE_LABELS, openPreservedPdf, useInspectionDocuments, type InspectionDocumentRow } from '@/lib/inspectionDocuments';
import { isOtherTechnician } from '@/lib/inspectionTechnician';
import { supabase } from '@/lib/supabase';

function outcomeLabel(outcome: string | undefined): string {
  if (outcome === 'acknowledged') return 'Ciência confirmada';
  if (outcome === 'refused') return 'Recusa registrada';
  if (outcome === 'unable_to_sign') return 'Impossibilidade registrada';
  return 'Ciência pendente';
}

const dateTime = (value: string | null) => {
  const date = new Date(value ?? '');
  return Number.isNaN(date.getTime()) ? 'Data não informada' : date.toLocaleString('pt-BR');
};

/** Acabou de sair do servidor; aparece já, mesmo antes de a lista recarregar. */
export type JustIssued = { id: string; version: number; url: string; issuance: string; technician: string | null };

/**
 * Cada geração com conteúdo diferente vira uma versão, com o nome do técnico
 * daquele momento; a ciência fica presa à versão coletada.
 */
export function IssuedVersions({ inspectionId, currentTechnician, types, justIssued, openSuperseded, emptyText }: {
  inspectionId: string; currentTechnician: string | null;
  /** Sem `types`, lista relatório, laudo e termo. */
  types?: string[]; justIssued?: JustIssued | null; openSuperseded?: boolean; emptyText?: string;
}) {
  const { rules } = useDocumentTerms();
  const query = useInspectionDocuments(inspectionId);
  const [openError, setOpenError] = useState<string | null>(null);
  const [science, setScience] = useState<{ id: string; url: string } | null>(null);
  const [requestingScience, setRequestingScience] = useState<string | null>(null);
  const [scienceError, setScienceError] = useState<string | null>(null);

  async function prepareScience(id: string) {
    if (requestingScience) return;
    setRequestingScience(id); setScienceError(null);
    try {
      const { data, error } = await (supabase.rpc as (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: Error | null }>)('create_document_acknowledgement_link', { p_document_id: id, p_expires_in_hours: 24 });
      const row = Array.isArray(data) ? data[0] : data;
      if (error || !row || typeof row.token !== 'string') throw error ?? new Error('science_not_available');
      setScience({ id, url: buildAcknowledgementUrl(row.token, window.location.origin) });
    } catch { setScienceError('Não foi possível preparar a coleta. Confira se esta versão ainda está disponível e não recebeu ciência.'); }
    finally { setRequestingScience(null); }
  }

  const listed = (query.data?.docs ?? []).filter(doc => !types || types.includes(doc.document_type));
  const fresh = justIssued && !listed.some(doc => doc.id === justIssued.id) ? justIssued : null;
  const docs: InspectionDocumentRow[] = fresh ? [{
    id: fresh.id, document_type: 'report', document_version: fresh.version, status: 'available', training_mode: false,
    created_at: new Date().toISOString(), storage_path: null, technician: fresh.technician, issuance_status: fresh.issuance,
  }, ...listed] : listed;

  if (query.isError && !docs.length) return <BlockError message="Não foi possível carregar as versões emitidas." onRetry={() => void query.refetch()} busy={query.isFetching} className="p-0 shadow-none sm:p-0" />;
  if (!docs.length) return emptyText && query.isSuccess ? <p className="text-sm text-muted-foreground">{emptyText}</p> : null;

  return (
    <div className="py-3 text-sm">
      <p className="font-medium">Versões emitidas</p>
      <ul className="mt-2">
        {docs.map(doc => {
          const current = doc.status !== 'superseded';
          const outcome = query.data?.outcomes[doc.id];
          const issuance = issuanceLabel(doc);
          return (
            <li key={doc.id} className="space-y-2 border-b border-hairline py-3 last:border-b-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{DOCUMENT_TYPE_LABELS[doc.document_type] ?? 'Documento'} v{doc.document_version}{doc.training_mode ? ' · treino' : ''}</span>
                <Badge variant={current ? 'success' : 'secondary'}>{current ? 'Válida' : 'Substituída'}</Badge>
                {issuance && <Badge variant="secondary">{issuance}</Badge>}
              </div>
              <p className="text-xs text-muted-foreground">{dateTime(doc.created_at)} · {outcomeLabel(outcome)}</p>
              <p className="text-xs text-muted-foreground">Técnico no documento: <span className="font-medium text-foreground">{doc.technician?.trim() || 'não informado'}</span></p>
              {current && !doc.training_mode && currentTechnician && isOtherTechnician(currentTechnician, doc.technician) && (
                <p className="text-xs text-warning">O técnico da vistoria agora é {currentTechnician}. Gere uma nova versão para atualizar o documento.</p>
              )}
              {(current || openSuperseded) && (
                <div className="flex flex-wrap gap-2">
                  {doc.storage_path
                    ? <Button size="sm" variant="secondary" onClick={() => { setOpenError(null); void openPreservedPdf(doc.storage_path!).then(setOpenError); }}>Abrir PDF</Button>
                    : doc.id === fresh?.id && <Button asChild size="sm" variant="secondary"><SignedFileLink href={fresh.url}>Abrir PDF</SignedFileLink></Button>}
                  {rules.receipt && doc.status === 'available' && !outcome && !doc.training_mode && (
                    science?.id === doc.id ? <Button asChild size="sm"><a href={science.url} target="_blank" rel="noopener noreferrer">Abrir coleta com morador</a></Button>
                    : <Button size="sm" variant="secondary" disabled={requestingScience !== null} onClick={() => void prepareScience(doc.id)}>{requestingScience === doc.id ? 'Preparando…' : 'Coletar ciência'}</Button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {openError && <p className="mt-3 text-xs text-destructive" role="alert">{openError}</p>}
      {scienceError && <p className="mt-3 text-xs text-destructive" role="alert">{scienceError}</p>}
      <p className="mt-3 text-xs text-muted-foreground">
        {openSuperseded ? 'Documento emitido não muda. Cada geração cria outra versão.' : 'Só as versões válidas podem ser abertas; as substituídas ficam como registro.'}
      </p>
    </div>
  );
}
