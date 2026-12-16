/**
 * Desenhos técnicos — Inspeção de Bueiro e Drenagem (v1).
 * Três vistas: elevação da cabeceira (estado, obstrução, material), corte longitudinal do
 * aterro com o tubo (capacidade, erosão, juntas, efeito na via) e cenas de exposição/acesso.
 */
import { K, XD, XE, YB, type Corpo, type Traco } from '../desenhoTecnico';

type E = 0 | 1 | 2 | 3;
const S = `V${YB}H${XE}Z`;
const r1 = (v: number) => Math.round(v * 10) / 10;
const ESCURO = '#37474F';

/* ── Elevação da cabeceira: tubo Ø 36 em (80, 68) ── */
const cabeceira = (t: Traco, parede = 'M40 40H120V92H40Z') =>
  t.area(`M${XE} 24H${XD}${S}`, 's', null) + t.liso(`M${XE} 16H${XD}V24H${XE}Z`, K.pav, null) + t.linha(`M${XE} 24H${XD}`, 'corte')
  + t.area(parede, 'c') + `<circle cx="80" cy="68" r="18" fill="${ESCURO}"/>` + t.linha('M62 68A18 18 0 1 0 98 68A18 18 0 1 0 62 68Z', 'corte')
  + t.liso(`M${XE} 92H${XD}V${YB}H${XE}Z`, K.agua, null);
/** Segmento do círculo do tubo abaixo da cota yc (material dentro da seção). */
const segmento = (yc: number) => { const h = r1(Math.sqrt(18 * 18 - (yc - 68) ** 2)); return `M${r1(80 - h)} ${yc}A18 18 0 ${yc < 68 ? 1 : 0} 0 ${r1(80 + h)} ${yc}Z`; };
const SEDIMENTO = '#C9B08F';
const lixo = (t: Traco, x: number, y: number) => t.fantasma ? '' : `<rect x="${x}" y="${y}" width="6" height="3.6" fill="#fff" stroke="${K.tinta}" stroke-width="${t.det ? 0.7 : 1.2}"/>`;

const q1 = (e: E): Corpo => (t) => {
  if (e === 3) {
    return cabeceira(t, 'M40 92V40H66L72 50L64 58L70 66L60 74L64 92Z') + t.area('M96 40H120V92H92L98 74L90 62L96 52Z', 'c')
      + t.area('M66 92l4 -10 10 2 6 -8 8 6 -2 10Z', 'c', 'aux') + t.area('M60 50Q80 40 100 52L96 60Q80 50 64 58Z', 's', null)
      + t.destaque('M66 40L72 50L64 58L70 66L60 74L64 92M96 40L96 52L90 62L98 74L92 92') + t.rotulo(80, 33, 'ruptura', 'middle', K.acc);
  }
  let s = cabeceira(t);
  if (e === 1) s += t.trinca(44, 46, 52, 54, 0, 3) + lixo(t, 70, 80) + t.liso('M104 86h8v6h-8Z', '#B9C3C8', null) + t.rotulo(80, 33, 'desgaste', 'middle', K.acc);
  if (e === 2) s += t.trinca(100, 40, 110, 70, 2.4, 4) + t.abertura('M40 84H48L44 92H40Z') + t.rotulo(80, 33, 'dano localizado', 'middle', K.acc);
  return s;
};

const q2 = (e: E): Corpo => (t) => {
  let s = cabeceira(t);
  if (e === 1) s += t.liso(segmento(82), SEDIMENTO, null) + t.linha('M70 82l4 -2M84 81l3 2', 'vista', K.vegL) + lixo(t, 76, 79) + t.destaque(segmento(82));
  if (e === 2) s += t.liso(segmento(62), SEDIMENTO, null) + t.linha('M64 70h32M66 78h28', 'aux', '#7A5C48') + lixo(t, 74, 64) + t.destaque(segmento(62));
  if (e === 3) {
    s += `<circle cx="80" cy="68" r="18" fill="${SEDIMENTO}"/>` + t.linha('M64 60h32M62 68h36M64 76h32', 'aux', '#7A5C48') + lixo(t, 72, 62) + lixo(t, 84, 70)
      + t.destaque('M62 68A18 18 0 1 0 98 68A18 18 0 1 0 62 68Z')
      + t.liso(`M${XE} 44H40V92H120V44H${XD}V92H${XE}Z`, K.agua, null, ' opacity="0.6"') + t.linha(`M${XE} 44H40M120 44H${XD}`, 'vista', K.aguaL)
      + t.nivel(20, 44) + t.rotulo(144, 38, 'água retida', 'middle', K.aguaL);
  }
  return s + (e > 0 ? t.rotulo(80, 33, ['', 'leve', 'parcial', 'total'][e], 'middle', K.acc) : '');
};

const q5 = (e: E): Corpo => (t) => {
  let s = cabeceira(t);
  if (e === 1) s += t.area('M100 92Q106 84 114 86Q118 88 120 92Z', 'f') + t.rotulo(80, 33, 'acúmulo pontual', 'middle', K.acc);
  if (e === 2) s += t.area(segmento(72), 'f', null) + t.linha('M63 76H97M64 82H96', 'aux', K.soloH) + t.destaque(segmento(72)) + t.rotulo(80, 33, 'assoreamento', 'middle', K.acc);
  if (e === 3) {
    s += t.area(segmento(74), 'f', null) + t.linha('M56 54L104 80M58 76L106 56M66 48L92 90', t.det ? 'corte' : 'acc', K.madeira)
      + t.destaque('M62 68A18 18 0 1 0 98 68A18 18 0 1 0 62 68Z') + t.rotulo(80, 33, 'galhos e detritos', 'middle', K.acc);
  }
  return s;
};

/* ── Corte longitudinal: aterro da via com o tubo (y 58–70) ── */
const aterro = (t: Traco, aguaMontante = 66, extra = '') =>
  t.liso(`M${XE} ${aguaMontante}H20V70H${XE}Z`, K.agua, null)
  + t.area(`M${XE} 70H20L46 30H114L140 70H${XD}${S}`, 's') + t.liso('M46 28H114V30H46Z', K.pav, null)
  + t.area('M14 58H146V61H14ZM14 70H146V73H14Z', 'c', 'vista') + t.liso('M14 61H146V70H14Z', ESCURO, null) + extra;

const q3 = (e: E): Corpo => (t) => {
  const nivelTubo = [66, 62, 61, 61][e];
  const montante = [66, 57, 30, 26][e];
  let s = aterro(t, montante) + t.liso(`M14 ${nivelTubo}H146V70H14Z`, K.agua, null) + t.seta(96, nivelTubo + 2, 116, nivelTubo + 2, K.aguaL);
  if (e <= 1) s += t.linha(`M${XE} ${montante}H${e ? 27 : 20}`, 'vista', K.aguaL) + t.nivel(-10, montante);
  if (e === 1) s += t.destaque(`M${XE} 57H27`) + t.rotulo(14, 46, 'retenção', 'middle', K.acc);
  if (e === 2) {
    s += t.liso('M40 28H80V26H40Z', K.agua, null) + t.linha(`M${XE} 30H46`, 'vista', K.aguaL)
      + t.seta(50, 23, 72, 23, K.acc, 'acc') + t.rotulo(90, 14, 'água sobre a via', 'middle', K.acc);
  }
  if (e === 3) {
    s += t.liso(`M${XE} 26H120L150 70H${XD}V74H140L114 30V28H46Z`, K.agua, null, ' opacity="0.8"')
      + t.seta(50, 22, 80, 22, K.acc, 'acc') + t.seta(120, 34, 136, 56, K.acc, 'acc') + t.casa(156, 70, 26, 20)
      + t.rotulo(80, 12, 'fluxo fora do dispositivo', 'middle', K.acc);
  }
  return s;
};

const q4 = (e: E): Corpo => (t) => {
  const saida = [
    `M140 70H${XD}`, `M140 70H150Q156 78 162 70H${XD}`, `M138 70Q130 66 124 52L114 30M140 70Q150 84 164 70H${XD}`,
    `M110 30L118 40Q124 52 132 60L140 76Q152 90 168 70H${XD}`,
  ][e];
  let s = t.liso(`M${XE} 66H20V70H${XE}Z`, K.agua, null);
  const perfil = [
    `M${XE} 70H20L46 30H114L140 70H${XD}${S}`, `M${XE} 70H20L46 30H114L140 70H150Q156 78 162 70H${XD}${S}`,
    `M${XE} 70H20L46 30H114L124 52Q130 66 138 70Q150 84 164 70H${XD}${S}`,
    `M${XE} 70H20L46 30H110L118 40Q124 52 132 60L140 76Q152 90 168 70H${XD}${S}`,
  ][e];
  s += t.area(perfil, 's') + t.liso(`M46 28H${e === 3 ? 108 : 114}V30H46Z`, K.pav, null)
    + t.area(`M14 58H${e === 3 ? 154 : 146}V61H14ZM14 70H${e === 3 ? 154 : 146}V73H14Z`, 'c', 'vista') + t.liso(`M14 61H${e === 3 ? 154 : 146}V70H14Z`, ESCURO, null)
    + t.liso(`M14 66H${e === 3 ? 154 : 146}V70H14Z`, K.agua, null);
  if (e) s += t.destaque(saida.replace(`H${XD}`, '')) + (e >= 2 ? t.tracejado('M114 30L140 70') : '');
  if (e === 3) s += t.trinca(104, 28, 106, 36, 2, 2);
  return s + (e ? t.rotulo(60, 14, ['', 'erosão leve na saída', 'erosão perto da via', 'solapamento do aterro'][e], 'middle', K.acc) : t.rotulo(60, 14, 'saída estável', 'middle'));
};

const q6 = (e: E): Corpo => (t) => {
  // tubo em segmentos com juntas, enterrado
  let s = t.solo(30) + t.liso(`M${XE} 22H${XD}V30H${XE}Z`, K.fundo, null);
  const seg = (x: number, dy = 0, rot = 0) => `<g${rot ? ` transform="rotate(${rot} ${x + 16} ${60 + dy})"` : dy ? ` transform="translate(0 ${dy})"` : ''}>`
    + t.area(`M${x} 50H${x + 32}V54H${x}ZM${x} 66H${x + 32}V70H${x}Z`, 'c', 'vista') + t.liso(`M${x} 54H${x + 32}V66H${x}Z`, ESCURO, null) + '</g>';
  s += seg(-6) + seg(28) + seg(96) + seg(130);
  if (e === 3) {
    s += t.area('M62 50H94V70H62Z', 's', null) + t.area('M62 66L70 58L78 64L86 56L94 66V70H62Z', 'c', 'vista') + t.destaque('M62 50L70 58L78 64L86 56L94 50')
      + t.area('M70 30L66 50H90L86 30Z', 's', null) + t.abertura('M72 30Q78 38 84 30Z') + t.rotulo(80, 14, 'colapso do tubo', 'middle', K.acc);
  } else {
    s += seg(62, e === 2 ? 5 : 0);
    if (e === 1) s += t.trinca(70, 50, 74, 54, 0, 2) + t.rotulo(80, 14, 'fissura superficial', 'middle', K.acc);
    if (e === 2) s += t.destaque('M62 55V59M94 55V59') + t.trinca(80, 55, 84, 59, 1.6, 2) + t.rotulo(80, 14, 'junta deslocada', 'middle', K.acc);
  }
  return s;
};

const q7 = (e: E): Corpo => (t) => {
  const topo = ['M46 30H114', 'M46 30H114', 'M46 30H66Q74 38 84 30H114', 'M46 30H64L70 44H92L98 30H114'][e];
  let s = t.liso(`M${XE} 66H20V70H${XE}Z`, K.agua, null) + t.area(`M${XE} 70H20L${topo.slice(1)}L140 70H${XD}${S}`, 's')
    + t.area('M14 58H146V61H14ZM14 70H146V73H14Z', 'c', 'vista') + t.liso('M14 61H146V70H14Z', ESCURO, null);
  s += e < 2 ? t.liso('M46 28H114V30H46Z', K.pav, null) : t.liso('M46 28H64V30H46ZM98 28H114V30H98Z', K.pav, null);
  if (e === 1) s += t.liso('M58 30V28.4H76V30Z', K.agua, null) + t.destaque('M58 28.4H76') + t.rotulo(80, 14, 'poça na via', 'middle', K.acc);
  if (e === 2) s += t.destaque('M66 30Q74 38 84 30') + t.rotulo(80, 14, 'abatimento do pavimento', 'middle', K.acc);
  if (e === 3) s += t.destaque('M64 30L70 44H92L98 30') + t.area('M70 44l6 4 10 -2 6 4V50H70Z', 'f', null) + t.rotulo(80, 14, 'via rompida', 'middle', K.acc);
  return s;
};

/* ── Exposição e acesso ── */
const pequenaCabeceira = (t: Traco) => t.area('M58 70H90V90H58Z', 'c', 'vista') + `<circle cx="74" cy="80" r="7" fill="${ESCURO}"/>`;
const q8 = (e: E): Corpo => (t) => {
  let s = t.area(`M${XE} 70H52V94H96V70H${XD}${S}`, 's') + t.liso('M52 88H96V94H52Z', K.agua, null) + pequenaCabeceira(t);
  if (e === 0) s += t.arvore(20, 70, 26, 8) + t.arvore(130, 70, 22, 7);
  if (e === 1) s += t.pessoa(116, 70, 22) + t.arvore(20, 70, 26, 8);
  if (e === 2) s += t.casa(102, 70, 40, 30) + t.liso(`M${XE} 68H50V70H${XE}Z`, K.pav, null) + t.pessoa(30, 70, 22);
  if (e === 3) s += t.casa(-6, 70, 36, 28) + t.casa(100, 70, 30, 26) + t.casa(134, 70, 30, 26) + t.pessoa(40, 70, 22) + t.pessoa(48, 70, 16)
    + t.destaque(`M${XE} 66H${XD}`) + t.rotulo(80, 30, 'acesso principal', 'middle', K.acc);
  return s;
};

const q9 = (e: E): Corpo => (t) => {
  if (e === 0) return t.solo(80) + t.area('M70 60H110V80H70Z', 'c', 'vista') + `<circle cx="90" cy="70" r="7" fill="${ESCURO}"/>` + t.pessoa(40, 80, 24) + t.destaque('M50 84H70');
  if (e === 1) {
    return t.solo(80) + t.area('M70 60H110V80H70Z', 'c', 'vista') + `<circle cx="90" cy="70" r="7" fill="${ESCURO}"/>` + t.pessoa(40, 80, 24)
      + t.liso('M124 80L128 64H132L136 80Z', K.acc, null) + t.liso('M126.5 72H133.5V75H126.5Z', '#fff', null) + t.rotulo(130, 50, 'sinalização', 'middle', K.acc);
  }
  if (e === 2) {
    return t.area(`M${XE} 24H40L90 80H${XD}${S}`, 's') + t.liso(`M90 74H${XD}V80H90Z`, K.agua, null) + t.area('M96 60H130V80H96Z', 'c', 'vista')
      + t.pessoa(20, 24, 22) + t.destaque('M40 24L90 80') + t.rotulo(126, 36, 'talude e água', 'middle', K.acc);
  }
  return t.area(`M${XE} 24H60V96H${XD}${S}`, 's') + t.liso(`M60 72H${XD}V96H60Z`, K.agua, null) + t.linha(`M60 72H${XD}`, 'vista', K.aguaL)
    + t.abertura('M44 24L46 36L48 24Z') + t.destaque('M60 24V96') + t.cotaV(70, 24, 96, K.acc) + t.seta(100, 82, 130, 82, K.aguaL, 'acc')
    + t.rotulo(118, 40, 'queda, correnteza, colapso', 'middle', K.acc);
};

const quatro = (prefixo: string, nomes: string[], cena: (e: E) => Corpo) =>
  Object.fromEntries(nomes.map((n, i) => [`${prefixo}_${n}`, cena(i as E)]));

export const BUE_CORPOS: Record<string, Corpo> = {
  ...quatro('bue_q1', ['integro', 'desgaste', 'dano_relevante', 'ruptura'], q1),
  ...quatro('bue_q2', ['sem_obstrucao', 'obstrucao_leve', 'obstrucao_parcial', 'obstrucao_total'], q2),
  ...quatro('bue_q3', ['capacidade_adequada', 'capacidade_reduzida', 'transbordamento_local', 'sem_capacidade'], q3),
  ...quatro('bue_q4', ['sem_erosao', 'erosao_leve', 'erosao_proxima', 'erosao_ativa'], q4),
  ...quatro('bue_q5', ['sem_material', 'material_pontual', 'assoreamento_relevante', 'bloqueio_por_material'], q5),
  ...quatro('bue_q6', ['estrutura_integra', 'fissura_desgaste', 'deslocamento_parcial', 'colapso_estrutural'], q6),
  ...quatro('bue_q7', ['sem_efeito', 'acumulo_local', 'dano_pavimento', 'ruptura_via'], q7),
  ...quatro('bue_q8', ['sem_alvo', 'alvo_eventual', 'imovel_ou_via', 'infraestrutura_essencial'], q8),
  ...quatro('bue_q9', ['acesso_facil', 'acesso_condicionado', 'acesso_dificil', 'acesso_inseguro'], q9),
};
