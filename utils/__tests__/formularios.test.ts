/**
 * Auditoria dos JSONs built-in ativos.
 * Garante que os formularios publicados no app usam a escala padronizada 0-10.
 */

import {
  filtrarPerguntasVisiveis,
  filtrarRespostasPorPerguntas,
  flattenPerguntas,
  ASSETS,
  getObservacaoCondicionalRiscoConfig,
  getObservacaoCondicionalRiscoKey,
  opcaoAcionaObservacaoCondicionalRisco,
  opcaoRequerJustificativaTecnica,
} from '../formulariosAssets';
import { calcularRiscoFormulario } from '../riscoUtils';

const riscoEstrutural = require('../../assets/formularios/risco_estrutural_novo_v2.json');
const vistoriaDeslizamento = require('../../assets/formularios/vistoria_deslizamento_v3.json');
const riscoInundacao = require('../../assets/formularios/risco_inundacao_v1.json');
const riscoIncendioVegetacao = require('../../assets/formularios/risco_incendio_vegetacao_v1.json');
const inspecaoPontePassarela = require('../../assets/formularios/inspecao_ponte_passarela_v1.json');
const inspecaoBueiroDrenagem = require('../../assets/formularios/inspecao_bueiro_drenagem_v1.json');

const FORMULARIOS_ATIVOS = [riscoEstrutural, vistoriaDeslizamento];
const TIPO_CALCULO_VALIDOS = ['soma_total', 'ponderada_max_elemento'];
const NIVEL_VALIDOS_LIMITES = ['r1', 'r2', 'r3', 'r4'];
const NOVOS_FORMULARIOS = [riscoInundacao, riscoIncendioVegetacao, inspecaoPontePassarela, inspecaoBueiroDrenagem];

function perguntasPontuaveis(form: any) {
  return form.fases.flatMap((fase: any) =>
    (fase.perguntas || []).filter((p: any) => ['cards', 'multipla_escolha'].includes(p.tipo) && !p.auxiliarCalculo),
  );
}

function maxTotal(form: any) {
  return perguntasPontuaveis(form).reduce((acc: number, p: any) => {
    const maxPergunta = Math.max(...(p.opcoes || []).map((o: any) => Number(o.pesoRisco || 0)));
    return acc + maxPergunta;
  }, 0);
}

function respostasComPesos(form: any, pesos: number[]): Record<string, string> {
  const perguntas = perguntasPontuaveis(form);
  return Object.fromEntries(perguntas.map((pergunta: any, index: number) => {
    const peso = pesos[index] ?? 0;
    const opcao = pergunta.opcoes.find((item: any) => Number(item.pesoRisco) === peso);
    if (!opcao) throw new Error(`Peso ${peso} indisponível em ${form.id}/${pergunta.id}`);
    return [pergunta.id, opcao.id];
  }));
}

describe('JSONs built-in ativos - estrutura base', () => {
  FORMULARIOS_ATIVOS.forEach(f => {
    it(`${f.id} tem id, versao, fases e tipoCalculo`, () => {
      expect(f.id).toBeTruthy();
      expect(f.versao).toBeGreaterThanOrEqual(2);
      expect(Array.isArray(f.fases)).toBe(true);
      expect(f.fases.length).toBeGreaterThan(0);
      expect(TIPO_CALCULO_VALIDOS).toContain(f.tipoCalculo);
    });
  });
});

describe('novos formulários operacionais - integração', () => {
  NOVOS_FORMULARIOS.forEach(f => {
    it(`${f.id} está registrado no catálogo e pronto para o wizard`, () => {
      expect(ASSETS[f.id]).toBeTruthy();
      expect(f.ativo).toBe(true);
      expect(f.versao).toBe(1);
      expect(f.tipoCalculo).toBe('soma_total');
      expect(f.fases.length).toBeGreaterThanOrEqual(3);
    });

    it(`${f.id} possui dez itens pontuáveis na escala 0-10`, () => {
      const pontuaveis = perguntasPontuaveis(f);
      expect(pontuaveis).toHaveLength(10);
      expect(maxTotal(f)).toBeCloseTo(10, 5);
      expect(f.classificacao.limites.map((l: any) => l.nivel)).toEqual(NIVEL_VALIDOS_LIMITES);
      expect(f.classificacao.limites.map((l: any) => l.max)).toEqual([2.0, 3.9, 6.9, 10.0]);
    });

    it(`${f.id} possui fotos, texto auxiliar e condições de campo`, () => {
      const perguntas = flattenPerguntas(f);
      expect(perguntas.some(p => p.tipo === 'foto')).toBe(true);
      expect(perguntas.some(p => p.tipo === 'texto')).toBe(true);
      expect(perguntas.some(p => p.mostrarQuando)).toBe(true);
      for (const p of perguntasPontuaveis(f)) {
        for (const opcao of p.opcoes || []) {
          expect(typeof opcao.pesoRisco).toBe('number');
          expect(opcao.pesoRisco).toBeGreaterThanOrEqual(0);
          expect(opcao.pesoRisco).toBeLessThanOrEqual(1);
        }
      }
    });
  });
});

describe('novos formulários operacionais - limites de cálculo', () => {
  const cenarios = [
    { nome: 'R1 no limite de 2 pontos', pesos: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0], pontuacao: 2, nivel: 'r1' },
    { nome: 'entrada de R2 em 2,1 pontos', pesos: [0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0, 0, 0], pontuacao: 2.1, nivel: 'r2' },
    { nome: 'entrada de R3 em 4 pontos', pesos: [1, 1, 1, 1, 0, 0, 0, 0, 0, 0], pontuacao: 4, nivel: 'r3' },
    { nome: 'R3 no limite de 6,9 pontos', pesos: [1, 1, 1, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.3], pontuacao: 6.9, nivel: 'r3' },
    { nome: 'entrada de R4 em 7 pontos', pesos: [1, 1, 1, 1, 1, 1, 1, 0, 0, 0], pontuacao: 7, nivel: 'r4' },
  ];

  NOVOS_FORMULARIOS.forEach(formulario => {
    it.each(cenarios)(`${formulario.id} classifica corretamente $nome`, ({ pesos, pontuacao, nivel }) => {
      const calculo = calcularRiscoFormulario({
        perguntas: flattenPerguntas(formulario),
        respostas: respostasComPesos(formulario, pesos),
        limites: formulario.classificacao.limites,
        formularioId: formulario.id,
        formularioVersao: formulario.versao,
        tipoCalculo: formulario.tipoCalculo,
      });

      expect(calculo.pontuacaoTotal).toBe(pontuacao);
      expect(calculo.nivelRisco).toBe(nivel);
    });
  });
});

describe('JSONs built-in ativos - escala 0-10', () => {
  FORMULARIOS_ATIVOS.forEach(f => {
    it(`${f.id} tem quantidade esperada de perguntas pontuaveis e maximo 10`, () => {
      expect(perguntasPontuaveis(f)).toHaveLength(f.id === 'risco_estrutural_novo_v2' ? 11 : 10);
      expect(maxTotal(f)).toBeCloseTo(10, 5);
    });

    it(`${f.id} usa limites R1/R2/R3/R4 padronizados`, () => {
      const limites = f.classificacao.limites;
      expect(limites.map((l: any) => l.nivel)).toEqual(NIVEL_VALIDOS_LIMITES);
      expect(limites.map((l: any) => l.max)).toEqual([2.0, 3.9, 6.9, 10.0]);
    });

    it(`${f.id} todas opcoes tem pesoRisco numerico entre 0 e 1`, () => {
      for (const p of perguntasPontuaveis(f)) {
        for (const opcao of p.opcoes || []) {
          expect(typeof opcao.pesoRisco).toBe('number');
          expect(opcao.pesoRisco).toBeGreaterThanOrEqual(0);
          expect(opcao.pesoRisco).toBeLessThanOrEqual(1);
        }
      }
    });

    it(`${f.id} mantem pesos numericos por pergunta`, () => {
      for (const p of perguntasPontuaveis(f)) {
        const maxPergunta = Math.max(...(p.opcoes || []).map((o: any) => Number(o.pesoRisco || 0)));
        expect(maxPergunta).toBeGreaterThanOrEqual(0);
      }
    });
  });
});

describe('risco_estrutural_novo_v2 - laje e Inexistente classificado', () => {
  it('separa laje da estrutura e insere a pergunta logo apos pilares e vigas', () => {
    const perguntas = perguntasPontuaveis(riscoEstrutural);
    const estruturaIdx = perguntas.findIndex((p: any) => p.id === 'est_q2');
    const laje = perguntas[estruturaIdx + 1];

    expect(perguntas[estruturaIdx].texto).toBe('Estrutura (pilares e vigas)');
    expect(perguntas[estruturaIdx].texto).not.toMatch(/laje/i);
    expect(laje.id).toBe('est_q2_laje');
    expect(laje.texto).toBe('Laje');
    expect(laje.opcoes.map((o: any) => o.texto)).toEqual(['Bom', 'Ruim', 'Péssimo']);
  });

  it('mantem Inexistente somente em fundacao, pilares/vigas e cobertura sem justificativa obrigatoria direta', () => {
    const perguntas = flattenPerguntas(riscoEstrutural);
    const comInexistente = perguntas
      .filter(p => p.opcoes.some(o => o.id === 'inexistente' || o.texto === 'Inexistente'))
      .map(p => p.id);
    const fundacao = perguntas.find(p => p.id === 'est_q1')!;
    const estrutura = perguntas.find(p => p.id === 'est_q2')!;
    const laje = perguntas.find(p => p.id === 'est_q2_laje')!;

    expect(comInexistente).toEqual(['est_q1', 'est_q2', 'est_q4']);
    expect(fundacao.opcoes.find(o => o.id === 'inexistente')?.pesoRisco).toBe(0);
    expect(estrutura.opcoes.find(o => o.id === 'inexistente')?.pesoRisco).toBe(0);
    expect(opcaoRequerJustificativaTecnica(fundacao, 'inexistente')).toBe(false);
    expect(opcaoRequerJustificativaTecnica(estrutura, 'inexistente')).toBe(false);
    expect(laje.opcoes.some(o => o.id === 'inexistente')).toBe(false);
  });

  it('Cobertura / Telhado aceita Inexistente com classificacao e explicacao condicionais', () => {
    const perguntas = flattenPerguntas(riscoEstrutural);
    const cobertura = perguntas.find(p => p.id === 'est_q4')!;
    expect(cobertura.opcoes.find(o => o.id === 'inexistente')?.pesoRisco).toBe(0);
    expect(opcaoRequerJustificativaTecnica(cobertura, 'inexistente')).toBe(false);
    const classificacao = perguntas.find(p => p.id === 'est_q4_inexistente_classificacao_risco')!;
    expect(classificacao.opcoes.map(o => o.id)).toEqual(['baixo', 'medio', 'alto', 'critico']);
    expect(classificacao.mostrarQuando).toEqual({ perguntaId: 'est_q4', respostaIds: ['inexistente'] });
    const visiveis = filtrarPerguntasVisiveis(perguntas, { est_q4: 'inexistente' }).map(p => p.id);
    expect(visiveis).toContain('est_q4_inexistente_classificacao_risco');
    expect(visiveis).toContain('est_q4_inexistente_explicacao');
    const ocultas = filtrarPerguntasVisiveis(perguntas, { est_q4: 'q4_a' }).map(p => p.id);
    expect(ocultas).not.toContain('est_q4_inexistente_classificacao_risco');
  });

  it('exibe classificacao de risco e explicacao opcional para Inexistente', () => {
    const perguntas = flattenPerguntas(riscoEstrutural);
    const fundacaoClassificacao = perguntas.find(p => p.id === 'est_q1_inexistente_classificacao_risco')!;
    const fundacaoExplicacao = perguntas.find(p => p.id === 'est_q1_inexistente_explicacao')!;
    const estruturaClassificacao = perguntas.find(p => p.id === 'est_q2_inexistente_classificacao_risco')!;
    const estruturaExplicacao = perguntas.find(p => p.id === 'est_q2_inexistente_explicacao')!;

    for (const classificacao of [fundacaoClassificacao, estruturaClassificacao]) {
      expect(classificacao.tipo).toBe('multipla_escolha');
      expect(classificacao.obrigatoria).toBe(true);
      expect(classificacao.auxiliarCalculo).toBe(true);
      expect(classificacao.opcoes.map(o => o.id)).toEqual(['baixo', 'medio', 'alto', 'critico']);
    }

    expect(fundacaoClassificacao.mostrarQuando).toEqual({
      perguntaId: 'est_q1',
      respostaIds: ['inexistente'],
    });
    expect(estruturaClassificacao.mostrarQuando).toEqual({
      perguntaId: 'est_q2',
      respostaIds: ['inexistente'],
    });

    for (const explicacao of [fundacaoExplicacao, estruturaExplicacao]) {
      expect(explicacao.tipo).toBe('texto');
      expect(explicacao.obrigatoria).toBe(false);
      expect(explicacao.auxiliarCalculo).toBe(true);
    }
  });

  it('mostra e preserva respostas auxiliares somente quando Inexistente esta selecionado', () => {
    const perguntas = flattenPerguntas(riscoEstrutural);

    const visiveisComFundacaoInexistente = filtrarPerguntasVisiveis(perguntas, { est_q1: 'inexistente' });
    expect(visiveisComFundacaoInexistente.some(p => p.id === 'est_q1_inexistente_classificacao_risco')).toBe(true);
    expect(visiveisComFundacaoInexistente.some(p => p.id === 'est_q1_inexistente_explicacao')).toBe(true);

    const visiveisComFundacaoBoa = filtrarPerguntasVisiveis(perguntas, { est_q1: 'q1_a' });
    expect(visiveisComFundacaoBoa.some(p => p.id === 'est_q1_inexistente_classificacao_risco')).toBe(false);
    expect(visiveisComFundacaoBoa.some(p => p.id === 'est_q1_inexistente_explicacao')).toBe(false);

    const respostasFiltradas = filtrarRespostasPorPerguntas(
      {
        est_q1: 'inexistente',
        est_q1_inexistente_classificacao_risco: 'alto',
        est_q1_inexistente_explicacao: 'Fundacao nao observada no trecho vistoriado.',
      },
      visiveisComFundacaoInexistente,
      'risco_estrutural_novo_v2',
    );

    expect(respostasFiltradas.est_q1_inexistente_classificacao_risco).toBe('alto');
    expect(respostasFiltradas.est_q1_inexistente_explicacao).toContain('Fundacao');
  });
});

describe('vistoria_deslizamento_v3 - ajustes tecnicos', () => {
  it('drenagem separa Inexistente de Sem drenagem', () => {
    const drenagem = vistoriaDeslizamento.fases[0].perguntas.find((p: any) => p.id === 'desl2_q3');
    expect(drenagem.opcoes.find((o: any) => o.id === 'inexistente').pesoRisco).toBe(0);
    expect(drenagem.opcoes.find((o: any) => o.id === 'q3_c').texto).toBe('Sem drenagem');
    expect(drenagem.opcoes.find((o: any) => o.id === 'q3_c').pesoRisco).toBe(1);
  });

  it('inclui inclinacao negativa apos a opcao vertical', () => {
    const inclinacao = vistoriaDeslizamento.fases[0].perguntas.find((p: any) => p.id === 'desl2_q2');
    const verticalIdx = inclinacao.opcoes.findIndex((o: any) => o.id === 'q2_e');
    const negativaIdx = inclinacao.opcoes.findIndex((o: any) => o.id === 'q2_f');

    expect(verticalIdx).toBeGreaterThan(-1);
    expect(negativaIdx).toBe(verticalIdx + 1);
    expect(inclinacao.opcoes[negativaIdx].texto).toBe('Inclinação negativa / talude solapado');
    expect(inclinacao.opcoes[negativaIdx].pesoRisco).toBe(inclinacao.opcoes[verticalIdx].pesoRisco);
  });

  it('inclui perguntas auxiliares condicionais apos a inclinacao', () => {
    const perguntas = vistoriaDeslizamento.fases[0].perguntas;
    const inclinacaoIdx = perguntas.findIndex((p: any) => p.id === 'desl2_q2');
    const classificacao = perguntas[inclinacaoIdx + 1];
    const justificativa = perguntas[inclinacaoIdx + 2];

    expect(classificacao.id).toBe('desl2_q2_exposicao_altura_distancia');
    expect(classificacao.auxiliarCalculo).toBe(true);
    expect(classificacao.mostrarQuando).toEqual({
      perguntaId: 'desl2_q2',
      respostaIds: ['q2_e', 'q2_f'],
    });
    expect(classificacao.opcoes.map((o: any) => o.id)).toEqual([
      'baixo',
      'medio',
      'alto',
      'muito_alto',
      'nao_estimado',
    ]);

    expect(justificativa.id).toBe('desl2_q2_justificativa_tecnica');
    expect(justificativa.tipo).toBe('texto');
    expect(justificativa.obrigatoria).toBe(true);
    expect(justificativa.auxiliarCalculo).toBe(true);
    expect(justificativa.descricao).toContain('altura aproximada');
    expect(justificativa.placeholder).toContain('talude');
    // A justificativa se aplica apenas quando a classificacao altura x distancia
    // aparece (encosta vertical ou talude solapado). Exigir o texto em toda
    // vistoria obrigava o agente a justificar uma pergunta que nao foi feita.
    expect(justificativa.mostrarQuando).toEqual({
      perguntaId: 'desl2_q2',
      respostaIds: ['q2_e', 'q2_f'],
    });
  });

  it('mostra a classificacao e a justificativa apenas para inclinacao vertical ou negativa', () => {
    const perguntas = flattenPerguntas(vistoriaDeslizamento);

    expect(filtrarPerguntasVisiveis(perguntas, { desl2_q2: 'q2_d' }).some(p => p.id === 'desl2_q2_exposicao_altura_distancia')).toBe(false);
    expect(filtrarPerguntasVisiveis(perguntas, { desl2_q2: 'q2_e' }).some(p => p.id === 'desl2_q2_exposicao_altura_distancia')).toBe(true);
    expect(filtrarPerguntasVisiveis(perguntas, { desl2_q2: 'q2_f' }).some(p => p.id === 'desl2_q2_justificativa_tecnica')).toBe(true);
    expect(filtrarPerguntasVisiveis(perguntas, { desl2_q2: 'q2_d' }).some(p => p.id === 'desl2_q2_justificativa_tecnica')).toBe(false);
  });
});

describe('risco_estrutural_novo_v2 - observacao condicional de risco', () => {
  it('habilita observacao obrigatória para opcoes com peso a partir de 0.3', () => {
    const config = getObservacaoCondicionalRiscoConfig('risco_estrutural_novo_v2');
    const perguntas = flattenPerguntas(riscoEstrutural);
    const fundacao = perguntas.find(p => p.id === 'est_q1')!;

    expect(config?.ativo).toBe(true);
    expect(config?.pesoMinimo).toBe(0.3);
    expect(config?.obrigatoria).toBe(true);
    expect(opcaoAcionaObservacaoCondicionalRisco('risco_estrutural_novo_v2', fundacao, 'q1_a')).toBe(false);
    expect(opcaoAcionaObservacaoCondicionalRisco('risco_estrutural_novo_v2', fundacao, 'q1_b')).toBe(true);
    expect(opcaoAcionaObservacaoCondicionalRisco('risco_estrutural_novo_v2', fundacao, 'q1_c')).toBe(true);
    expect(opcaoAcionaObservacaoCondicionalRisco('risco_estrutural_novo_v2', fundacao, 'q1_d')).toBe(true);
  });

  it('respeita a escolha explícita de pedir ou não pedir por resposta e mantém a pergunta obrigatória', () => {
    const source = JSON.parse(JSON.stringify(riscoEstrutural));
    const card = source.fases.flatMap((fase: any) => fase.perguntas).find((pergunta: any) => pergunta.id === 'est_q1');
    card.opcoes.find((opcao: any) => opcao.id === 'q1_d').requerJustificativaTecnica = false;
    card.opcoes.find((opcao: any) => opcao.id === 'q1_c').requerJustificativaTecnica = true;

    const fundacao = flattenPerguntas(source).find(pergunta => pergunta.id === 'est_q1')!;
    expect(fundacao.obrigatoria).toBe(true);
    expect(fundacao.opcoes.find(opcao => opcao.id === 'q1_d')?.requerJustificativaTecnica).toBe(false);
    expect(fundacao.opcoes.find(opcao => opcao.id === 'q1_c')?.requerJustificativaTecnica).toBe(true);
    expect(opcaoAcionaObservacaoCondicionalRisco('risco_estrutural_novo_v2', fundacao, 'q1_d')).toBe(false);
    expect(opcaoAcionaObservacaoCondicionalRisco('risco_estrutural_novo_v2', fundacao, 'q1_c')).toBe(true);
  });

  it('mantem observacao visivel somente quando a resposta atual aciona a regra', () => {
    const perguntas = flattenPerguntas(riscoEstrutural);
    const obsKey = getObservacaoCondicionalRiscoKey('est_q1');

    const comRisco = filtrarRespostasPorPerguntas(
      { est_q1: 'q1_c', [obsKey]: 'Recalque visivel na fundacao.' },
      perguntas,
      'risco_estrutural_novo_v2',
    );
    const semRisco = filtrarRespostasPorPerguntas(
      { est_q1: 'q1_a', [obsKey]: 'Texto antigo.' },
      perguntas,
      'risco_estrutural_novo_v2',
    );

    expect(comRisco[obsKey]).toContain('Recalque');
    expect(semRisco[obsKey]).toBeUndefined();
  });
});
