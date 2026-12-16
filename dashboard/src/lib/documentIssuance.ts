/**
 * Preliminar ou Final de uma versão guardada. A final é a que diz "final" em
 * qualquer um dos dois registros (mesma regra da substituição no servidor);
 * documento antigo sem nenhum deles fica sem rótulo, para não afirmar o que não se sabe.
 */
export const ISSUANCE_COLUMNS = 'issuance_status, payload_status:content_snapshot->payload->>documentStatus';

export type IssuanceRow = { issuance_status?: string | null; payload_status?: string | null };

export function issuanceLabel(row: IssuanceRow): 'Preliminar' | 'Final' | null {
  const values = [row.issuance_status, row.payload_status];
  if (values.includes('final')) return 'Final';
  return values.includes('preliminary') ? 'Preliminar' : null;
}
