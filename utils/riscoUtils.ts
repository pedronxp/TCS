/**
 * utils/riscoUtils.ts
 * Funções compartilhadas para exibição de nível de risco estrutural.
 * Fonte única da verdade — consolidado de 7 arquivos que tinham cópias inline.
 */

import {
  getConfiguracaoFormulario,
  getObservacaoCondicionalRiscoKey,
  opcaoAcionaObservacaoCondicionalRisco,
} from './formulariosAssets';

export type NivelRisco = 'r1' | 'r2' | 'r3' | 'r4';

export interface LimiteRisco {
  max: number;
  nivel: string;
}

export const REGRA_RISCO_0_10_V1 = 'risco_0_10_v1';
export const RISCO_ESCALA_MAXIMA = 10;

export const RISCO_0_10_LIMITES: LimiteRisco[] = [
  { max: 2.0, nivel: 'r1' },
  { max: 3.9, nivel: 'r2' },
  { max: 6.9, nivel: 'r3' },
  { max: 10.0, nivel: 'r4' },
];

/** Regra aplicada a modelos personalizados cuja soma máxima passa de 10. */
export const REGRA_RISCO_PROPORCIONAL_0_10_V1 = 'risco_proporcional_0_10_v1';

/**
 * Fallback descrito no CONTEXT.md para modelos sem faixas próprias
 * (R1 0-24, R2 25-49, R3 50-74, R4 75+), em percentual da soma máxima
 * e convertido para a escala 0-10.
 */
export const RISCO_PROPORCIONAL_LIMITES: LimiteRisco[] = [
  { max: 2.4, nivel: 'r1' },
  { max: 4.9, nivel: 'r2' },
  { max: 7.4, nivel: 'r3' },
  { max: 10.0, nivel: 'r4' },
];

export interface OpcaoRiscoCalculo {
  id: string;
  texto?: string;
  pesoRisco?: number;
  nivelMinimo?: string;
}

export interface PerguntaRiscoCalculo {
  id: string;
  texto?: string;
  faseId?: string;
  grupo?: string;
  tipo: string;
  auxiliarCalculo?: boolean;
  opcoes?: OpcaoRiscoCalculo[];
}

export interface CalculoRiscoItem {
  perguntaId: string;
  pergunta: string;
  respostaId: string;
  resposta: string;
  pesoRisco: number;
  faseId?: string;
  grupo?: string;
  observacao?: string;
  observacaoPerguntaId?: string;
}

export interface CalculoRiscoAgravante {
  id: string;
  label: string;
  descricao: string;
  perguntaId: string;
  respostaId: string;
  pontuacaoMinima: number;
  nivelMinimo: NivelRisco;
}

export interface CalculoRiscoRegraCondicional {
  id: string;
  label: string;
  descricao: string;
  perguntaId: string;
  respostaId: string;
  resposta: string;
  efeito: string;
  nivelMinimo?: NivelRisco;
  pontuacaoMinima?: number;
  justificativaPerguntaId?: string;
  justificativa?: string;
}

export interface CalculoRiscoSnapshot {
  versaoRegra: string;
  escala: { min: 0; max: 10 };
  formularioId?: string;
  /**
   * Código de sistema do modelo (ex.: 'vistoria_deslizamento_v3').
   *
   * Formulários publicados no servidor recebem UUID; o código de sistema é o
   * que permite reencontrar as regras condicionais e a metodologia nativas
   * que valem para aquele modelo.
   */
  formularioSystemCode?: string;
  formularioVersao?: number;
  tipoCalculo: string;
  pontuacaoBase?: number;
  pontuacaoTotal: number;
  nivelRisco: NivelRisco;
  limites: LimiteRisco[];
  itens: CalculoRiscoItem[];
  agravantes?: CalculoRiscoAgravante[];
  regrasCondicionais?: CalculoRiscoRegraCondicional[];
  metodologiaId?: string;
  metodologiaVersao?: string;
  fonteMetodologica?: string;
  somaBruta?: number;
  tetoAplicado?: number;
  /** Só em modelos proporcionais: maior soma possível das perguntas visíveis. */
  pontuacaoMaximaPossivel?: number;
  resultadoCodigo?: string;
  resultadoLabel?: string;
  resultadoCor?: string;
  resultadoConduta?: string;
  evidencias?: Record<string, string>;
}

export interface ApresentacaoRisco {
  codigo: string;
  label: string;
  cor: string;
  conduta: string;
  nivelCompatibilidade: NivelRisco;
}

const PERGUNTA_INCLINACAO_ENCOSTA = 'desl2_q2';
const RESPOSTAS_INCLINACAO_VERTICAL_OU_NEGATIVA = ['q2_e', 'q2_f'];
const PERGUNTA_EXPOSICAO_ALTURA_DISTANCIA = 'desl2_q2_exposicao_altura_distancia';
const PERGUNTA_JUSTIFICATIVA_ALTURA_DISTANCIA = 'desl2_q2_justificativa_tecnica';
const FORMULARIO_RISCO_ESTRUTURAL_V2 = 'risco_estrutural_novo_v2';
export const FORMULARIO_AVALIACAO_ARVORE_CBMMG_V1 = 'avaliacao_arvore_cbmmg_v1';
const RESPOSTA_INEXISTENTE = 'inexistente';
const RESPOSTAS_CLASSIFICACAO_RISCO_ESTRUTURAL: Record<string, {
  resposta: string;
  nivelMinimo: NivelRisco;
  pontuacaoMinima: number;
  efeito: string;
}> = {
  baixo: {
    resposta: 'Risco baixo',
    nivelMinimo: 'r1',
    pontuacaoMinima: 0,
    efeito: 'Mantém o risco em no mínimo R1.',
  },
  medio: {
    resposta: 'Risco médio',
    nivelMinimo: 'r2',
    pontuacaoMinima: 2.1,
    efeito: 'Classifica o risco em no mínimo R2.',
  },
  alto: {
    resposta: 'Risco alto',
    nivelMinimo: 'r3',
    pontuacaoMinima: 4.0,
    efeito: 'Classifica o risco em no mínimo R3.',
  },
  critico: {
    resposta: 'Risco muito alto',
    nivelMinimo: 'r4',
    pontuacaoMinima: 7.0,
    efeito: 'Classifica o risco em no mínimo R4.',
  },
};
const PONTUACAO_MINIMA_NIVEL: Record<NivelRisco, number> = {
  r1: 0,
  r2: 2.1,
  r3: 4.0,
  r4: 7.0,
};
const ORDEM_NIVEL_RISCO: Record<NivelRisco, number> = {
  r1: 1,
  r2: 2,
  r3: 3,
  r4: 4,
};

/** Labels de exibição para cada nível de risco */
export const RISCO_LABELS: Record<NivelRisco, string> = {
  r1: 'Risco baixo',
  r2: 'Risco médio',
  r3: 'Risco alto',
  r4: 'Risco muito alto',
};

/** Preenchimento de cada nível, igual aos tokens tcRisk (app, web e PDF). */
export const RISCO_CORES: Record<NivelRisco, string> = {
  r1: '#1E7A4A',
  r2: '#F2C230',
  r3: '#DF6510',
  r4: '#C62A21',
};

const NIVEL_RISCO_MAP: Record<string, NivelRisco> = {
  r1: 'r1',
  sem_risco: 'r1',
  baixo: 'r1',
  muito_baixo: 'r1',
  baixo_risco: 'r1',
  nao_iminente: 'r1',

  r2: 'r2',
  medio: 'r2',
  medio_baixo: 'r2',
  risco_medio: 'r2',

  r3: 'r3',
  alto: 'r3',
  medio_alto: 'r3',
  risco_alto: 'r3',

  r4: 'r4',
  iminente: 'r4',
  critico: 'r4',
  muito_alto: 'r4',
  risco_critico: 'r4',
  risco_muito_alto: 'r4',
  risco_iminente: 'r4',
};

function normalizarChaveNivel(nivel: string): string {
  return String(nivel || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[-\s]+/g, '_');
}

/**
 * Converte códigos e labels legados do JSON para o código interno r1-r4.
 */
export function normalizarNivelRisco(nivel: string | null | undefined, fallback: NivelRisco = 'r1'): NivelRisco {
  return NIVEL_RISCO_MAP[normalizarChaveNivel(nivel || '')] ?? fallback;
}

export function arredondarPontuacaoRisco(valor: number): number {
  const n = Number.isFinite(valor) ? valor : 0;
  return Math.round(n * 10) / 10;
}

export function limitarPontuacaoRisco(valor: number): number {
  return Math.min(RISCO_ESCALA_MAXIMA, Math.max(0, arredondarPontuacaoRisco(valor)));
}

export function limitarPontuacaoRiscoComTeto(valor: number, teto: number = RISCO_ESCALA_MAXIMA): number {
  const tetoSeguro = Number.isFinite(teto) && teto > 0 ? teto : RISCO_ESCALA_MAXIMA;
  return Math.min(tetoSeguro, Math.max(0, arredondarPontuacaoRisco(valor)));
}

function resolverFaixaMetodologica(formularioId: string | undefined, pontuacao: number): ApresentacaoRisco | null {
  const metodologia = getConfiguracaoFormulario(formularioId)?.metodologia;
  if (!metodologia?.faixasResultado?.length) return null;
  const faixa = [...metodologia.faixasResultado]
    .filter(item => Number.isFinite(Number(item.max)))
    .sort((a, b) => Number(a.max) - Number(b.max))
    .find(item => pontuacao <= Number(item.max))
    || metodologia.faixasResultado[metodologia.faixasResultado.length - 1];
  if (!faixa) return null;
  return {
    codigo: faixa.codigo,
    label: faixa.label,
    cor: faixa.cor,
    conduta: faixa.conduta,
    nivelCompatibilidade: normalizarNivelRisco(faixa.nivelCompatibilidade, 'r1'),
  };
}

export function formatarPontuacaoRisco(valor: number | null | undefined): string {
  const n = arredondarPontuacaoRisco(Number(valor ?? 0));
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ',');
}

/**
 * Classifica uma pontuação usando os limites do formulário.
 * Se não houver limites, usa a régua oficial 0-10.
 */
export function calcularNivelRiscoPorPontuacao(
  pontuacao: number,
  limites?: LimiteRisco[] | null,
): NivelRisco {
  const score = Number.isFinite(pontuacao) ? pontuacao : 0;
  const limitesEfetivos = limites && limites.length > 0 ? limites : RISCO_0_10_LIMITES;

  const sorted = limitesEfetivos
    .filter(l => Number.isFinite(Number(l.max)))
    .map(l => ({ max: Number(l.max), nivel: l.nivel }))
    .sort((a, b) => a.max - b.max);

  for (const limite of sorted) {
    if (score <= limite.max) {
      return normalizarNivelRisco(limite.nivel, 'r1');
    }
  }

  const ultimo = sorted[sorted.length - 1];
  return ultimo ? normalizarNivelRisco(ultimo.nivel, 'r4') : 'r4';
}

function somaMaximaPossivel(perguntas: PerguntaRiscoCalculo[]): number {
  return arredondarPontuacaoRisco(perguntas.reduce((total, pergunta) => {
    if (pergunta.auxiliarCalculo) return total;
    if (pergunta.tipo !== 'cards' && pergunta.tipo !== 'multipla_escolha') return total;
    const pesos = (pergunta.opcoes || []).map(opcao => Number(opcao.pesoRisco) || 0);
    return total + Math.max(0, ...pesos);
  }, 0));
}

/**
 * Modelos personalizados aceitam pesos de 0 a 100 por opção, mas o sistema
 * inteiro (laudo, servidor, console) trabalha em 0-10. Cortar a soma em 10
 * achatava o resultado; quando a soma máxima passa de 10, a pontuação vira
 * proporcional a ela. Modelos que já cabem em 0-10 não mudam.
 */
function escalarModeloPersonalizado(
  somaBruta: number,
  somaMaxima: number,
  limitesProprios: LimiteRisco[] | null | undefined,
): { pontuacao: number; nivel: NivelRisco; limites: LimiteRisco[] } | null {
  if (somaMaxima <= RISCO_ESCALA_MAXIMA) return null;
  const paraEscala = (valor: number) => limitarPontuacaoRisco((valor / somaMaxima) * RISCO_ESCALA_MAXIMA);
  const proporcional = paraEscala(somaBruta);
  const proprios = (limitesProprios || [])
    .filter(limite => Number.isFinite(Number(limite.max)))
    .map(limite => ({ max: Number(limite.max), nivel: limite.nivel }))
    .sort((a, b) => a.max - b.max);

  if (!proprios.length) {
    return {
      pontuacao: proporcional,
      nivel: calcularNivelRiscoPorPontuacao(proporcional, RISCO_PROPORCIONAL_LIMITES),
      limites: RISCO_PROPORCIONAL_LIMITES,
    };
  }
  // Faixas que terminam em até 10 já estão na escala 0-10.
  if (proprios[proprios.length - 1].max <= RISCO_ESCALA_MAXIMA) {
    return { pontuacao: proporcional, nivel: calcularNivelRiscoPorPontuacao(proporcional, proprios), limites: proprios };
  }
  // Faixas em pontos brutos: o nível sai da soma sem corte. Quando todos os
  // cortes reais são <= 10 (ex.: 1/3/5/9999), a pontuação exibida continua a mesma.
  const cortesAcimaDaEscala = proprios.slice(0, -1).some(limite => limite.max > RISCO_ESCALA_MAXIMA);
  return {
    pontuacao: cortesAcimaDaEscala ? proporcional : limitarPontuacaoRisco(somaBruta),
    nivel: calcularNivelRiscoPorPontuacao(somaBruta, proprios),
    limites: cortesAcimaDaEscala
      ? proprios.map(limite => ({ max: paraEscala(limite.max), nivel: limite.nivel }))
      : proprios,
  };
}

/**
 * Cálculo por elemento (`ponderada_max_elemento`). Os cortes 6/11/15 são em
 * pontos ponderados; a pontuação exibida é levada para a faixa 0-10 do mesmo
 * nível, para que R3 e R4 não apareçam ambos como 10.
 */
export function calcularRiscoPonderadoElemento(pontosPorElemento: number[]): { nivel: NivelRisco; pontuacao: number } {
  if (!pontosPorElemento.length) return { nivel: 'r1', pontuacao: 0 };
  const maior = Math.max(...pontosPorElemento);
  const media = pontosPorElemento.reduce((a, b) => a + b, 0) / pontosPorElemento.length;
  const elementosAltos = pontosPorElemento.filter(pontos => pontos > 10).length;

  let nivel: NivelRisco;
  if (maior >= 15 || elementosAltos >= 2) nivel = 'r4';
  else if (maior >= 11) nivel = 'r3';
  else if (maior >= 6 || media >= 6) nivel = 'r2';
  else nivel = 'r1';

  const faixas: Record<NivelRisco, [number, number, number, number]> = {
    // [pontos de, pontos até, escala de, escala até]
    r1: [0, 6, 0, 2.0],
    r2: [6, 11, 2.1, 3.9],
    r3: [11, 15, 4.0, 6.9],
    r4: [15, 30, 7.0, 10],
  };
  const [de, ate, escalaDe, escalaAte] = faixas[nivel];
  const posicao = Math.min(1, Math.max(0, (maior - de) / (ate - de)));
  return { nivel, pontuacao: limitarPontuacaoRisco(escalaDe + posicao * (escalaAte - escalaDe)) };
}

function identificarRegrasCondicionais(params: {
  formularioId?: string;
  respostas: Record<string, string>;
}): CalculoRiscoRegraCondicional[] {
  if (params.formularioId !== 'vistoria_deslizamento_v3') return [];

  const inclinacao = params.respostas[PERGUNTA_INCLINACAO_ENCOSTA];
  if (!RESPOSTAS_INCLINACAO_VERTICAL_OU_NEGATIVA.includes(inclinacao)) return [];

  const classificacao = params.respostas[PERGUNTA_EXPOSICAO_ALTURA_DISTANCIA];
  if (!classificacao) return [];
  const justificativa = params.respostas[PERGUNTA_JUSTIFICATIVA_ALTURA_DISTANCIA]?.trim();
  const regras: Record<string, Omit<CalculoRiscoRegraCondicional, 'respostaId' | 'justificativa'>> = {
    baixo: {
      id: 'exposicao_altura_distancia_baixo',
      label: 'Relação altura x distância: Baixo',
      descricao: 'Distância bem maior que a altura do talude e sem alvo diretamente atingível.',
      perguntaId: PERGUNTA_EXPOSICAO_ALTURA_DISTANCIA,
      resposta: 'Baixo',
      efeito: 'Sem agravamento adicional pela exposição do alvo vulnerável.',
      justificativaPerguntaId: PERGUNTA_JUSTIFICATIVA_ALTURA_DISTANCIA,
    },
    medio: {
      id: 'exposicao_altura_distancia_medio',
      label: 'Relação altura x distância: Médio',
      descricao: 'Distância moderada, com possibilidade limitada de impacto.',
      perguntaId: PERGUNTA_EXPOSICAO_ALTURA_DISTANCIA,
      resposta: 'Médio',
      efeito: 'Classifica o risco em no mínimo R2.',
      nivelMinimo: 'r2',
      pontuacaoMinima: PONTUACAO_MINIMA_NIVEL.r2,
      justificativaPerguntaId: PERGUNTA_JUSTIFICATIVA_ALTURA_DISTANCIA,
    },
    alto: {
      id: 'exposicao_altura_distancia_alto',
      label: 'Relação altura x distância: Alto',
      descricao: 'Alvo próximo, dentro da zona provável de alcance.',
      perguntaId: PERGUNTA_EXPOSICAO_ALTURA_DISTANCIA,
      resposta: 'Alto',
      efeito: 'Classifica o risco em no mínimo R3.',
      nivelMinimo: 'r3',
      pontuacaoMinima: PONTUACAO_MINIMA_NIVEL.r3,
      justificativaPerguntaId: PERGUNTA_JUSTIFICATIVA_ALTURA_DISTANCIA,
    },
    muito_alto: {
      id: 'exposicao_altura_distancia_muito_alto',
      label: 'Relação altura x distância: Muito alto',
      descricao: 'Alvo muito próximo ou imediato, com sinais de instabilidade ou queda iminente.',
      perguntaId: PERGUNTA_EXPOSICAO_ALTURA_DISTANCIA,
      resposta: 'Muito alto',
      efeito: 'Classifica diretamente como R4.',
      nivelMinimo: 'r4',
      pontuacaoMinima: PONTUACAO_MINIMA_NIVEL.r4,
      justificativaPerguntaId: PERGUNTA_JUSTIFICATIVA_ALTURA_DISTANCIA,
    },
    nao_estimado: {
      id: 'exposicao_altura_distancia_nao_estimado',
      label: 'Relação altura x distância: Não foi possível estimar',
      descricao: 'Altura, distância ou alcance provável não puderam ser estimados em campo.',
      perguntaId: PERGUNTA_EXPOSICAO_ALTURA_DISTANCIA,
      resposta: 'Não foi possível estimar',
      efeito: 'Mantém postura conservadora, classificando o risco em no mínimo R3.',
      nivelMinimo: 'r3',
      pontuacaoMinima: PONTUACAO_MINIMA_NIVEL.r3,
      justificativaPerguntaId: PERGUNTA_JUSTIFICATIVA_ALTURA_DISTANCIA,
    },
  };

  const regra = regras[classificacao];
  if (!regra) return [];

  return [{
    ...regra,
    respostaId: classificacao,
    justificativa: justificativa || undefined,
  }];
}

function identificarRegrasCondicionaisEstruturais(params: {
  formularioId?: string;
  respostas: Record<string, string>;
}): CalculoRiscoRegraCondicional[] {
  if (params.formularioId !== FORMULARIO_RISCO_ESTRUTURAL_V2) return [];

  const camposCriticos = [
    {
      perguntaId: 'est_q1',
      id: 'fundacao_inexistente',
      label: 'Fundação inexistente',
      descricao: 'A ausência de fundação observável deve ser classificada pelo agente em um dos quatro níveis: risco baixo, médio, alto ou muito alto.',
      classificacaoPerguntaId: 'est_q1_inexistente_classificacao_risco',
      explicacaoPerguntaId: 'est_q1_inexistente_explicacao',
    },
    {
      perguntaId: 'est_q2',
      id: 'estrutura_pilares_vigas_inexistente',
      label: 'Estrutura principal inexistente',
      descricao: 'A ausência de pilares e vigas observáveis deve ser classificada pelo agente em um dos quatro níveis: risco baixo, médio, alto ou muito alto.',
      classificacaoPerguntaId: 'est_q2_inexistente_classificacao_risco',
      explicacaoPerguntaId: 'est_q2_inexistente_explicacao',
    },
    {
      perguntaId: 'est_q4',
      id: 'cobertura_inexistente',
      label: 'Cobertura inexistente',
      descricao: 'A ausência de cobertura ou telhado observável deve ser classificada pelo agente em um dos quatro níveis: risco baixo, médio, alto ou muito alto.',
      classificacaoPerguntaId: 'est_q4_inexistente_classificacao_risco',
      explicacaoPerguntaId: 'est_q4_inexistente_explicacao',
    },
  ];

  return camposCriticos
    .filter(campo => params.respostas[campo.perguntaId] === RESPOSTA_INEXISTENTE)
    .flatMap(campo => {
      const classificacaoId = params.respostas[campo.classificacaoPerguntaId];
      const classificacao = RESPOSTAS_CLASSIFICACAO_RISCO_ESTRUTURAL[classificacaoId];
      if (!classificacao) return [];

      const justificativa = params.respostas[campo.explicacaoPerguntaId]?.trim();
      return {
        id: campo.id,
        label: campo.label,
        descricao: campo.descricao,
        perguntaId: campo.classificacaoPerguntaId,
        respostaId: classificacaoId,
        resposta: classificacao.resposta,
        efeito: classificacao.efeito,
        nivelMinimo: classificacao.nivelMinimo,
        pontuacaoMinima: classificacao.pontuacaoMinima,
        justificativaPerguntaId: campo.explicacaoPerguntaId,
        justificativa: justificativa || undefined,
      };
    });
}

function elevarNivelRisco(nivelAtual: NivelRisco, nivelMinimo?: NivelRisco): NivelRisco {
  if (!nivelMinimo) return nivelAtual;
  return ORDEM_NIVEL_RISCO[nivelAtual] >= ORDEM_NIVEL_RISCO[nivelMinimo]
    ? nivelAtual
    : nivelMinimo;
}

function identificarAgravantesCriticos(): CalculoRiscoAgravante[] {
  return [];
}

function maxPontuacaoMinima(regras: Array<{ pontuacaoMinima?: number }>): number {
  return regras.reduce((max, regra) => Math.max(max, Number(regra.pontuacaoMinima ?? 0)), 0);
}

export function calcularRiscoFormulario(params: {
  perguntas: PerguntaRiscoCalculo[];
  respostas: Record<string, string>;
  limites?: LimiteRisco[] | null;
  formularioId?: string;
  formularioSystemCode?: string;
  formularioVersao?: number;
  tipoCalculo?: string;
  versaoRegra?: string;
}): CalculoRiscoSnapshot {
  const itens: CalculoRiscoItem[] = [];
  const pisosDasOpcoes: CalculoRiscoRegraCondicional[] = [];
  let total = 0;

  // As regras condicionais e a metodologia são definidas por código de
  // sistema. Para um modelo publicado (UUID), o código vem junto — sem ele a
  // regra "altura x distância" do deslizamento e a regra "fundação
  // inexistente" da edificação jamais seriam aplicadas, e o risco sairia
  // abaixo do que o agente observou em campo.
  const formularioRef = params.formularioSystemCode || params.formularioId;

  for (const pergunta of params.perguntas) {
    if (pergunta.auxiliarCalculo) continue;
    if (pergunta.tipo !== 'cards' && pergunta.tipo !== 'multipla_escolha') continue;
    const respostaId = params.respostas[pergunta.id];
    if (!respostaId) continue;

    const opcao = (pergunta.opcoes || []).find(o => o.id === respostaId);
    if (!opcao) continue;

    const peso = arredondarPontuacaoRisco(Number(opcao.pesoRisco ?? 0));
    const observacaoKey = getObservacaoCondicionalRiscoKey(pergunta.id);
    const observacao = opcaoAcionaObservacaoCondicionalRisco(formularioRef, pergunta as any, respostaId)
      ? params.respostas[observacaoKey]?.trim()
      : undefined;
    total += peso;
    itens.push({
      perguntaId: pergunta.id,
      pergunta: pergunta.texto || pergunta.id,
      respostaId: String(respostaId),
      resposta: opcao.texto || String(respostaId),
      pesoRisco: peso,
      faseId: pergunta.faseId,
      grupo: pergunta.grupo,
      observacao: observacao || undefined,
      observacaoPerguntaId: observacao ? observacaoKey : undefined,
    });

    // Só códigos exatos: um valor desconhecido não pode virar piso por engano.
    const piso = (['r2', 'r3', 'r4'] as const).find(nivel => nivel === opcao.nivelMinimo);
    if (piso) {
      pisosDasOpcoes.push({
        id: `piso_${pergunta.id}`,
        label: pergunta.texto || pergunta.id,
        descricao: 'Esta resposta define um nível mínimo para o resultado.',
        perguntaId: pergunta.id,
        respostaId: String(respostaId),
        resposta: opcao.texto || String(respostaId),
        efeito: `Classifica o resultado em no mínimo ${piso.toUpperCase()}.`,
        nivelMinimo: piso,
        pontuacaoMinima: PONTUACAO_MINIMA_NIVEL[piso],
        justificativaPerguntaId: observacao ? observacaoKey : undefined,
        justificativa: observacao || undefined,
      });
    }
  }

  const limites = params.limites && params.limites.length > 0 ? params.limites : RISCO_0_10_LIMITES;
  const agravantes = identificarAgravantesCriticos();
  const regrasCondicionais = [
    ...identificarRegrasCondicionais({
      formularioId: formularioRef,
      respostas: params.respostas,
    }),
    ...identificarRegrasCondicionaisEstruturais({
      formularioId: formularioRef,
      respostas: params.respostas,
    }),
    ...pisosDasOpcoes,
  ];
  const configuracao = getConfiguracaoFormulario(formularioRef);
  const metodologia = configuracao?.metodologia;
  const teto = metodologia?.escala?.teto ?? RISCO_ESCALA_MAXIMA;
  const somaBruta = arredondarPontuacaoRisco(total);
  const somaMaxima = somaMaximaPossivel(params.perguntas);
  const escalado = metodologia ? null : escalarModeloPersonalizado(somaBruta, somaMaxima, params.limites);
  const pontuacaoBase = escalado?.pontuacao ?? limitarPontuacaoRiscoComTeto(total, teto);
  const pontuacaoMinimaAgravante = maxPontuacaoMinima([...agravantes, ...regrasCondicionais]);
  const pontuacaoTotal = limitarPontuacaoRiscoComTeto(Math.max(pontuacaoBase, pontuacaoMinimaAgravante), teto);
  let nivelRisco = escalado?.nivel ?? calcularNivelRiscoPorPontuacao(pontuacaoTotal, limites);
  // Pelo código de sistema: o modelo publicado usa UUID e perderia o quadro metodológico.
  const resultadoMetodologico = resolverFaixaMetodologica(formularioRef, pontuacaoTotal);
  if (resultadoMetodologico) nivelRisco = resultadoMetodologico.nivelCompatibilidade;
  if (agravantes.some(agravante => agravante.nivelMinimo === 'r4')) {
    nivelRisco = 'r4';
  }
  for (const regra of regrasCondicionais) {
    nivelRisco = elevarNivelRisco(nivelRisco, regra.nivelMinimo);
  }

  const evidencias = formularioRef === FORMULARIO_AVALIACAO_ARVORE_CBMMG_V1
    ? Object.fromEntries([
      'arv_altura_m',
      'arv_especie_aparente',
      'arv_medida_mitigadora_status',
      'arv_medida_mitigadora_descricao',
      'arv_parte_defeituosa',
      'arv_defeito_determinante',
      'arv_diametro_exato_cm',
      'arv_outros_fatores_descricao',
      'arv_decisao_operacional',
      'arv_conduta_recomendada',
      'arv_nao_intervencao_justificativa',
      'arv_reds_numero',
    ].flatMap(key => String(params.respostas[key] ?? '').trim() ? [[key, String(params.respostas[key]).trim()]] : []))
    : undefined;

  return {
    versaoRegra: params.versaoRegra
      || (metodologia
        ? `${metodologia.id}_v${metodologia.versao}`
        : escalado ? REGRA_RISCO_PROPORCIONAL_0_10_V1 : REGRA_RISCO_0_10_V1),
    escala: { min: 0, max: RISCO_ESCALA_MAXIMA },
    formularioId: params.formularioId,
    formularioSystemCode: params.formularioSystemCode,
    formularioVersao: params.formularioVersao,
    tipoCalculo: params.tipoCalculo || 'soma_total',
    pontuacaoBase,
    pontuacaoTotal,
    nivelRisco,
    limites: escalado?.limites ?? limites,
    pontuacaoMaximaPossivel: escalado ? somaMaxima : undefined,
    itens,
    agravantes,
    regrasCondicionais,
    metodologiaId: metodologia?.id,
    metodologiaVersao: metodologia?.versao,
    fonteMetodologica: metodologia?.fonte,
    somaBruta,
    tetoAplicado: teto,
    resultadoCodigo: resultadoMetodologico?.codigo,
    resultadoLabel: resultadoMetodologico?.label,
    resultadoCor: resultadoMetodologico?.cor,
    resultadoConduta: resultadoMetodologico?.conduta,
    evidencias,
  };
}

/**
 * Nas classificações estruturais o texto vem da opção escolhida: o gravado pode
 * ser de uma escala antiga, em que "Risco alto" era R4.
 */
const RESPOSTA_NIVEL_SALVA = /^r[1-4]\s*[—–-]/i;

/**
 * Resposta que é um nível de risco (a classificação do vistoriador na Vistoria Geral, id r1..r4,
 * gravada como "R3 — Risco médio", "R3 — Alto" etc. conforme a versão do app).
 * O texto vem do código do nível; texto livre e respostas que não são nível ficam como estão.
 */
export function respostaNivelDeRisco(respostaId: unknown, resposta: unknown): string {
  const id = String(respostaId ?? '').trim().toLowerCase();
  const texto = String(resposta ?? '');
  if (/^r[1-4]$/.test(id) && RESPOSTA_NIVEL_SALVA.test(texto.trim())) {
    return `${id.toUpperCase()} — ${RISCO_LABELS[id as NivelRisco]}`;
  }
  return texto;
}

function respostaDeRegraSalva(regra: { id?: unknown; respostaId?: unknown; resposta?: unknown }): string {
  const classificacao = ['fundacao_inexistente', 'estrutura_pilares_vigas_inexistente', 'cobertura_inexistente'].includes(String(regra.id))
    ? RESPOSTAS_CLASSIFICACAO_RISCO_ESTRUTURAL[String(regra.respostaId)]
    : undefined;
  return classificacao?.resposta
    ?? respostaNivelDeRisco(regra.respostaId, String(regra.resposta || regra.respostaId || ''));
}

export function parseCalculoRiscoSnapshot(raw: unknown): CalculoRiscoSnapshot | null {
  if (!raw) return null;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object') return null;
    const snapshot = parsed as Partial<CalculoRiscoSnapshot>;
    if (!Array.isArray(snapshot.itens)) return null;
    return {
      versaoRegra: snapshot.versaoRegra || REGRA_RISCO_0_10_V1,
      escala: { min: 0, max: RISCO_ESCALA_MAXIMA },
      formularioId: snapshot.formularioId,
      formularioSystemCode: snapshot.formularioSystemCode
        ? String(snapshot.formularioSystemCode)
        : undefined,
      formularioVersao: snapshot.formularioVersao,
      tipoCalculo: snapshot.tipoCalculo || 'soma_total',
      pontuacaoBase: snapshot.pontuacaoBase !== undefined
        ? limitarPontuacaoRisco(Number(snapshot.pontuacaoBase ?? 0))
        : undefined,
      pontuacaoTotal: limitarPontuacaoRisco(Number(snapshot.pontuacaoTotal ?? 0)),
      nivelRisco: normalizarNivelRisco(snapshot.nivelRisco, 'r1'),
      limites: Array.isArray(snapshot.limites) ? snapshot.limites : RISCO_0_10_LIMITES,
      itens: snapshot.itens.map(item => ({
        perguntaId: String(item.perguntaId || ''),
        pergunta: String(item.pergunta || item.perguntaId || ''),
        respostaId: String(item.respostaId || ''),
        resposta: respostaNivelDeRisco(item.respostaId, String(item.resposta || item.respostaId || '')),
        pesoRisco: arredondarPontuacaoRisco(Number(item.pesoRisco ?? 0)),
        faseId: item.faseId,
        grupo: item.grupo,
        observacao: item.observacao ? String(item.observacao) : undefined,
        observacaoPerguntaId: item.observacaoPerguntaId
          ? String(item.observacaoPerguntaId)
          : undefined,
      })),
      agravantes: Array.isArray(snapshot.agravantes)
        ? snapshot.agravantes.map(agravante => ({
          id: String(agravante.id || ''),
          label: String(agravante.label || ''),
          descricao: String(agravante.descricao || ''),
          perguntaId: String(agravante.perguntaId || ''),
          respostaId: String(agravante.respostaId || ''),
          pontuacaoMinima: limitarPontuacaoRisco(Number(agravante.pontuacaoMinima ?? 0)),
          nivelMinimo: normalizarNivelRisco(agravante.nivelMinimo, 'r4'),
        }))
        : undefined,
      regrasCondicionais: Array.isArray(snapshot.regrasCondicionais)
        ? snapshot.regrasCondicionais.map(regra => ({
          id: String(regra.id || ''),
          label: String(regra.label || ''),
          descricao: String(regra.descricao || '').replace(
            /como risco baixo, médio, alto ou (?:crítico|muito alto)|em um dos quatro níveis: sem risco, risco baixo, médio ou alto/gi,
            'em um dos quatro níveis: risco baixo, médio, alto ou muito alto',
          ),
          perguntaId: String(regra.perguntaId || ''),
          respostaId: String(regra.respostaId || ''),
          resposta: respostaDeRegraSalva(regra),
          efeito: String(regra.efeito || ''),
          nivelMinimo: regra.nivelMinimo ? normalizarNivelRisco(regra.nivelMinimo, 'r1') : undefined,
          pontuacaoMinima: regra.pontuacaoMinima !== undefined
            ? limitarPontuacaoRisco(Number(regra.pontuacaoMinima ?? 0))
            : undefined,
          justificativaPerguntaId: regra.justificativaPerguntaId
            ? String(regra.justificativaPerguntaId)
            : undefined,
          justificativa: regra.justificativa ? String(regra.justificativa) : undefined,
        }))
        : undefined,
      metodologiaId: snapshot.metodologiaId ? String(snapshot.metodologiaId) : undefined,
      metodologiaVersao: snapshot.metodologiaVersao ? String(snapshot.metodologiaVersao) : undefined,
      fonteMetodologica: snapshot.fonteMetodologica ? String(snapshot.fonteMetodologica) : undefined,
      somaBruta: snapshot.somaBruta !== undefined
        ? arredondarPontuacaoRisco(Number(snapshot.somaBruta ?? 0))
        : undefined,
      tetoAplicado: snapshot.tetoAplicado !== undefined
        ? arredondarPontuacaoRisco(Number(snapshot.tetoAplicado ?? RISCO_ESCALA_MAXIMA))
        : undefined,
      pontuacaoMaximaPossivel: snapshot.pontuacaoMaximaPossivel !== undefined
        ? arredondarPontuacaoRisco(Number(snapshot.pontuacaoMaximaPossivel))
        : undefined,
      resultadoCodigo: snapshot.resultadoCodigo ? String(snapshot.resultadoCodigo) : undefined,
      resultadoLabel: snapshot.resultadoLabel ? String(snapshot.resultadoLabel) : undefined,
      resultadoCor: snapshot.resultadoCor ? String(snapshot.resultadoCor) : undefined,
      resultadoConduta: snapshot.resultadoConduta ? String(snapshot.resultadoConduta) : undefined,
      evidencias: snapshot.evidencias && typeof snapshot.evidencias === 'object'
        ? Object.fromEntries(Object.entries(snapshot.evidencias).map(([key, value]) => [key, String(value ?? '')]))
        : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Retorna o label textual do nível de risco.
 * @param nivel — string r1, r2, r3 ou r4
 */
export function riscoLabel(nivel: string): string {
  return RISCO_LABELS[normalizarNivelRisco(nivel)];
}

/**
 * Retorna a cor hex do nível de risco.
 * @param nivel — string r1, r2, r3 ou r4
 */
export function riscoColor(nivel: string): string {
  return RISCO_CORES[normalizarNivelRisco(nivel)];
}

/**
 * Retorna o ícone Feather adequado para o nível de risco.
 * @param nivel — string r1, r2, r3 ou r4
 */
export function riscoIcon(nivel: string): 'check-circle' | 'alert-circle' | 'alert-triangle' {
  const normalizado = normalizarNivelRisco(nivel);
  if (normalizado === 'r4' || normalizado === 'r3') return 'alert-triangle';
  if (normalizado === 'r2') return 'alert-circle';
  return 'check-circle';
}

/**
 * Texto de conduta recomendada por nível de risco.
 */
export function riscoConduta(nivel: string): string {
  const map: Record<NivelRisco, string> = {
    r1: 'A estrutura apresenta condições adequadas. Recomenda-se monitoramento preventivo periódico e manutenção de rotina.',
    r2: 'Foram identificadas irregularidades. Recomenda-se laudo técnico complementar e medidas de reforço estrutural em curto prazo.',
    r3: 'ATENÇÃO: Risco elevado detectado. Recomenda-se interdição preventiva imediata e evacuação até laudo estrutural por engenheiro habilitado.',
    r4: 'EMERGÊNCIA: risco muito alto, com ameaça à vida. Evacuar imediatamente. Acionar defesa civil municipal e corpo de bombeiros. Interdição obrigatória.',
  };
  return map[normalizarNivelRisco(nivel)];
}

/**
 * Risco exibido na revisão de qualidade. `code` só existe na escala R1–R4:
 * metodologias próprias (árvore/CBMMG) mostram apenas o rótulo, e sem nível
 * gravado a tela não afirma nenhum.
 */
export function riscoParaRevisao(params: {
  formularioId?: string | null;
  pontuacao?: number | null;
  nivelRisco?: string | null;
  calculoRisco?: unknown;
}): { code?: NivelRisco; label: string } {
  const apresentacao = resolverApresentacaoRisco(params);
  if (!/^r[1-4]$/.test(apresentacao.codigo)) return { label: apresentacao.label };
  // Fallbacks diferentes só divergem quando o nível é vazio ou desconhecido.
  const semNivel = !parseCalculoRiscoSnapshot(params.calculoRisco)
    && normalizarNivelRisco(params.nivelRisco, 'r1') !== normalizarNivelRisco(params.nivelRisco, 'r4');
  if (semNivel) return { label: 'Risco n/d' };
  return { code: apresentacao.codigo as NivelRisco, label: apresentacao.label };
}

export function resolverApresentacaoRisco(params: {
  formularioId?: string | null;
  pontuacao?: number | null;
  nivelRisco?: string | null;
  calculoRisco?: unknown;
}): ApresentacaoRisco {
  const snapshot = parseCalculoRiscoSnapshot(params.calculoRisco);
  if (snapshot?.resultadoCodigo && snapshot.resultadoLabel) {
    return {
      codigo: snapshot.resultadoCodigo,
      label: /^r[1-4]$/.test(snapshot.resultadoCodigo)
        ? riscoLabel(snapshot.resultadoCodigo)
        : snapshot.resultadoLabel,
      cor: snapshot.resultadoCor || riscoColor(snapshot.nivelRisco),
      conduta: snapshot.resultadoConduta || riscoConduta(snapshot.nivelRisco),
      nivelCompatibilidade: snapshot.nivelRisco,
    };
  }

  const pontuacao = Number(snapshot?.pontuacaoTotal ?? params.pontuacao ?? 0);
  // O código de sistema tem precedência: é ele que identifica a metodologia
  // (ex.: quadro CBMMG da árvore) mesmo quando o modelo publicado usa UUID.
  const formularioId = snapshot?.formularioSystemCode || snapshot?.formularioId || params.formularioId || undefined;
  const metodologica = resolverFaixaMetodologica(formularioId, pontuacao);
  if (metodologica) return metodologica;

  const nivel = normalizarNivelRisco(snapshot?.nivelRisco || params.nivelRisco, 'r1');
  return {
    codigo: nivel,
    label: riscoLabel(nivel),
    cor: riscoColor(nivel),
    conduta: riscoConduta(nivel),
    nivelCompatibilidade: nivel,
  };
}
