// Avisos do sistema (get_my_inbox) na tela de Avisos do app.

export interface InboxRow {
  id?: string;
  module_key?: string;
  severity?: string;
  title?: string;
  body?: string;
  created_at?: string;
  read_at?: string | null;
  event_type?: string;
  entity_type?: string | null;
  entity_id?: string | null;
  payload?: Record<string, unknown> | null;
}

export interface DestinoAviso {
  tipo: 'vistoria' | 'chamado';
  id: string;
}

/** Cobrança está desativada: avisos de cobrança não aparecem nem contam no selo. */
export function ehAvisoDeCobranca(item: Pick<InboxRow, 'module_key' | 'event_type'>): boolean {
  return item.module_key === 'billing' || String(item.event_type ?? '').startsWith('billing.');
}

function textoOuNulo(valor: unknown): string | null {
  if (typeof valor === 'number') return String(valor);
  return typeof valor === 'string' && valor.trim() ? valor : null;
}

/** Vistoria (revisão de qualidade) ou chamado (suporte), pelo id que vem no próprio aviso. */
export function destinoDoAviso(item: InboxRow): DestinoAviso | null {
  const payload = item.payload ?? {};
  const chamado = textoOuNulo(payload.ticket_id) ?? (item.entity_type === 'support_ticket' ? textoOuNulo(item.entity_id) : null);
  if (item.module_key === 'support' && chamado) return { tipo: 'chamado', id: chamado };
  const vistoria = textoOuNulo(payload.vistoria_id);
  if (vistoria) return { tipo: 'vistoria', id: vistoria };
  if (chamado) return { tipo: 'chamado', id: chamado };
  return null;
}
