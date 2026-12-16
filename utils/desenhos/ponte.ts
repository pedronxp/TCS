/**
 * Desenhos técnicos — Inspeção de Ponte e Passarela (v1).
 * Elevação da ponte (encontros, pilar central, tabuleiro e guarda-corpo) e detalhes do
 * tabuleiro, do guarda-corpo, do concreto e do apoio.
 */
import { K, XD, XE, YB, type Corpo, type Traco } from '../desenhoTecnico';

type E = 0 | 1 | 2 | 3;
const S = `V${YB}H${XE}Z`;

/** Veículo de passeio em elevação, rodas no chão y. */
export const carro = (t: Traco, x: number, y: number) => t.fantasma ? '' :
  t.liso(`M${x} ${y - 4}V${y - 9}L${x + 5} ${y - 9}L${x + 9} ${y - 14}H${x + 19}L${x + 23} ${y - 9}H${x + 28}V${y - 4}Z`, '#B0BEC5', 'vista')
  + `<circle cx="${x + 7}" cy="${y - 3}" r="3" fill="${K.tinta}"/><circle cx="${x + 22}" cy="${y - 3}" r="3" fill="${K.tinta}"/>`;

const guardaCorpo = (t: Traco, y: number, x1 = 14, x2 = 146, passo = 14) => {
  let d = `M${x1} ${y - 8}H${x2}M${x1} ${y - 4}H${x2}`;
  for (let x = x1; x <= x2; x += passo) d += `M${x} ${y}V${y - 8}`;
  return t.linha(d, 'aux');
};

/** Elevação: margens, água, pilar central, encontros, tabuleiro (deck) e guarda-corpo. */
const ponte = (t: Traco, o: { deck?: string; pilar?: string; agua?: number; extra?: string } = {}) =>
  t.agua(o.agua ?? 64, YB, 150) + t.area(`M${XE} 44H24L40 80H120L136 44H${XD}${S}`, 's')
  + (o.pilar ?? t.area('M76 34H84V80H76Z', 'c') + t.area('M68 80H92V86H68Z', 'c'))
  + t.area('M10 34H24V44H10ZM136 34H150V44H136Z', 'c')
  + t.area(o.deck ?? 'M8 28H152V34H8Z', 'c') + (o.deck ? '' : guardaCorpo(t, 28)) + (o.extra ?? '');

const q1 = (e: E): Corpo => (t) => {
  if (e === 3) {
    return ponte(t, {
      pilar: `<g transform="rotate(7 80 86)">${t.area('M76 34H84V80H76Z', 'c')}${t.area('M68 80H92V86H68Z', 'c')}</g>`,
      deck: 'M8 28H72L82 38L80 44L70 34H8ZM152 28H90L84 40L88 42L94 34H152Z',
    }) + t.tracejado('M8 28H152') + t.destaque('M72 28L82 38M90 28L84 40') + t.rotulo(80, 14, 'instabilidade', 'middle', K.acc);
  }
  let s = ponte(t);
  if (e === 1) s += t.trinca(78, 44, 81, 52, 0, 2) + t.liso('M40 34h10v2h-10ZM110 34h8v2h-8Z', '#B9A08A', null) + t.rotulo(80, 14, 'desgaste', 'middle', K.acc);
  if (e === 2) s += t.abertura('M76 46L81 48L80 56L76 58Z') + t.linha('M78 45V59', 'vista') + t.trinca(120, 28, 122, 34, 1.4, 2) + t.rotulo(80, 14, 'dano localizado', 'middle', K.acc);
  return s;
};

/* ── Q2 Tabuleiro: laje entre dois apoios, em corte longitudinal ── */
const q2 = (e: E): Corpo => (t) => {
  const laje = [
    `M${XE} 40H${XD}V50H${XE}Z`, `M${XE} 40H${XD}V50H${XE}Z`,
    `M${XE} 40H64Q80 46 96 40H${XD}V50H96Q80 56 64 50H${XE}Z`,
    `M${XE} 40H70L74 46L70 50H${XE}ZM${XD} 40H90L86 47L91 50H${XD}Z`,
  ][e];
  let s = t.agua(92, YB, 150) + t.area('M8 50H20V100H8ZM140 50H152V100H140Z', 'c') + t.area(laje, 'c')
    + t.linha(e === 2 ? `M${XE} 40H64Q80 46 96 40H${XD}` : `M${XE} 40H${XD}`, 'corte', K.pav);
  if (e === 1) s += t.trinca(50, 40, 51, 44, 0, 2) + t.trinca(96, 40, 95, 45, 0, 2) + t.trinca(120, 40, 121, 43, 0, 2) + t.rotulo(80, 26, 'desgaste e fissuras leves', 'middle', K.acc);
  if (e === 2) s += t.tracejado('M64 40H96') + t.destaque('M64 40Q80 46 96 40') + t.rotulo(80, 26, 'deformação local', 'middle', K.acc);
  if (e === 3) s += t.destaque('M70 40L74 46L70 50M90 40L86 47L91 50') + t.seta(80, 44, 80, 72, K.acc, 'acc') + t.rotulo(80, 26, 'buraco aberto', 'middle', K.acc);
  return s;
};

/* ── Q3 Guarda-corpo, visto ao longo do tabuleiro ── */
const q3 = (e: E): Corpo => (t) => {
  let s = t.agua(92, YB, 150) + t.area(`M${XE} 60H${XD}V68H${XE}Z`, 'c') + t.pessoa(28, 60, 34);
  const trechos: [number, number][] = e === 2 ? [[-36, 76], [108, 196]] : e === 3 ? [[-36, 60], [124, 196]] : [[-36, 196]];
  for (const [a, b] of trechos) s += t.linha(`M${a} 38H${b}M${a} 48H${b}`, 'vista');
  for (let x = -36; x <= 196; x += 16) {
    if (e === 3 && x > 60 && x < 124) continue;
    if (e === 2 && x === 92) { s += `<g transform="rotate(-18 ${x} 60)">${t.destaque(`M${x} 60V38`)}</g>`; continue; }
    s += t.linha(`M${x} 60V38`, 'vista');
  }
  if (e === 1) s += t.liso('M40 37h3v2.5h-3ZM74 47h3v2.5h-3ZM118 37h3v2.5h-3ZM154 47h3v2.5h-3Z', K.acc, null) + t.rotulo(80, 26, 'corrosão', 'middle', K.acc);
  if (e === 2) s += t.destaque('M76 38V48M108 38V48') + t.rotulo(80, 26, 'trecho solto', 'middle', K.acc);
  if (e === 3) s += t.destaque('M60 38V60M124 38V60') + t.cotaV(92, 68, 92, K.acc) + t.rotulo(80, 26, 'sem proteção', 'middle', K.acc);
  return s;
};

/* ── Q4 Concreto: viga e pilar em elevação ── */
const q4 = (e: E): Corpo => (t) => {
  let s = t.area(`M${XE} 24H${XD}V44H${XE}Z`, 'c') + t.area('M66 44H94V100H66Z', 'c');
  if (e === 1) s += t.trinca(40, 44, 42, 36, 0, 2) + t.trinca(118, 44, 117, 37, 0, 2) + t.rotulo(80, 14, 'fissuras finas', 'middle', K.acc);
  if (e === 2) {
    s += t.trinca(30, 44, 36, 28, 1.8, 3) + t.abertura('M66 60L74 62L72 72L66 74Z') + t.linha('M69 61V73', 'vista')
      + t.liso('M70 74h2v10h-2Z', '#B9733F', null) + t.rotulo(80, 14, 'trinca e desplacamento', 'middle', K.acc);
  }
  if (e === 3) {
    s += t.abertura('M66 54L80 52L92 58L90 80L78 86L66 82Z') + t.linha('M70 52V88M78 52V88M86 54V86', 'vista') + t.linha('M67 62H91M67 72H90', 'aux')
      + t.trinca(108, 44, 122, 24, 3, 4) + t.rotulo(80, 14, 'armadura exposta e perda de seção', 'middle', K.acc);
  }
  return s;
};

/* ── Q5 Deformação e alinhamento ── */
const q5 = (e: E): Corpo => (t) => {
  if (e === 0) return ponte(t) + t.tracejado('M8 26H152') + t.rotulo(80, 14, 'alinhado', 'middle');
  const f = [0, 2.5, 7, 0][e];
  if (e === 3) {
    return ponte(t, {
      pilar: `<g transform="rotate(10 80 86)">${t.area('M76 34H84V80H76Z', 'c')}${t.area('M68 80H92V86H68Z', 'c')}</g>`,
      deck: 'M8 28H80L84 42L82 48L78 34H8ZM152 28H92L90 38H152Z',
    }) + t.tracejado('M8 28H152M80 34V86') + t.destaque('M8 28H80L84 42M92 28L90 38') + t.rotulo(80, 14, 'inclinação grave', 'middle', K.acc);
  }
  return ponte(t, { deck: `M8 28Q44 ${28 + f} 80 ${28 + f}Q116 ${28 + f} 152 28V34Q116 ${34 + f} 80 ${34 + f}Q44 ${34 + f} 8 34Z`, pilar: t.area(`M76 ${34 + f}H84V80H76Z`, 'c') + t.area('M68 80H92V86H68Z', 'c') })
    + t.tracejado('M8 28H152') + t.destaque(`M8 28Q44 ${28 + f} 80 ${28 + f}Q116 ${28 + f} 152 28`)
    + t.rotulo(80, 14, e === 1 ? 'desalinhamento sutil' : 'deformação visível', 'middle', K.acc);
};

/* ── Q6 Apoio: pilar e sapata no leito ── */
const q6 = (e: E): Corpo => (t) => {
  const base = t.agua(46, YB, 20) + t.area(`M${XE} 76H${XD}${S}`, 's', null) + t.linha(`M${XE} 76H58M102 76H${XD}`, 'corte');
  const pilar = (extra = '') => t.area('M70 10H90V76H70Z', 'c') + t.area('M58 76H102V86H58Z', 'c') + extra;
  if (e === 3) {
    return base + t.abertura('M56 86Q80 100 104 86Z') + `<g transform="rotate(6 102 86)">${pilar()}</g>` + t.tracejado('M70 10V76M58 86H102')
      + t.rotulo(130, 30, 'perda de apoio', 'middle', K.acc);
  }
  if (e === 2) return base + `<g transform="rotate(2.5 102 86)">${pilar(t.trinca(70, 40, 84, 54, 2, 3))}</g>` + t.tracejado('M70 10V76') + t.rotulo(128, 30, 'deslocamento', 'middle', K.acc);
  return base + pilar(e === 1 ? t.trinca(72, 22, 76, 28, 0, 2) + t.abertura('M90 60L86 62L90 66Z') : '') + (e === 1 ? t.rotulo(128, 30, 'desgaste', 'middle', K.acc) : '');
};

/* ── Q7 Erosão junto ao apoio (água em 30, leito em 66) ── */
const q7 = (e: E): Corpo => (t) => {
  const leito = [
    `M${XE} 66H${XD}${S}`, `M${XE} 66H16Q28 72 40 66H${XD}${S}`,
    `M${XE} 66H44Q52 74 60 73V80H100V73Q108 74 116 66H${XD}${S}`, `M${XE} 66H40Q50 84 58 86H102Q110 84 120 66H${XD}${S}`,
  ][e];
  let s = t.agua(30, YB, 20) + t.area(leito, 's');
  if (e === 3) s += t.abertura('M58 80H102V86H58Z');
  s += t.area('M72 0H88V70H72Z', 'c') + t.area('M60 70H100V80H60Z', 'c');
  if (e === 1) s += t.destaque('M16 66Q28 72 40 66') + t.rotulo(28, 82, 'erosão local', 'middle', K.acc);
  if (e === 2) s += t.destaque('M44 66Q52 74 60 73M100 73Q108 74 116 66') + t.rotulo(136, 54, 'fundação exposta', 'middle', K.acc) + t.chamada('M128 58L104 72');
  if (e === 3) {
    s += t.destaque('M40 66Q50 84 58 86H102Q110 84 120 66') + t.linha('M48 40L70 62M54 60L70 46M44 52L66 54', t.det ? 'corte' : 'acc', K.madeira)
      + t.rotulo(136, 50, 'solapamento', 'middle', K.acc);
  }
  return s;
};

/* ── Q8 Uso ── */
const q8 = (e: E): Corpo => (t) => {
  let s = ponte(t);
  if (e === 0) s += t.pessoa(40, 28, 16);
  if (e === 1) s += t.pessoa(30, 28, 16) + t.pessoa(110, 28, 16) + carro(t, 56, 28);
  if (e === 2) s += t.pessoa(18, 28, 16) + t.pessoa(26, 28, 15) + carro(t, 36, 28) + carro(t, 70, 28) + t.pessoa(108, 28, 16) + t.pessoa(118, 28, 16) + t.pessoa(128, 28, 16);
  if (e === 3) {
    s += t.pessoa(18, 28, 16) + t.pessoa(28, 28, 10) + t.pessoa(46, 28, 15) + carro(t, 60, 28) + t.pessoa(100, 28, 16) + t.pessoa(110, 28, 10)
      + t.pessoa(120, 28, 16) + t.destaque('M8 26H152') + t.rotulo(80, 8, 'rota essencial', 'middle', K.acc);
  }
  return s;
};

const quatro = (prefixo: string, nomes: string[], cena: (e: E) => Corpo) =>
  Object.fromEntries(nomes.map((n, i) => [`${prefixo}_${n}`, cena(i as E)]));

export const PON_CORPOS: Record<string, Corpo> = {
  ...quatro('pon_q1', ['boa', 'desgaste', 'dano_relevante', 'instabilidade'], q1),
  ...quatro('pon_q2', ['tabuleiro_integro', 'desgaste_superficial', 'deformacao_local', 'ruptura_tabuleiro'], q2),
  ...quatro('pon_q3', ['protecao_integra', 'protecao_desgastada', 'protecao_incompleta', 'queda_livre'], q3),
  ...quatro('pon_q4', ['sem_dano_concreto', 'fissura_leve', 'trinca_desplacamento', 'dano_estrutural_grave'], q4),
  ...quatro('pon_q5', ['alinhamento_normal', 'desalinhamento_sutil', 'deformacao_visivel', 'inclinacao_grave'], q5),
  ...quatro('pon_q6', ['apoio_integro', 'desgaste_apoio', 'dano_apoio', 'perda_apoio'], q6),
  ...quatro('pon_q7', ['margem_estavel', 'erosao_inicial', 'erosao_proxima_apoio', 'solapamento_apoio'], q7),
  ...quatro('pon_q8', ['uso_baixo', 'uso_moderado', 'uso_intenso', 'uso_vulneravel'], q8),
};
