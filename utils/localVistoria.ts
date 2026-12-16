/**
 * Local sem endereço (zona rural, estrada): rua, número e bairro ficam vazios e
 * a referência curta, escrita pelo agente, vai nas respostas. Nenhum texto é
 * inventado como rua.
 */
export const REFERENCIA_LOCAL_ID = 'vg_local_referencia';
export const MAX_REFERENCIA_LOCAL = 120;

/** Só este modelo aceita local sem endereço: os demais documentos supõem rua. */
export const FORMULARIO_SEM_ENDERECO = 'vistoria_geral_v1';

export function referenciaDoLocal(respostas: unknown): string {
  let objeto = respostas;
  if (typeof objeto === 'string') {
    try { objeto = JSON.parse(objeto); } catch { return ''; }
  }
  const valor = (objeto as Record<string, unknown> | null | undefined)?.[REFERENCIA_LOCAL_ID];
  return typeof valor === 'string' ? valor.trim() : '';
}

/** "Rua X, 10 - Bairro"; sem rua, a referência; sem nada, vazio. */
export function descreverEndereco(
  rua?: string | null,
  numero?: string | null,
  bairro?: string | null,
  referencia?: string | null,
  separador = ' - ',
): string {
  const via = [rua, numero].map(valor => String(valor ?? '').trim()).filter(Boolean).join(', ');
  const completo = [via, String(bairro ?? '').trim()].filter(Boolean).join(separador);
  return completo || String(referencia ?? '').trim();
}
