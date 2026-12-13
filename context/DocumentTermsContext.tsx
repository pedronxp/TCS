/**
 * Carrega a configuração dos modelos logo após o login, para que ela já esteja
 * em cache quando o agente ficar sem rede em campo.
 */
import React, { createContext, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { useConnectivity } from './ConnectivityContext';
import {
  DEFAULT_DOCUMENT_TERMS,
  DocumentTermSettings,
  fetchDocumentTerms,
  readCachedDocumentTerms,
} from '../utils/documentTerms';

const DocumentTermsContext = createContext<DocumentTermSettings>(DEFAULT_DOCUMENT_TERMS);

export function DocumentTermsProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  const { isOnlineReal } = useConnectivity();
  const actorId = session?.user.id;
  const [snapshot, setSnapshot] = useState<{ actorId: string; terms: DocumentTermSettings } | null>(null);

  useEffect(() => {
    if (!actorId) return;
    let ativo = true;
    const aplicar = (terms: DocumentTermSettings) => { if (ativo) setSnapshot({ actorId, terms }); };
    void readCachedDocumentTerms(actorId)
      .then(aplicar)
      .then(() => (isOnlineReal ? fetchDocumentTerms(actorId).then(aplicar) : undefined));
    return () => { ativo = false; };
  }, [actorId, isOnlineReal]);

  const terms = snapshot && snapshot.actorId === actorId ? snapshot.terms : DEFAULT_DOCUMENT_TERMS;
  return <DocumentTermsContext.Provider value={terms}>{children}</DocumentTermsContext.Provider>;
}

export function useDocumentTerms() {
  return useContext(DocumentTermsContext);
}
