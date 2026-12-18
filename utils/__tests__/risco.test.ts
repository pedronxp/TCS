/**
 * Testes unitarios: calculo de nivel de risco na escala oficial 0-10.
 */

import {
  calcularNivelRiscoPorPontuacao,
  calcularRiscoFormulario,
  formatarPontuacaoRisco,
  normalizarNivelRisco,
  parseCalculoRiscoSnapshot,
  riscoColor,
  riscoLabel,
  riscoParaRevisao,
  RISCO_CORES,
  resolverApresentacaoRisco,
} from '../riscoUtils';
import { RiskFill } from '../../constants/Colors';

describe('cálculos salvos na escala antiga', () => {
  it('não lê o "Risco muito alto" antigo (R3) como o R4 de hoje', () => {
    const snapshot = parseCalculoRiscoSnapshot({
      itens: [],
      regrasCondicionais: [{ id: 'fundacao_inexistente', respostaId: 'alto', resposta: 'Risco muito alto' }],
    });
    expect(snapshot?.regrasCondicionais?.[0].resposta).toBe('Risco alto');
  });
});

describe('RISCO_CORES', () => {
  it('acompanha os tokens de risco do design system', () => {
    expect(RISCO_CORES).toEqual({ r1: RiskFill.R1, r2: RiskFill.R2, r3: RiskFill.R3, r4: RiskFill.R4 });
  });
});

const calcularNivelRisco = calcularNivelRiscoPorPontuacao;

describe('calcularNivelRisco - escala oficial 0-10', () => {
  it('classifica limites de R1 a R4', () => {
    expect(calcularNivelRisco(0)).toBe('r1');
    expect(calcularNivelRisco(2.0)).toBe('r1');
    expect(calcularNivelRisco(2.1)).toBe('r2');
    expect(calcularNivelRisco(3.9)).toBe('r2');
    expect(calcularNivelRisco(4.0)).toBe('r3');
    expect(calcularNivelRisco(6.9)).toBe('r3');
    expect(calcularNivelRisco(7.0)).toBe('r4');
    expect(calcularNivelRisco(10.0)).toBe('r4');
  });

  it('mantem R4 acima de 10 para falha defensiva sem exibir escala maior', () => {
    expect(calcularNivelRisco(100, [])).toBe('r4');
  });
});

describe('calcularNivelRisco - limites customizados do formulario', () => {
  const limites = [
    { max: 1, nivel: 'baixo' },
    { max: 3, nivel: 'medio' },
    { max: 5, nivel: 'alto' },
    { max: 10, nivel: 'critico' },
  ];

  it('normaliza aliases legados dos limites', () => {
    expect(calcularNivelRisco(1, limites)).toBe('r1');
    expect(calcularNivelRisco(2, limites)).toBe('r2');
    expect(calcularNivelRisco(4, limites)).toBe('r3');
    expect(calcularNivelRisco(8, limites)).toBe('r4');
  });

  it('aceita codigos internos r1-r4 diretamente', () => {
    expect(calcularNivelRisco(4, [{ max: 8, nivel: 'r1' }])).toBe('r1');
    expect(calcularNivelRisco(3, [{ max: 9, nivel: 'r3' }])).toBe('r3');
  });
});

describe('calcularRiscoFormulario', () => {
  it('soma pesos, limita em 10 e gera snapshot auditavel', () => {
    const calculo = calcularRiscoFormulario({
      formularioId: 'form_teste',
      formularioVersao: 2,
      tipoCalculo: 'soma_total',
      respostas: { p1: 'b', p2: 'c' },
      perguntas: [
        { id: 'p1', texto: 'Pergunta 1', tipo: 'cards', opcoes: [{ id: 'a', texto: 'Bom', pesoRisco: 0 }, { id: 'b', texto: 'Ruim', pesoRisco: 4.4 }] },
        { id: 'p2', texto: 'Pergunta 2', tipo: 'cards', opcoes: [{ id: 'c', texto: 'Critico', pesoRisco: 7.2 }] },
      ],
    });

    expect(calculo.pontuacaoTotal).toBe(10);
    expect(calculo.nivelRisco).toBe('r4');
    expect(calculo.itens).toHaveLength(2);
    expect(parseCalculoRiscoSnapshot(JSON.stringify(calculo))?.pontuacaoTotal).toBe(10);
  });

  const perguntaInclinacao = {
    id: 'desl2_q2',
    texto: 'Inclinação da encosta',
    tipo: 'cards',
    opcoes: [
      { id: 'q2_e', texto: '≥90° (vertical)', pesoRisco: 1 },
      { id: 'q2_f', texto: 'Inclinação negativa / talude solapado', pesoRisco: 1 },
    ],
  };

  const perguntaExposicao = {
    id: 'desl2_q2_exposicao_altura_distancia',
    texto: 'Classificação do risco considerando altura do talude e distância até o alvo vulnerável',
    tipo: 'multipla_escolha',
    auxiliarCalculo: true,
    opcoes: [
      { id: 'baixo', texto: 'Baixo', pesoRisco: 0 },
      { id: 'medio', texto: 'Médio', pesoRisco: 0 },
      { id: 'alto', texto: 'Alto', pesoRisco: 0 },
      { id: 'muito_alto', texto: 'Muito alto', pesoRisco: 0 },
      { id: 'nao_estimado', texto: 'Não foi possível estimar', pesoRisco: 0 },
    ],
  };

  const perguntaJustificativa = {
    id: 'desl2_q2_justificativa_tecnica',
    texto: 'Justificativa técnica',
    tipo: 'texto',
    auxiliarCalculo: true,
  };

  const perguntaFundacao = {
    id: 'est_q1',
    texto: 'Fundacao',
    tipo: 'cards',
    opcoes: [
      { id: 'inexistente', texto: 'Inexistente', pesoRisco: 0 },
      { id: 'q1_a', texto: 'Bom', pesoRisco: 0 },
    ],
  };

  const perguntaEstrutura = {
    id: 'est_q2',
    texto: 'Estrutura (pilares e vigas)',
    tipo: 'cards',
    opcoes: [
      { id: 'inexistente', texto: 'Inexistente', pesoRisco: 0 },
      { id: 'q2_d', texto: 'Pessimo', pesoRisco: 1 },
    ],
  };

  const perguntasEstruturaisInexistente = [
    perguntaFundacao,
    perguntaEstrutura,
    {
      id: 'est_q1_inexistente_classificacao_risco',
      texto: 'Classificacao de risco para fundacao inexistente',
      tipo: 'multipla_escolha',
      auxiliarCalculo: true,
      opcoes: [
        { id: 'baixo', texto: 'Risco médio', pesoRisco: 0 },
        { id: 'medio', texto: 'Risco alto', pesoRisco: 0 },
        { id: 'alto', texto: 'Risco muito alto', pesoRisco: 0 },
        { id: 'critico', texto: 'Risco critico', pesoRisco: 0 },
      ],
    },
    {
      id: 'est_q1_inexistente_explicacao',
      texto: 'Explicacao tecnica da fundacao inexistente',
      tipo: 'texto',
      auxiliarCalculo: true,
    },
    {
      id: 'est_q2_inexistente_classificacao_risco',
      texto: 'Classificacao de risco para estrutura principal inexistente',
      tipo: 'multipla_escolha',
      auxiliarCalculo: true,
      opcoes: [
        { id: 'baixo', texto: 'Risco médio', pesoRisco: 0 },
        { id: 'medio', texto: 'Risco alto', pesoRisco: 0 },
        { id: 'alto', texto: 'Risco muito alto', pesoRisco: 0 },
        { id: 'critico', texto: 'Risco critico', pesoRisco: 0 },
      ],
    },
    {
      id: 'est_q2_inexistente_explicacao',
      texto: 'Explicacao tecnica da estrutura principal inexistente',
      tipo: 'texto',
      auxiliarCalculo: true,
    },
    {
      id: 'est_q4_inexistente_classificacao_risco',
      texto: 'Classificacao de risco para cobertura inexistente',
      tipo: 'multipla_escolha',
      auxiliarCalculo: true,
      opcoes: [
        { id: 'baixo', texto: 'Risco baixo', pesoRisco: 0 },
        { id: 'medio', texto: 'Risco médio', pesoRisco: 0 },
        { id: 'alto', texto: 'Risco alto', pesoRisco: 0 },
        { id: 'critico', texto: 'Risco muito alto', pesoRisco: 0 },
      ],
    },
    {
      id: 'est_q4_inexistente_explicacao',
      texto: 'Explicacao tecnica da cobertura inexistente',
      tipo: 'texto',
      auxiliarCalculo: true,
    },
  ];

  it('nao forca R4 apenas por marcar inclinacao negativa sem classificacao auxiliar', () => {
    const calculo = calcularRiscoFormulario({
      formularioId: 'vistoria_deslizamento_v3',
      formularioVersao: 3,
      tipoCalculo: 'soma_total',
      respostas: { desl2_q2: 'q2_f' },
      perguntas: [perguntaInclinacao],
    });

    expect(calculo.pontuacaoBase).toBe(1);
    expect(calculo.pontuacaoTotal).toBe(1);
    expect(calculo.nivelRisco).toBe('r1');
    expect(calculo.regrasCondicionais).toHaveLength(0);
  });

  it('forca R4 quando agente classifica altura x distancia como muito alto', () => {
    const calculo = calcularRiscoFormulario({
      formularioId: 'vistoria_deslizamento_v3',
      formularioVersao: 3,
      tipoCalculo: 'soma_total',
      respostas: {
        desl2_q2: 'q2_f',
        desl2_q2_exposicao_altura_distancia: 'muito_alto',
        desl2_q2_justificativa_tecnica: 'Talude de 10m com alvo a 5m e base solapada.',
      },
      perguntas: [perguntaInclinacao, perguntaExposicao, perguntaJustificativa],
    });

    expect(calculo.itens).toHaveLength(1);
    expect(calculo.pontuacaoBase).toBe(1);
    expect(calculo.pontuacaoTotal).toBe(7);
    expect(calculo.nivelRisco).toBe('r4');
    expect(calculo.regrasCondicionais?.[0].respostaId).toBe('muito_alto');
    expect(calculo.regrasCondicionais?.[0].justificativa).toContain('Talude de 10m');
    expect(parseCalculoRiscoSnapshot(JSON.stringify(calculo))?.regrasCondicionais?.[0].nivelMinimo).toBe('r4');
  });

  it('aplica pisos por classificacao altura x distancia sem somar pergunta auxiliar', () => {
    const base = [perguntaInclinacao, perguntaExposicao];

    const baixo = calcularRiscoFormulario({
      formularioId: 'vistoria_deslizamento_v3',
      respostas: { desl2_q2: 'q2_e', desl2_q2_exposicao_altura_distancia: 'baixo' },
      perguntas: base,
    });
    const medio = calcularRiscoFormulario({
      formularioId: 'vistoria_deslizamento_v3',
      respostas: { desl2_q2: 'q2_e', desl2_q2_exposicao_altura_distancia: 'medio' },
      perguntas: base,
    });
    const alto = calcularRiscoFormulario({
      formularioId: 'vistoria_deslizamento_v3',
      respostas: { desl2_q2: 'q2_e', desl2_q2_exposicao_altura_distancia: 'alto' },
      perguntas: base,
    });
    const naoEstimado = calcularRiscoFormulario({
      formularioId: 'vistoria_deslizamento_v3',
      respostas: { desl2_q2: 'q2_e', desl2_q2_exposicao_altura_distancia: 'nao_estimado' },
      perguntas: base,
    });

    expect(baixo.pontuacaoTotal).toBe(1);
    expect(baixo.nivelRisco).toBe('r1');
    expect(medio.pontuacaoTotal).toBe(2.1);
    expect(medio.nivelRisco).toBe('r2');
    expect(alto.pontuacaoTotal).toBe(4);
    expect(alto.nivelRisco).toBe('r3');
    expect(naoEstimado.pontuacaoTotal).toBe(4);
    expect(naoEstimado.nivelRisco).toBe('r3');
  });

  it('nao aplica agravante de inclinacao negativa em outros formularios', () => {
    const calculo = calcularRiscoFormulario({
      formularioId: 'risco_estrutural_novo_v2',
      formularioVersao: 2,
      tipoCalculo: 'soma_total',
      respostas: { desl2_q2: 'q2_f' },
      perguntas: [perguntaInclinacao, perguntaExposicao],
    });

    expect(calculo.pontuacaoTotal).toBe(1);
    expect(calculo.nivelRisco).toBe('r1');
    expect(calculo.agravantes).toHaveLength(0);
    expect(calculo.regrasCondicionais).toHaveLength(0);
  });

  it('aplica regra condicional de formulario publicado pelo codigo de sistema', () => {
    // Formulario publicado no servidor chega com UUID. Sem o codigo de sistema
    // a regra "altura x distancia" era ignorada e o risco saia abaixo do que o
    // agente habia observado em campo.
    const calculo = calcularRiscoFormulario({
      formularioId: '3f0d5b2a-1c9e-4a7d-9b21-0f6d2f8a1c44',
      formularioSystemCode: 'vistoria_deslizamento_v3',
      formularioVersao: 3,
      tipoCalculo: 'soma_total',
      respostas: {
        desl2_q2: 'q2_f',
        desl2_q2_exposicao_altura_distancia: 'muito_alto',
        desl2_q2_justificativa_tecnica: 'Talude de 10m com alvo a 5m e base solapada.',
      },
      perguntas: [perguntaInclinacao, perguntaExposicao, perguntaJustificativa],
    });

    expect(calculo.nivelRisco).toBe('r4');
    expect(calculo.pontuacaoTotal).toBe(7);
    expect(calculo.regrasCondicionais).toHaveLength(1);
    expect(calculo.formularioSystemCode).toBe('vistoria_deslizamento_v3');
    expect(parseCalculoRiscoSnapshot(JSON.stringify(calculo))?.formularioSystemCode)
      .toBe('vistoria_deslizamento_v3');
  });

  it('mantem o risco sem regra condicional quando o codigo de sistema nao e conhecido', () => {
    const calculo = calcularRiscoFormulario({
      formularioId: '3f0d5b2a-1c9e-4a7d-9b21-0f6d2f8a1c44',
      formularioSystemCode: 'modelo_interno_da_equipe',
      formularioVersao: 1,
      tipoCalculo: 'soma_total',
      respostas: {
        desl2_q2: 'q2_f',
        desl2_q2_exposicao_altura_distancia: 'muito_alto',
      },
      perguntas: [perguntaInclinacao, perguntaExposicao],
    });

    expect(calculo.regrasCondicionais).toHaveLength(0);
    expect(calculo.nivelRisco).toBe('r1');
  });

  it('anexa observacao condicional estrutural sem alterar pontuacao', () => {
    const calculo = calcularRiscoFormulario({
      formularioId: 'risco_estrutural_novo_v2',
      formularioVersao: 2,
      tipoCalculo: 'soma_total',
      respostas: {
        est_q1: 'q1_c',
        est_q1__observacao_risco: 'Trinca diagonal na base, com recalque aparente.',
      },
      perguntas: [{
        id: 'est_q1',
        texto: 'Fundacao',
        tipo: 'cards',
        opcoes: [
          { id: 'q1_a', texto: 'Bom', pesoRisco: 0 },
          { id: 'q1_c', texto: 'Ruim', pesoRisco: 0.6 },
        ],
      }],
    });

    expect(calculo.pontuacaoBase).toBe(0.6);
    expect(calculo.pontuacaoTotal).toBe(0.6);
    expect(calculo.itens[0].observacao).toContain('Trinca diagonal');
    expect(parseCalculoRiscoSnapshot(JSON.stringify(calculo))?.itens[0].observacao).toContain('Trinca diagonal');
  });

  it('ignora observacao condicional estrutural quando a opcao nao aciona risco', () => {
    const calculo = calcularRiscoFormulario({
      formularioId: 'risco_estrutural_novo_v2',
      formularioVersao: 2,
      tipoCalculo: 'soma_total',
      respostas: {
        est_q1: 'q1_a',
        est_q1__observacao_risco: 'Texto antigo que nao deve aparecer.',
      },
      perguntas: [{
        id: 'est_q1',
        texto: 'Fundacao',
        tipo: 'cards',
        opcoes: [
          { id: 'q1_a', texto: 'Bom', pesoRisco: 0 },
          { id: 'q1_c', texto: 'Ruim', pesoRisco: 0.6 },
        ],
      }],
    });

    expect(calculo.pontuacaoTotal).toBe(0);
    expect(calculo.itens[0].observacao).toBeUndefined();
  });

  it('nao aplica regra conservadora para Inexistente estrutural sem classificacao auxiliar', () => {
    const calculo = calcularRiscoFormulario({
      formularioId: 'risco_estrutural_novo_v2',
      formularioVersao: 2,
      tipoCalculo: 'soma_total',
      respostas: {
        est_q1: 'inexistente',
      },
      perguntas: perguntasEstruturaisInexistente,
    });

    expect(calculo.pontuacaoBase).toBe(0);
    expect(calculo.pontuacaoTotal).toBe(0);
    expect(calculo.nivelRisco).toBe('r1');
    expect(calculo.regrasCondicionais).toHaveLength(0);
  });

  it.each([
    ['est_q1', 'est_q1_inexistente_classificacao_risco', 'est_q1_inexistente_explicacao', 'baixo', 0, 'r1'],
    ['est_q1', 'est_q1_inexistente_classificacao_risco', 'est_q1_inexistente_explicacao', 'medio', 2.1, 'r2'],
    ['est_q1', 'est_q1_inexistente_classificacao_risco', 'est_q1_inexistente_explicacao', 'alto', 4, 'r3'],
    ['est_q1', 'est_q1_inexistente_classificacao_risco', 'est_q1_inexistente_explicacao', 'critico', 7, 'r4'],
    ['est_q2', 'est_q2_inexistente_classificacao_risco', 'est_q2_inexistente_explicacao', 'baixo', 0, 'r1'],
    ['est_q2', 'est_q2_inexistente_classificacao_risco', 'est_q2_inexistente_explicacao', 'medio', 2.1, 'r2'],
    ['est_q2', 'est_q2_inexistente_classificacao_risco', 'est_q2_inexistente_explicacao', 'alto', 4, 'r3'],
    ['est_q2', 'est_q2_inexistente_classificacao_risco', 'est_q2_inexistente_explicacao', 'critico', 7, 'r4'],
    ['est_q4', 'est_q4_inexistente_classificacao_risco', 'est_q4_inexistente_explicacao', 'baixo', 0, 'r1'],
    ['est_q4', 'est_q4_inexistente_classificacao_risco', 'est_q4_inexistente_explicacao', 'medio', 2.1, 'r2'],
    ['est_q4', 'est_q4_inexistente_classificacao_risco', 'est_q4_inexistente_explicacao', 'alto', 4, 'r3'],
    ['est_q4', 'est_q4_inexistente_classificacao_risco', 'est_q4_inexistente_explicacao', 'critico', 7, 'r4'],
  ])('aplica classificacao de %s inexistente como %s', (perguntaId, classificacaoId, explicacaoId, classificacao, pontuacao, nivel) => {
    const calculo = calcularRiscoFormulario({
      formularioId: 'risco_estrutural_novo_v2',
      formularioVersao: 2,
      tipoCalculo: 'soma_total',
      respostas: {
        [perguntaId]: 'inexistente',
        [classificacaoId]: classificacao,
        [explicacaoId]: 'Evidencia opcional registrada em campo.',
      },
      perguntas: perguntasEstruturaisInexistente,
    });

    expect(calculo.pontuacaoBase).toBe(0);
    expect(calculo.pontuacaoTotal).toBe(pontuacao);
    expect(calculo.nivelRisco).toBe(nivel);
    expect(calculo.regrasCondicionais?.[0].perguntaId).toBe(classificacaoId);
    expect(calculo.regrasCondicionais?.[0].respostaId).toBe(classificacao);
    if (classificacao === 'critico') {
      expect(calculo.regrasCondicionais?.[0].resposta).toBe('Risco muito alto');
      expect(calculo.regrasCondicionais?.[0].descricao).toContain('alto ou muito alto');
    }
    expect(calculo.regrasCondicionais?.[0].justificativa).toContain('Evidencia opcional');
    expect(parseCalculoRiscoSnapshot(JSON.stringify(calculo))?.regrasCondicionais?.[0].nivelMinimo).toBe(nivel);
  });

  it('cobertura inexistente aparece como regra salva e vistoria antiga sem a resposta calcula igual', () => {
    const base = {
      formularioId: 'risco_estrutural_novo_v2',
      formularioVersao: 2,
      tipoCalculo: 'soma_total' as const,
      perguntas: perguntasEstruturaisInexistente,
    };
    const antiga = calcularRiscoFormulario({ ...base, respostas: { est_q4: 'q4_c' } });
    const semClassificar = calcularRiscoFormulario({ ...base, respostas: { est_q4: 'inexistente' } });
    expect(antiga.regrasCondicionais).toHaveLength(0);
    expect(semClassificar.regrasCondicionais).toHaveLength(0);
    expect(semClassificar.pontuacaoTotal).toBe(0);

    const salva = calcularRiscoFormulario({
      ...base,
      respostas: { est_q4: 'inexistente', est_q4_inexistente_classificacao_risco: 'critico' },
    });
    const lida = parseCalculoRiscoSnapshot(JSON.stringify(salva));
    expect(lida?.regrasCondicionais?.[0].id).toBe('cobertura_inexistente');
    expect(lida?.regrasCondicionais?.[0].label).toBe('Cobertura inexistente');
    expect(lida?.regrasCondicionais?.[0].resposta).toBe('Risco muito alto');
  });

  it('mantem explicacao estrutural opcional quando nao preenchida', () => {
    const calculo = calcularRiscoFormulario({
      formularioId: 'risco_estrutural_novo_v2',
      formularioVersao: 2,
      tipoCalculo: 'soma_total',
      respostas: {
        est_q2: 'inexistente',
        est_q2_inexistente_classificacao_risco: 'alto',
      },
      perguntas: perguntasEstruturaisInexistente,
    });

    expect(calculo.pontuacaoTotal).toBe(4);
    expect(calculo.nivelRisco).toBe('r3');
    expect(calculo.regrasCondicionais?.[0].label).toBe('Estrutura principal inexistente');
    expect(calculo.regrasCondicionais?.[0].justificativa).toBeUndefined();
  });
});

describe('resposta que e nivel de risco em calculo salvo', () => {
  const snapshot = (resposta: string, respostaId = 'r3') => ({
    versaoRegra: 'risco_0_10_v1', tipoCalculo: 'soma_total', pontuacaoTotal: 5, nivelRisco: 'r3',
    itens: [{ perguntaId: 'vg_risco', pergunta: 'Como voce classifica o risco?', respostaId, resposta, pesoRisco: 5 }],
    regrasCondicionais: [{ id: 'piso_vg_risco', label: 'Risco', perguntaId: 'vg_risco', respostaId, resposta, efeito: 'Classifica o resultado em no minimo R3.', nivelMinimo: 'r3' }],
  });

  it.each([
    ['escala antiga (R3 — Alto)', 'R3 — Alto'],
    ['entre 1.3.75 e 1.3.79 (R3 — Risco medio)', 'R3 — Risco médio'],
    ['escala atual (R3 — Risco alto)', 'R3 — Risco alto'],
  ])('mostra o nome atual do nivel para %s, nos itens e no piso', (_nome, gravado) => {
    const lido = parseCalculoRiscoSnapshot(JSON.stringify(snapshot(gravado)))!;
    expect(lido.itens[0].resposta).toBe('R3 — Risco alto');
    expect(lido.regrasCondicionais?.[0].resposta).toBe('R3 — Risco alto');
  });

  it('cobre os quatro niveis pelo codigo, nao pelo texto gravado', () => {
    const esperado = { r1: 'R1 — Risco baixo', r2: 'R2 — Risco médio', r3: 'R3 — Risco alto', r4: 'R4 — Risco muito alto' };
    for (const [id, texto] of Object.entries(esperado)) {
      const lido = parseCalculoRiscoSnapshot(snapshot('R9 — qualquer coisa antiga'.replace('R9', id.toUpperCase()), id))!;
      expect(lido.itens[0].resposta).toBe(texto);
    }
  });

  it('deixa intactos texto livre e respostas que nao sao nivel', () => {
    for (const [respostaId, resposta] of [['r3', 'Parecer livre sobre R3 — a casa'], ['q1_a', 'R3 — Risco médio'], ['sim', 'Sim'], ['r2', 'Risco médio']] as const) {
      const lido = parseCalculoRiscoSnapshot(snapshot(resposta, respostaId))!;
      expect(lido.itens[0].resposta).toBe(resposta);
    }
  });
});

describe('normalizacao e formatacao', () => {
  it('normaliza aliases e acentos antes de exibir label/cor', () => {
    expect(normalizarNivelRisco('Medio')).toBe('r2');
    expect(normalizarNivelRisco('alto')).toBe('r3');
    expect(riscoLabel('critico')).toBe('Risco muito alto');
    expect(riscoColor('baixo')).toBe(RiskFill.R1);
  });

  it.each(['r4', 'critico', 'Crítico', 'muito_alto', 'Muito alto', 'risco muito alto'])('exibe %s como R4 com o rótulo oficial e a cor do token', (alias) => {
    expect(normalizarNivelRisco(alias)).toBe('r4');
    expect(riscoLabel(alias)).toBe('Risco muito alto');
    expect(riscoColor(alias)).toBe(RiskFill.R4);
  });

  it('atualiza o rotulo legado do snapshot sem perder a metodologia ou a cor', () => {
    const apresentacao = resolverApresentacaoRisco({ calculoRisco: {
      versaoRegra: 'risco_0_10_v1', escala: { min: 0, max: 10 }, tipoCalculo: 'soma_total',
      pontuacaoTotal: 8, nivelRisco: 'r4', limites: [], itens: [],
      resultadoCodigo: 'r4', resultadoLabel: 'Crítico', resultadoCor: '#DC2626',
    } });
    expect(apresentacao.label).toBe('Risco muito alto');
    expect(apresentacao.codigo).toBe('r4');
    expect(apresentacao.cor).toBe('#DC2626');
  });

  it('formata pontuacao decimal em padrao pt-BR simples', () => {
    expect(formatarPontuacaoRisco(4)).toBe('4');
    expect(formatarPontuacaoRisco(4.25)).toBe('4,3');
  });
});

describe('riscoParaRevisao', () => {
  it('mostra o rótulo oficial dos níveis gravados, inclusive os legados', () => {
    expect(riscoParaRevisao({ nivelRisco: 'r4' })).toEqual({ code: 'r4', label: 'Risco muito alto' });
    expect(riscoParaRevisao({ nivelRisco: 'medio' })).toEqual({ code: 'r2', label: 'Risco médio' });
  });

  it('não afirma nível quando nada foi gravado', () => {
    expect(riscoParaRevisao({ nivelRisco: null })).toEqual({ label: 'Risco n/d' });
  });

  it('usa só o rótulo da metodologia quando ela não é R1–R4', () => {
    const risco = riscoParaRevisao({
      nivelRisco: 'r3',
      calculoRisco: { itens: [], nivelRisco: 'r3', resultadoCodigo: 'risco_iminente', resultadoLabel: 'RISCO IMINENTE' },
    });
    expect(risco).toEqual({ label: 'RISCO IMINENTE' });
  });
});
