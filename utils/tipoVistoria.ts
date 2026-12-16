/**
 * Tipo da vistoria para o mapa. `formularioId` guarda ora o código do sistema,
 * ora o UUID da tabela `formularios`: o código vem de `formularios.codigoSistema`
 * (ou do cache local), e a versão é ignorada.
 */
import simbolos from '../constants/simbolosVistoria.json';
import { FORMULARIO_AVALIACAO_ARVORE_CBMMG_V1 } from './riscoUtils';
import { getFormularioCacheById } from './database';
import { lerCodigoSistemaCache } from './formularioCache';
import { supabase } from './supabase';

export type TipoVistoria =
  | 'vistoria_deslizamento' | 'risco_estrutural_novo' | 'avaliacao_arvore_cbmmg' | 'risco_inundacao'
  | 'risco_incendio_vegetacao' | 'inspecao_ponte_passarela' | 'inspecao_bueiro_drenagem' | 'vistoria_geral' | 'generico';

export const TIPO_ARVORE: TipoVistoria = 'avaliacao_arvore_cbmmg';

export const TITULO_TIPO = (tipo: TipoVistoria | 'agendamento'): string => simbolos[tipo].titulo;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function tipoDoCodigo(codigo: string | null | undefined): TipoVistoria {
  const base = String(codigo ?? '').replace(/_v\d+$/, '');
  return base !== 'agendamento' && !base.startsWith('_') && Object.prototype.hasOwnProperty.call(simbolos, base)
    ? base as TipoVistoria
    : 'generico';
}

/** A árvore tem rótulo de risco próprio em qualquer versão do formulário. */
export function codigoParaRisco(formularioId: string | null | undefined): string | null | undefined {
  return tipoDoCodigo(formularioId) === TIPO_ARVORE ? FORMULARIO_AVALIACAO_ARVORE_CBMMG_V1 : formularioId;
}

function codigoNoCache(id: string): string | null {
  try {
    return lerCodigoSistemaCache(getFormularioCacheById(id)?.classificacao_json);
  } catch {
    return null;
  }
}

/** UUID → código, para os ids que precisarem. Sem rede, só o que está no cache. */
export async function resolverCodigosDeFormulario(
  ids: Array<string | null | undefined>,
  online: boolean,
): Promise<Record<string, string>> {
  const uuids = [...new Set(ids.filter((id): id is string => !!id && UUID.test(id)))];
  const codigos: Record<string, string> = {};
  if (online && uuids.length) {
    try {
      const { data, error } = await supabase.from('formularios').select('id, codigoSistema').in('id', uuids);
      for (const linha of (error ? [] : data ?? []) as Array<{ id: string; codigoSistema: string | null }>) {
        if (linha.codigoSistema) codigos[linha.id] = linha.codigoSistema;
      }
    } catch {
      // segue com o cache
    }
  }
  for (const id of uuids) {
    const codigo = codigos[id] ?? codigoNoCache(id);
    if (codigo) codigos[id] = codigo;
  }
  return codigos;
}
