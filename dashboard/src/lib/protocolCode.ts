import { jsonArray, jsonObject, jsonString } from '@/lib/json';
import type { Json } from '@/types/supabase';

// Protocolo: TCS-<CÓDIGO>-<ANO>-<SEQUÊNCIA>. IND é das contas individuais.
export const PROTOCOL_CODE_PATTERN = /^(?!IND$)[A-Z]{3,5}$/;

export function sanitizeProtocolCode(value: string) {
  return value.normalize('NFD').replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 5);
}

/** Código ativo da organização na resposta de list_internal_protocol_series. */
export function activeProtocolCode(series: Json | undefined | null, organizationId: string | null | undefined) {
  if (!organizationId) return '';
  const row = (jsonArray(series ?? null) ?? [])
    .map((item) => jsonObject(item))
    .find((item) => item?.active === true && item.organization_id === organizationId);
  return jsonString(row?.code) || '';
}

export function protocolCodeError(message: string | undefined) {
  if (message?.includes('protocol_code_in_use')) return 'Este código já é de outra organização.';
  if (message?.includes('invalid_protocol_series_code')) return 'Use de 3 a 5 letras, sem acento (IND é reservado).';
  if (message?.includes('protocol_series_rotation_not_allowed')) return 'Só o proprietário pode trocar o código.';
  if (message?.includes('aal2_required')) return 'Confirme sua senha novamente.';
  return message || 'Não foi possível trocar o código.';
}
