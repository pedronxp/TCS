import { supabase } from '../utils/supabase';

export const DELETED_INSPECTION_NOTICE = 'Excluída no Console; a cópia deste aparelho foi preservada';

/** Falha na consulta não afirma nada: responde que não está excluída. */
export async function isDeletedInspection(id: string): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc('deleted_inspection_ids', { p_ids: [id] });
    return !error && ((data ?? []) as string[]).includes(id);
  } catch {
    return false;
  }
}

/**
 * Tira da lista o que foi excluído no Console. A cópia local continua no aparelho
 * (nada é apagado), e a que ainda não foi enviada segue na lista com o aviso; sem internet, ou sem a função no servidor, a lista segue igual.
 */
export async function hideDeletedInspections<T extends { id: string; sincronizado?: number; erro_sync?: string | null }>(items: T[]): Promise<T[]> {
  if (!items.length) return items;
  try {
    const hidden = new Set<string>();
    for (let start = 0; start < items.length; start += 500) {
      const { data, error } = await supabase.rpc('deleted_inspection_ids', { p_ids: items.slice(start, start + 500).map(item => item.id) });
      if (error) return items;
      for (const id of (data ?? []) as string[]) hidden.add(id);
    }
    if (!hidden.size) return items;
    return items.flatMap(item => {
      if (!hidden.has(item.id)) return [item];
      // Trabalho só deste aparelho não some sem explicação.
      return item.sincronizado === 0 ? [{ ...item, erro_sync: DELETED_INSPECTION_NOTICE }] : [];
    });
  } catch {
    return items;
  }
}
