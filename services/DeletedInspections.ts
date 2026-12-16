import { supabase } from '../utils/supabase';

/**
 * Tira da lista o que foi excluído no Console. A cópia local continua no aparelho
 * (nada é apagado); sem internet, ou sem a função no servidor, a lista segue igual.
 */
export async function hideDeletedInspections<T extends { id: string }>(items: T[]): Promise<T[]> {
  if (!items.length) return items;
  try {
    const hidden = new Set<string>();
    for (let start = 0; start < items.length; start += 500) {
      const { data, error } = await supabase.rpc('deleted_inspection_ids', { p_ids: items.slice(start, start + 500).map(item => item.id) });
      if (error) return items;
      for (const id of (data ?? []) as string[]) hidden.add(id);
    }
    return hidden.size ? items.filter(item => !hidden.has(item.id)) : items;
  } catch {
    return items;
  }
}
