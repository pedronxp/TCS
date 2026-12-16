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

const CHAVE = 'tcs:vistorias_excluidas_v1';

// Carregado só aqui: quem importa este módulo nos testes não precisa do nativo.
const armazenamento = () => {
  const modulo = require('@react-native-async-storage/async-storage');
  return modulo.default ?? modulo;
};

async function excluidasGuardadas(): Promise<Set<string>> {
  try {
    const salvo = JSON.parse(await armazenamento().getItem(CHAVE) ?? '[]');
    return new Set(Array.isArray(salvo) ? salvo : []);
  } catch {
    return new Set();
  }
}

/** Pergunta ao servidor e guarda a resposta; sem resposta, vale a última guardada. */
async function excluidas(ids: string[]): Promise<Set<string>> {
  const guardadas = await excluidasGuardadas();
  try {
    const hidden = new Set<string>();
    for (let start = 0; start < ids.length; start += 500) {
      const { data, error } = await supabase.rpc('deleted_inspection_ids', { p_ids: ids.slice(start, start + 500) });
      if (error) return guardadas;
      for (const id of (data ?? []) as string[]) hidden.add(id);
    }
    // Restaurada: a resposta não a traz mais, então a marca sai.
    const antes = guardadas.size;
    let mudou = false;
    for (const id of ids) mudou = (hidden.has(id) ? !guardadas.has(id) && !!guardadas.add(id) : guardadas.delete(id)) || mudou;
    if (mudou || guardadas.size !== antes) await armazenamento().setItem(CHAVE, JSON.stringify([...guardadas])).catch(() => undefined);
    return hidden;
  } catch {
    return guardadas;
  }
}

/**
 * Tira da lista o que foi excluído no Console, também sem internet pela última
 * resposta do servidor. A cópia local continua no aparelho (nada é apagado), e
 * a que ainda não foi enviada segue na lista com o aviso.
 */
export async function hideDeletedInspections<T extends { id: string; sincronizado?: number; erro_sync?: string | null }>(
  items: T[],
  opcoes: { semConsultar?: boolean } = {},
): Promise<T[]> {
  if (!items.length) return items;
  // Primeira pintura da lista: só o que já está guardado, sem esperar a rede.
  const hidden = opcoes.semConsultar ? await excluidasGuardadas() : await excluidas(items.map(item => item.id));
  if (!items.some(item => hidden.has(item.id))) return items;
  return items.flatMap(item => {
    if (!hidden.has(item.id)) return [item];
    // Trabalho só deste aparelho não some sem explicação.
    return item.sincronizado === 0 ? [{ ...item, erro_sync: DELETED_INSPECTION_NOTICE }] : [];
  });
}
