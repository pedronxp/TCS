/**
 * Desenhos técnicos — Avaliação de Risco Estrutural (v1 e v2).
 * Cada pergunta é uma cena com quatro estados (0 bom, 1 regular, 2 ruim, 3 péssimo):
 * fissura fina → trinca aberta/deformação → ruptura. Sem sinais de certo/errado.
 */
import { K, XD, XE, YB, type Corpo } from '../desenhoTecnico';

type Cena = (n: number) => Corpo;
const r1 = (v: number) => Math.round(v * 10) / 10;

/* ── Q1 Fundação: parede, baldrame e sapata como um conjunto ── */
const fundacao: Cena = (n) => (t) => {
  const conjunto = (extra = '') => t.area('M66 4H78V50H66Z', 'm') + t.area('M64 50H80V60H78V78H90V86H54V78H66V60H64Z', 'c') + extra;
  let s = t.solo(50);
  if (n === 3) {
    return s + t.tracejado('M66 4H78V50H80V60H78V78H90V86H54V78H66V60H64V50H66Z')
      + `<g transform="rotate(4 54 86)">${conjunto(t.trinca(67.5, 8, 77, 44, 3.2, 5))}</g>`
      + t.seta(98, 62, 98, 82, K.acc, 'acc') + t.rotulo(103, 74, 'recalque', 'start', K.acc);
  }
  s += conjunto();
  if (n === 1) s += t.trinca(70, 51, 73, 59, 0, 3) + t.rotulo(104, 40, 'fissura', 'start', K.acc) + t.chamada('M102 41L75 54');
  if (n === 2) {
    s += t.abertura('M70 86H91Q94 92 82 93.5Q72 92 70 86Z') + t.trinca(67.5, 12, 76, 36, 2, 4)
      + t.rotulo(98, 97, 'vazio sob a sapata', 'start', K.acc) + t.rotulo(84, 22, 'trinca', 'start', K.acc);
  }
  return s;
};

/* ── Q2 Estrutura: pórtico de pilares, viga e laje ── */
const estrutura: Cena = (n) => (t) => {
  const viga = n >= 2 ? `M24 20H136V30H132Q80 ${n === 3 ? 40 : 36} 28 30H24Z` : 'M24 20H136V30H24Z';
  let s = t.solo(86) + t.area('M14 14H146V20H14Z', 'c') + t.area(viga, 'c')
    + t.area('M24 30H32V86H24Z', 'c') + t.area('M128 30H136V86H128Z', 'c');
  if (n === 1) s += t.linha('M74 30v-4M80 30v-5M86 30v-4', t.det ? 'vista' : 'acc', K.acc) + t.rotulo(80, 46, 'fissuras finas', 'middle', K.acc);
  if (n >= 2) {
    const w = n === 3 ? 2.6 : 1.6;
    s += t.tracejado('M28 30H132') + t.trinca(40, 31, 47, 21, w, 3) + t.trinca(120, 31, 113, 21, w, 3);
    if (n === 2) s += t.rotulo(80, 50, 'flecha e trincas', 'middle', K.acc);
  }
  if (n === 3) {
    s += t.abertura('M128 44L133 46L135 54L132 62L128 66Z')
      + t.linha('M130.5 45V65M133 47V61', 'vista', K.tinta) + t.linha('M128.5 50H134M128.5 58H133', 'aux', K.tinta)
      + t.rotulo(88, 60, 'armadura exposta', 'middle', K.acc) + t.chamada('M122 58L129 56');
  }
  return s;
};

/* ── Q3 Alvenaria / vedação: parede em elevação com janela ── */
const alvenaria: Cena = (n) => (t) => {
  // parede de 20 a 124: a faixa da direita fica livre para os rótulos
  const JANELA = t.liso('M56 36H88V58H56Z', K.fundo, 'vista') + t.area('M52 32H92V36H52Z', 'c', 'vista');
  if (n === 3) {
    // ainda em pé: trinca escalonada aberta separa o trecho da direita, que já desaprumou para fora
    const P = 'L100 26L98 36L104 48L102 60L108 72L106 88';
    return t.solo(88) + t.area(`M20 88V16H96${P}Z`, 'm') + JANELA
      + `<g transform="rotate(4 124 88)">${t.area('M96 16H124V88H106L108 72L102 60L104 48L98 36L100 26Z', 'm')}</g>`
      + t.destaque(`M96 16${P}`) + t.trinca(56, 58, 40, 88, 2.6, 5) + t.tracejado('M124 14V88')
      + t.seta(134, 36, 146, 42, K.acc, 'acc') + t.rotulo(158, 10, 'risco de queda', 'end', K.acc) + t.chamada('M134 12L128 22');
  }
  let s = t.solo(88) + t.area('M20 16H124V88H20Z', 'm') + JANELA;
  if (n === 1) s += t.trinca(88, 58, 97, 70, 0, 3) + t.rotulo(130, 70, 'fissura', 'start', K.acc) + t.chamada('M128 68L95 65');
  if (n === 2) {
    s += t.trinca(88, 32, 106, 16, 2.2, 4) + t.trinca(56, 58, 38, 88, 2.6, 5)
      + t.rotulo(130, 44, 'trincas', 'start', K.acc) + t.chamada('M128 42L98 24');
  }
  return s;
};

/* ── Q4 Cobertura / telhado: casa em corte ── */
const TELHA = '#C2A48C';
const cobertura: Cena = (n) => (t) => {
  let s = t.solo(90) + t.area('M30 44H36V90H30Z', 'm') + t.area('M124 44H130V90H124Z', 'm') + t.liso('M30 44H130V46H30Z', '#E4E7E9', 'aux');
  if (n === 3) {
    return s + t.tracejado('M20 47L80 13L140 47') + t.linha('M36 44H124M80 34V38M80 40V44', 'vista')
      + t.liso('M20 47L80 30L140 47L138 49L80 34L22 49Z', TELHA, 'corte') + t.destaque('M20 47L80 30L140 47')
      + t.rotulo(80, 70, 'cobertura cedendo', 'middle', K.acc);
  }
  s += t.linha('M36 44H124M80 17V44M52 44L66 30M108 44L94 30', 'vista');
  if (n === 2) {
    s += t.liso('M20 47L44 33.4V36.9L22 49Z', TELHA, 'corte') + t.liso('M56 26.6L80 13L140 47L138 49L80 17L56 30.2Z', TELHA, 'corte')
      + t.destaque('M44 33.4V36.9M56 26.6V30.2')
      + t.linha('M48 40V88M52 38V88', 'vista', K.aguaL, ' stroke-dasharray="3 3"') + t.liso('M40 90V88.4H62V90Z', K.agua, null)
      + t.rotulo(96, 70, 'telhas faltando', 'middle', K.acc);
  } else {
    s += t.liso('M20 47L80 13L140 47L138 49L80 17L22 49Z', TELHA, 'corte');
  }
  if (n === 1) {
    s += t.liso('M58 46Q66 51 74 46Z', K.agua, null) + t.linha('M58 46Q66 51 74 46', t.det ? 'vista' : 'acc', K.acc)
      + t.liso('M66 54.5a1.5 1.5 0 1 0 0.1 0Z', K.aguaL, null) + t.rotulo(66, 70, 'infiltração', 'middle', K.acc);
  }
  return s;
};

/* ── Q5 Piso / contrapiso, em corte ── */
const piso: Cena = (n) => (t) => {
  let s = t.solo(70) + t.area('M10 20H16V70H10Z', 'm') + t.area('M144 20H150V70H144Z', 'm');
  if (n <= 1) {
    s += t.area('M16 62H144V70H16Z', 'c');
    if (n === 1) s += t.trinca(70, 62, 71, 70, 0, 2) + t.trinca(100, 62, 99, 70, 0, 2) + t.rotulo(85, 50, 'fissuras', 'middle', K.acc);
  } else if (n === 2) {
    s += t.area('M16 62H80V70H16Z', 'c') + t.area('M82 64.5H144V72.5H82Z', 'c')
      + t.abertura('M80 62L82 64.5V72.5L80 70Z') + t.destaque('M80 62L82 64.5') + t.rotulo(81, 50, 'desnível', 'middle', K.acc);
  } else {
    s += t.abertura('M58 70Q80 100 102 70Z') + t.tracejado('M58 62H102')
      + t.area('M16 62H58V70H16Z', 'c') + t.area('M102 62H144V70H102Z', 'c')
      + t.area('M58 62L80 76V82L58 70Z', 'c') + t.area('M80 76L102 62V70L80 82Z', 'c')
      + t.destaque('M58 62L80 76L102 62') + t.rotulo(80, 48, 'afundamento', 'middle', K.acc);
  }
  return s;
};

/* ── Q6 Escadas / circulação: lance em corte ── */
const DEGRAUS = 'M20 88' + 'v-7.5h12.5'.repeat(8);
const escada: Cena = (n) => (t) => {
  let s = t.solo(88) + t.area(`${DEGRAUS}H150V36H124L37 88Z`, 'c');
  const poste = (x: number, y: number, inc = 0) => `<g${inc ? ` transform="rotate(${inc} ${x} ${y})"` : ''}>${t.linha(`M${x} ${y}V${y - 22}`, 'vista')}</g>`;
  s += poste(26, 80.5) + poste(63.5, 58) + poste(101, 35.5, n >= 2 ? 14 : 0) + t.linha('M26 58.5L63.5 36L101 13.5', 'vista');
  if (n === 1) s += t.abertura('M57.5 58h3.5l-3.5 3.2Z') + t.rotulo(96, 74, 'quina lascada', 'middle', K.acc);
  if (n === 2) {
    s += t.abertura('M70 50.5h7.5l-7.5 6Z') + t.trinca(80, 62.4, 83, 55, 1.6, 2)
      + t.destaque('M101 35.5L106.3 14.2') + t.rotulo(116, 74, 'degrau quebrado', 'middle', K.acc);
  }
  if (n === 3) {
    s += t.trinca(80, 63, 83, 47, 3.6, 3) + t.tracejado('M80 62.4L124 36')
      + t.seta(98, 66, 98, 80, K.acc, 'acc') + t.rotulo(128, 60, 'laje rompida', 'middle', K.acc);
  }
  return s;
};

/* ── Q7 Muro de arrimo em corte (giro em torno do pé da base) ── */
const arrimo: Cena = (n) => (t) => {
  const g = [0, 0, 3, 8][n];
  const a = (g * Math.PI) / 180;
  const rot = (x: number, y: number) => [r1(100 + (x - 100) * Math.cos(a) - (y - 90) * Math.sin(a)), r1(90 + (x - 100) * Math.sin(a) + (y - 90) * Math.cos(a))];
  const [bx, by] = rot(70, 24), [cx, cy] = rot(70, 82);
  let s = t.area(`M${XE} 24L${bx} ${by}L${cx} ${cy}V${YB}H${XE}Z`, 's', null) + t.linha(`M${XE} 24L${bx} ${by}`, 'corte')
    + t.area(`M60 82H${XD}V${YB}H60Z`, 's', null) + t.linha(`M100 82H${XD}`, 'corte');
  if (n >= 2) s += t.tracejado('M80 20V84');
  let muro = t.area('M70 24H80V82H70Z', 'c') + t.area('M60 82H100V90H60Z', 'c');
  if (n === 1) muro += t.trinca(80, 48, 75, 54, 0, 2);
  if (n === 2) muro += t.trinca(80, 76, 74, 80, 1.6, 2);
  if (n === 3) muro += t.trinca(80, 74, 70, 81, 3, 3);
  s += `<g${g ? ` transform="rotate(${g} 100 90)"` : ''}>${muro}</g>`;
  if (n === 1) s += t.rotulo(110, 50, 'fissura', 'start', K.acc);
  if (n === 2) s += t.rotulo(112, 50, 'desaprumo', 'start', K.acc);
  if (n === 3) s += t.abertura('M40 24L42 34L44 24Z') + t.rotulo(116, 50, 'tombamento', 'start', K.acc);
  return s;
};

/* ── Q8 Fachada / revestimento: parede em corte, com passeio ── */
const REV = '#E6E1D6';
const fachada: Cena = (n) => (t) => {
  let s = t.solo(88) + t.area('M96 4H108V88H96Z', 'm') + t.pessoa(136, 88, 24);
  if (n === 2) {
    s += t.liso('M108 4H111V28Q117 40 111 52V88H108V52Q114 40 108 28Z', REV, 'vista')
      + t.abertura('M108 28Q114 40 108 52Z') + t.destaque('M111 28Q117 40 111 52') + t.rotulo(52, 40, 'descolamento', 'middle', K.acc);
  } else if (n === 3) {
    const caco = (d: string) => t.liso(d, REV, null) + t.destaque(d);
    s += t.liso('M108 4H111V26H108Z', REV, 'vista') + t.liso('M108 46H111V88H108Z', REV, 'vista')
      + caco('M118 52l4 -2 1 5 -4 1Z') + caco('M122 68l5 1 -1 4 -4 -1Z') + caco('M116 84l6 -2 1 4H116Z')
      + t.seta(126, 40, 126, 60, K.acc, 'acc') + t.rotulo(52, 40, 'queda de material', 'middle', K.acc);
  } else {
    s += t.liso('M108 4H111V88H108Z', REV, 'vista');
    if (n === 1) s += t.trinca(108, 28, 112, 33, 0, 2) + t.trinca(108, 50, 112, 55, 0, 2) + t.rotulo(52, 40, 'fissuras no reboco', 'middle', K.acc);
  }
  return s;
};

/* ── Q9 Drenagem / águas pluviais: beiral, calha e condutor ── */
const drenagem: Cena = (n) => (t) => {
  let s = t.solo(84) + t.area('M20 30H26V84H20Z', 'm') + t.area('M100 30H106V84H100Z', 'm')
    + t.liso('M14 32L60 8L118 34L116 36L60 12L16 34Z', TELHA, 'corte');
  if (n <= 2) {
    s += t.linha('M114 34V39H122V34', 'corte') + t.liso('M117.5 39H120.5V80H117.5Z', '#E4E7E9', 'vista')
      + t.area('M122 84H134V92H122Z', 'c', 'vista') + t.liso('M124 84H132V89H124Z', K.fundo, null);
  }
  if (n <= 1) s += t.liso('M115 36H121V38.5H115Z', K.agua, null) + t.linha('M119 41V80', 'vista', K.aguaL);
  if (n === 0) s += t.rotulo(63, 62, 'calha e condutor', 'middle');
  if (n === 1) s += t.liso('M125 46a1.3 1.3 0 1 0 0.1 0ZM126 54a1.3 1.3 0 1 0 0.1 0Z', K.aguaL, null) + t.destaque('M122 34V37') + t.rotulo(63, 62, 'gotejamento', 'middle', K.acc);
  if (n === 2) {
    s += t.area('M114.5 34Q118 31 121.5 34V38.5H114.5Z', 'f', null) + t.destaque('M114 34V39H122V34')
      + t.linha('M122 36Q127 46 126 82', 'vista', K.aguaL) + t.liso('M106 84V82.6H138V84Z', K.agua, null)
      + t.rotulo(63, 62, 'calha entupida', 'middle', K.acc);
  }
  if (n === 3) {
    s += t.linha('M118 36Q121 52 112 82', t.det ? 'corte' : 'acc', K.aguaL) + t.liso('M106 84V82.6H124V84Z', K.agua, null)
      + t.abertura('M104 84Q110 92 118 84Z') + t.rotulo(63, 62, 'sem calha', 'middle', K.acc);
  }
  return s;
};

/* ── Q10 Talude / encosta próxima à casa ── */
const talude: Cena = (n) => (t) => {
  const casa = t.casa(8, 80, 30, 22);
  if (n === 3) {
    return t.area(`M${XE} 80H44Q52 70 62 66L84 50L102 42L106 34H112L116 26H${XD}V${YB}H${XE}Z`, 's') + casa
      + t.tracejado('M60 80L110 26H116') + t.destaque('M112 34L116 26') + t.tracejado('M116 26Q112 80 44 80', 'acc', K.acc)
      + t.seta(70, 58, 54, 66, K.acc, 'acc') + t.rotulo(58, 16, 'escorregamento', 'middle', K.acc);
  }
  if (n === 2) {
    return t.area(`M${XE} 80H54Q60 74 66 73.5L110 26H${XD}V${YB}H${XE}Z`, 's') + casa
      + t.abertura('M120 26L122 38L124 26Z') + t.destaque('M54 80Q60 74 66 73.5') + t.arvore(86, 52, 24, 7, -12)
      + t.rotulo(58, 16, 'trinca e estufamento', 'middle', K.acc);
  }
  let s = t.area(`M${XE} 80H60L110 26H${XD}V${YB}H${XE}Z`, 's') + casa;
  if (n === 1) s += t.trinca(122, 26, 123, 33, 0, 2) + t.rotulo(58, 16, 'trinca fina', 'middle', K.acc);
  return s;
};

const quatro = (prefixo: string, cena: Cena, nomes = ['bom', 'regular', 'ruim', 'pessimo']) =>
  Object.fromEntries(nomes.map((nome, i) => [`${prefixo}_${nome}`, cena(i)]));

export const EST_CORPOS: Record<string, Corpo> = {
  ...quatro('est_q1', fundacao),
  ...quatro('est_q2', estrutura),
  ...quatro('est_q3', alvenaria),
  ...quatro('est_q4', cobertura),
  ...quatro('est_q5', piso),
  ...quatro('est_q6', escada),
  ...quatro('est_q7', arrimo),
  ...quatro('est_q8', fachada),
  ...quatro('est_q9', drenagem),
  ...quatro('est_q10', talude, ['estavel', 'leve', 'moderado', 'critico']),
};

/** "Inexistente": o elemento tracejado, sobre o terreno. */
const inexistente = (cena: Cena, chao: number): Corpo => (t) => t.solo(chao) + cena(0)(t.comoFantasma());

export const EST_FORM_CORPOS: Record<string, Corpo> = {
  inex_est_fundacao: (t) => t.solo(50) + t.area('M66 4H78V50H66Z', 'm') + t.comoFantasma().area('M64 50H80V60H78V78H90V86H54V78H66V60H64Z', 'c'),
  inex_est_estrutura: inexistente(estrutura, 86),
  inex_est_alvenaria: inexistente(alvenaria, 88),
  inex_est_cobertura: (t) => t.solo(90) + t.area('M30 44H36V90H30Z', 'm') + t.area('M124 44H130V90H124Z', 'm')
    + t.comoFantasma().linha('M20 47L80 13L140 47M36 44H124M80 17V44'),
  inex_est_piso: (t) => t.solo(70) + t.area('M10 20H16V70H10Z', 'm') + t.area('M144 20H150V70H144Z', 'm')
    + t.comoFantasma().area('M16 62H144V70H16Z', 'c'),
  inex_est_escada: inexistente(escada, 88),
  inex_est_muro_arrimo: inexistente(arrimo, 82),
  inex_est_fachada: (t) => t.solo(88) + t.area('M96 4H108V88H96Z', 'm') + t.comoFantasma().area('M108 4H111V88H108Z', 'c'),
  inex_est_drenagem: (t) => t.solo(84) + t.area('M20 30H26V84H20Z', 'm') + t.area('M100 30H106V84H100Z', 'm')
    + t.liso('M14 32L60 8L118 34L116 36L60 12L16 34Z', TELHA, 'corte')
    + t.comoFantasma().linha('M114 34V39H122V34M117.5 39H120.5V80H117.5ZM122 84H134V92H122Z'),
  inex_est_talude: (t) => t.solo(80) + t.casa(8, 80, 30, 22) + t.comoFantasma().linha('M60 80L110 26H200'),
};
