import {
  calcularRiscoFormulario,
  calcularRiscoPonderadoElemento,
  REGRA_RISCO_PROPORCIONAL_0_10_V1,
  type PerguntaRiscoCalculo,
} from '../riscoUtils';
import { ASSETS, flattenPerguntas } from '../formulariosAssets';

function pergunta(id: string, pesos: number[]): PerguntaRiscoCalculo {
  return { id, tipo: 'cards', opcoes: pesos.map(peso => ({ id: `p${peso}`, pesoRisco: peso })) };
}

// Modelo como o editor do app cria: pesos de 0 a 100, sem faixas.
const editor = [1, 2, 3, 4].map(n => pergunta(`q${n}`, [0, 5, 25]));
const responder = (opcoes: string[]) => Object.fromEntries(opcoes.map((opcao, i) => [`q${i + 1}`, opcao]));

describe('B1 - modelo personalizado com pesos acima de 10', () => {
  it.each([
    [['p0', 'p0', 'p0', 'p0'], 0, 'r1'],
    [['p5', 'p5', 'p5', 'p5'], 2, 'r1'],
    [['p25', 'p0', 'p0', 'p0'], 2.5, 'r2'],
    [['p25', 'p25', 'p0', 'p0'], 5, 'r3'],
    [['p25', 'p25', 'p25', 'p0'], 7.5, 'r4'],
    [['p25', 'p25', 'p25', 'p25'], 10, 'r4'],
  ])('proporciona %j sem truncar em 10', (opcoes, pontuacao, nivel) => {
    const calculo = calcularRiscoFormulario({ perguntas: editor, respostas: responder(opcoes) });
    expect(calculo.pontuacaoTotal).toBe(pontuacao);
    expect(calculo.nivelRisco).toBe(nivel);
    expect(calculo.versaoRegra).toBe(REGRA_RISCO_PROPORCIONAL_0_10_V1);
    expect(calculo.pontuacaoMaximaPossivel).toBe(100);
  });

  it('classifica por faixas em pontos brutos quando o modelo as define', () => {
    const limites = [{ max: 24, nivel: 'r1' }, { max: 49, nivel: 'r2' }, { max: 74, nivel: 'r3' }, { max: 9999, nivel: 'r4' }];
    const calculo = calcularRiscoFormulario({ perguntas: editor, respostas: responder(['p25', 'p25', 'p0', 'p0']), limites });
    expect(calculo.nivelRisco).toBe('r3');
    expect(calculo.pontuacaoTotal).toBe(5);
  });

  it('respeita faixas escritas na escala 0-10', () => {
    const limites = [{ max: 6, nivel: 'r1' }, { max: 10, nivel: 'r4' }];
    const calculo = calcularRiscoFormulario({ perguntas: editor, respostas: responder(['p25', 'p25', 'p0', 'p0']), limites });
    expect(calculo.pontuacaoTotal).toBe(5);
    expect(calculo.nivelRisco).toBe('r1');
  });

  it('não muda nenhum modelo nativo que já cabe em 0-10', () => {
    for (const id of ['inspecao_bueiro_drenagem_v1', 'inspecao_ponte_passarela_v1', 'risco_estrutural_novo_v2',
      'risco_incendio_vegetacao_v1', 'risco_inundacao_v1', 'vistoria_deslizamento_v3', 'avaliacao_arvore_cbmmg_v1']) {
      const perguntas = flattenPerguntas(ASSETS[id]);
      const piores = Object.fromEntries(perguntas
        .filter(p => !p.auxiliarCalculo && p.opcoes.length)
        .map(p => [p.id, [...p.opcoes].sort((a, b) => b.pesoRisco - a.pesoRisco)[0].id]));
      const calculo = calcularRiscoFormulario({
        perguntas, respostas: piores, formularioId: id, limites: ASSETS[id].classificacao.limites,
      });
      expect(calculo.versaoRegra).not.toBe(REGRA_RISCO_PROPORCIONAL_0_10_V1);
      const soma = calculo.itens.reduce((total, item) => total + item.pesoRisco, 0);
      expect(calculo.pontuacaoTotal).toBe(Math.min(10, Math.round(soma * 10) / 10));
    }
  });

  it('mantém o nível do deslizamento v2 (faixas brutas 1/3/5) como antes', () => {
    const perguntas = [pergunta('q1', [0, 4]), pergunta('q2', [0, 20])];
    const limites = ASSETS.vistoria_deslizamento_v2.classificacao.limites;
    const calculo = calcularRiscoFormulario({ perguntas, respostas: { q1: 'p4', q2: 'p0' }, limites });
    expect(calculo.pontuacaoTotal).toBe(4);
    expect(calculo.nivelRisco).toBe('r3');
  });
});

describe('B3 - modelo publicado com UUID', () => {
  it('mantém o resultado metodológico pelo código de sistema', () => {
    const perguntas = flattenPerguntas(ASSETS.avaliacao_arvore_cbmmg_v1);
    const calculo = calcularRiscoFormulario({
      perguntas, respostas: {}, formularioId: 'b4a1-uuid', formularioSystemCode: 'avaliacao_arvore_cbmmg_v1',
    });
    expect(calculo.resultadoCodigo).toBeTruthy();
    expect(calculo.resultadoLabel).toBeTruthy();
  });
});

describe('B4 - cálculo ponderado por elemento', () => {
  it('distingue R3 de R4 na escala 0-10', () => {
    const r3 = calcularRiscoPonderadoElemento([12]);
    const r4 = calcularRiscoPonderadoElemento([18]);
    expect(r3.nivel).toBe('r3');
    expect(r3.pontuacao).toBeGreaterThanOrEqual(4);
    expect(r3.pontuacao).toBeLessThanOrEqual(6.9);
    expect(r4.nivel).toBe('r4');
    expect(r4.pontuacao).toBeGreaterThanOrEqual(7);
    expect(calcularRiscoPonderadoElemento([])).toEqual({ nivel: 'r1', pontuacao: 0 });
  });
});
