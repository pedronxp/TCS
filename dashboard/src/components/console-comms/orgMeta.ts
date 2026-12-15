import { WHATSAPP_ENABLED } from '@/config/modules';
import type { OrgComunicadosResumo } from '@/lib/comunicados';

function plural(total: number, singular: string, pluralText: string) {
  return `${total} ${total === 1 ? singular : pluralText}`;
}

export function orgMeta(item: OrgComunicadosResumo) {
  const parts = [plural(item.comunicadosPublicados, 'publicado', 'publicados')];
  if (WHATSAPP_ENABLED) {
    parts.unshift(plural(item.comunidadesAtivas, 'comunidade', 'comunidades'));
    parts.push(plural(item.numerosVinculados, 'número vinculado', 'números vinculados'));
  }
  if (item.enviosPendentes > 0) parts.push(`${item.enviosPendentes} na fila`);
  if (item.enviosFalhas > 0) parts.push(plural(item.enviosFalhas, 'falha', 'falhas'));
  return parts.join(' · ');
}
