import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

export const MODELO_DESATIVADO = 'Este modelo foi desativado pela administração. Documentos já gerados continuam disponíveis.';

const padrao = { report: true, term: true, receipt: true, requireCpf: false };

export function parseDocumentTermRules(rows: unknown) {
  const list = (Array.isArray(rows) ? rows : []) as { term_key?: unknown; enabled?: unknown; require_cpf?: unknown }[];
  const row = (key: string) => list.find((item) => item?.term_key === key);
  return {
    report: row('inspection_report')?.enabled !== false,
    term: row('interdiction_term')?.enabled !== false,
    receipt: row('acknowledgement_receipt')?.enabled !== false,
    requireCpf: row('interdiction_term')?.require_cpf === true,
  };
}

/** Regras dos modelos definidas em "Modelos de termos". Sem a função no banco vale o padrão: ligados e sem CPF. */
export function useDocumentTerms() {
  const query = useQuery({
    queryKey: ['document-terms', 'rules'],
    retry: false,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as (name: string) => PromiseLike<{ data: unknown; error: unknown }>)('get_document_term_settings');
      return error ? padrao : parseDocumentTermRules(data);
    },
  });
  return { rules: query.data ?? padrao, loading: query.isLoading };
}
