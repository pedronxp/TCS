/** Modelos propostos: cálculo pronto, mas fora da lista do app até a validação técnica. */
import { readFileSync } from 'fs';
import { join } from 'path';
import { ASSETS, flattenPerguntas } from '../formulariosAssets';
import { calcularRiscoFormulario, resolverApresentacaoRisco } from '../riscoUtils';

const PROPOSTOS = ['destelhamento_vendaval_v1', 'muro_contencao_v1', 'queda_blocos_v1', 'edificacao_pos_incendio_v1', 'abrigo_temporario_v1'];
const PISOS: Record<string, number> = {
  destelhamento_vendaval_v1: 2, muro_contencao_v1: 1, queda_blocos_v1: 1, edificacao_pos_incendio_v1: 3, abrigo_temporario_v1: 2,
};

const calcular = (id: string, respostas: Record<string, string>) => calcularRiscoFormulario({
  perguntas: flattenPerguntas(ASSETS[id]), respostas, limites: ASSETS[id].classificacao.limites, formularioId: id, formularioVersao: 1,
});
const pontuaveis = (id: string) => flattenPerguntas(ASSETS[id]).filter(p => p.tipo === 'cards');

describe.each(PROPOSTOS)('%s', (id) => {
  it('continua fora da lista do app enquanto aguarda validação', () => {
    expect(ASSETS[id].aguardandoValidacaoTecnica).toBe(true);
    expect(ASSETS[id].ativo).toBe(false);
    const selecao = readFileSync(join(__dirname, '../../app/(panel)/inspecoes/selecao-formulario.tsx'), 'utf8');
    expect(selecao).not.toContain(id);
  });

  it('soma 10 nas piores respostas e 0 nas melhores', () => {
    const perguntas = pontuaveis(id);
    expect(perguntas).toHaveLength(10);
    expect(new Set(flattenPerguntas(ASSETS[id]).map(p => p.id)).size).toBe(flattenPerguntas(ASSETS[id]).length);
    const piores = calcular(id, Object.fromEntries(perguntas.map(p => [p.id, p.opcoes[3].id])));
    expect([piores.somaBruta, piores.nivelRisco]).toEqual([10, 'r4']);
    const melhores = calcular(id, Object.fromEntries(perguntas.map(p => [p.id, p.opcoes[0].id])));
    expect([melhores.pontuacaoTotal, melhores.nivelRisco]).toEqual([0, 'r1']);
  });

  it('cada resposta crítica leva sozinha a R4, com a justificativa no registro', () => {
    const criticas = pontuaveis(id).flatMap(p => p.opcoes.filter(o => o.nivelMinimo).map(o => ({ p, o })));
    expect(criticas).toHaveLength(PISOS[id]);
    for (const { p, o } of criticas) {
      const calculo = calcular(id, { [p.id]: o.id, [`${p.id}__observacao_risco`]: 'Evidência de teste' });
      expect(calculo.pontuacaoBase).toBeLessThan(7);
      expect(calculo.pontuacaoTotal).toBe(7);
      expect(calculo.nivelRisco).toBe('r4');
      expect(calculo.regrasCondicionais).toEqual([expect.objectContaining({ nivelMinimo: 'r4', resposta: o.texto, justificativa: 'Evidência de teste' })]);
    }
  });

  it('a pergunta condicional aponta para respostas que existem', () => {
    const perguntas = flattenPerguntas(ASSETS[id]);
    const condicionais = perguntas.filter(p => p.mostrarQuando);
    expect(condicionais.length).toBeGreaterThan(0);
    for (const c of condicionais) {
      const ids = perguntas.find(p => p.id === c.mostrarQuando!.perguntaId)!.opcoes.map(o => o.id);
      expect(ids).toEqual(expect.arrayContaining(c.mostrarQuando!.respostaIds!));
    }
  });
});

it('piso desconhecido ou menor que a nota não altera o resultado', () => {
  const perguntas = [{ id: 'q', tipo: 'cards', opcoes: [{ id: 'a', pesoRisco: 1, nivelMinimo: 'critico' }, { id: 'b', pesoRisco: 8, nivelMinimo: 'r2' }] }];
  expect(calcularRiscoFormulario({ perguntas, respostas: { q: 'a' } }).nivelRisco).toBe('r1');
  expect(calcularRiscoFormulario({ perguntas, respostas: { q: 'b' } })).toMatchObject({ nivelRisco: 'r4', pontuacaoTotal: 8 });
});

it('o abrigo usa os rótulos próprios', () => {
  const rotulo = (pontuacao: number) => resolverApresentacaoRisco({ formularioId: 'abrigo_temporario_v1', pontuacao }).label;
  expect([2, 3.9, 6.9, 7].map(rotulo)).toEqual(['Apto', 'Apto com ajustes', 'Apto só em emergência', 'Não usar']);
});
