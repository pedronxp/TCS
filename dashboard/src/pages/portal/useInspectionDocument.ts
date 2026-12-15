import { useState } from 'react';
import { supabase } from '@/lib/supabase';

export interface AuthorizedDocument {
  inspectionId: string;
  mode: 'view' | 'download';
  url: string;
}

/**
 * Autoriza o laudo de uma vistoria por link temporário e auditável
 * (função `portal-inspection-document`). Usado no detalhe e em Documentos.
 */
export function useInspectionDocument() {
  const [documentError, setDocumentError] = useState<string | null>(null);
  const [documentMode, setDocumentMode] = useState<'view' | 'download' | null>(null);
  const [authorizedDocument, setAuthorizedDocument] = useState<AuthorizedDocument | null>(null);

  async function openDocument(inspectionId: string | undefined, mode: 'view' | 'download') {
    if (!inspectionId || documentMode) return;
    setDocumentError(null);
    setAuthorizedDocument(null);
    setDocumentMode(mode);
    try {
      const { data, error } = await supabase.functions.invoke('portal-inspection-document', {
        body: { inspection_id: inspectionId, mode },
      });
      const signedUrl = secureSignedUrl(data, mode);
      if (error || !signedUrl) throw new Error('document_not_authorized');
      setAuthorizedDocument({ inspectionId, mode, url: signedUrl });
    } catch {
      setDocumentError('Não foi possível autorizar o documento. Tente novamente.');
    } finally {
      setDocumentMode(null);
    }
  }

  function reset() {
    setDocumentError(null);
    setAuthorizedDocument(null);
  }

  return { documentError, documentMode, authorizedDocument, openDocument, reset };
}

function secureSignedUrl(value: unknown, expectedMode: 'view' | 'download') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const response = value as Record<string, unknown>;
  const candidate = response.signed_url;
  if (response.ok !== true || response.disposition !== expectedMode || typeof candidate !== 'string') return null;
  try {
    const url = new URL(candidate);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}
