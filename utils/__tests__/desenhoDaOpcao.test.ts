import { ASSETS, flattenPerguntas } from '../formulariosAssets';
import { desenhoPorChave } from '../formularioSvgs';
import { desenhoDaOpcao } from '../desenhoDaOpcao';

const V3 = 'vistoria_deslizamento_v3';

it('o talude solapado mostra a inclinação negativa, não o talude vertical', () => {
  const op = { id: 'q2_f', svgKey: 'desl2_q2_e' };
  for (const variante of ['miniatura', 'detalhe'] as const) {
    expect(desenhoDaOpcao(V3, 'desl2_q2', op, variante)).toBe(desenhoPorChave('desl3_q2_negativa', variante));
    expect(desenhoDaOpcao(V3, 'desl2_q2', op, variante)).not.toBe(desenhoPorChave('desl2_q2_e', variante));
  }
});

it('nenhuma outra opção com svgKey troca de desenho', () => {
  const trocadas: string[] = [];
  for (const [codigo, form] of Object.entries(ASSETS)) {
    for (const pergunta of flattenPerguntas(form as any) as any[]) {
      for (const op of pergunta.opcoes || []) {
        const peloModelo = desenhoPorChave(op.svgKey);
        if (peloModelo && desenhoDaOpcao(codigo, pergunta.id, op) !== peloModelo) trocadas.push(`${codigo}:${pergunta.id}:${op.id}`);
      }
    }
  }
  expect(trocadas).toEqual([`${V3}:desl2_q2:q2_f`]);
});
