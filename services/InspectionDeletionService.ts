import { supabase } from '../utils/supabase';

const MENSAGENS: Record<string, string> = {
  inspection_trash_forbidden: 'Sua conta não pode excluir vistorias.',
  reason_required: 'Informe um motivo de 5 a 500 caracteres.',
  inspection_not_found: 'Vistoria não encontrada. Atualize a lista.',
};

export interface ResultadoExclusao {
  excluidas: string[];
  /** Falta confirmar a senha; as que sobraram continuam selecionadas. */
  pedirSenha: boolean;
  erro: string | null;
}

/**
 * Manda para a lixeira, a mesma do site: a vistoria sai das listas, do mapa e das
 * contagens, e pode ser restaurada. Para na primeira falha e diz quais já foram.
 */
export async function excluirVistorias(ids: string[], motivo: string): Promise<ResultadoExclusao> {
  const excluidas: string[] = [];
  for (const id of ids) {
    let mensagem: string | null = null;
    try {
      const { error } = await supabase.rpc('trash_inspection', { p_inspection_id: id, p_reason: motivo.trim() });
      if (error) mensagem = error.message || 'erro';
    } catch {
      mensagem = 'sem_conexao';
    }
    if (mensagem === null) { excluidas.push(id); continue; }
    if (mensagem.includes('aal2_required')) return { excluidas, pedirSenha: true, erro: 'Confirme sua senha para continuar.' };
    const chave = Object.keys(MENSAGENS).find(item => mensagem.includes(item));
    return { excluidas, pedirSenha: false, erro: chave ? MENSAGENS[chave] : 'Não foi possível excluir. Confira a conexão e tente novamente.' };
  }
  return { excluidas, pedirSenha: false, erro: null };
}
