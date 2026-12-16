import { desenhoPorChave, svgDaOpcao, type VarianteDesenho } from './formularioSvgs';

/**
 * Desenho de uma opção do wizard: o mapa específico (formulário:pergunta:opção)
 * vale antes do svgKey do modelo, para corrigir um desenho sem mudar a versão do
 * modelo; sem mapa específico, vale o svgKey.
 */
export function desenhoDaOpcao(
  codigo: string,
  perguntaId: string,
  op: { id: string; svgKey?: string | null },
  variante: VarianteDesenho = 'miniatura',
): string | undefined {
  return svgDaOpcao(codigo, perguntaId, op.id, variante) ?? desenhoPorChave(op.svgKey, variante);
}
