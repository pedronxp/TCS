/**
 * Desenhos técnicos — Avaliação de Árvore (v1).
 * item1: alvo dentro da zona de queda (raio = altura da árvore, tracejado).
 * item2: grau do defeito no tronco, com a seção transversal ao lado (cavidade × circunferência).
 * item3: diâmetro da parte defeituosa, com cota.
 */
import { K, XD, XE, YB, type Corpo, type Traco } from '../desenhoTecnico';
import { carro } from './ponte';

const S = `V${YB}H${XE}Z`;
const CHAO = 84;

/** Árvore grande: tronco de largura l, copa em nuvem. */
const arvoreGrande = (t: Traco, x: number, h: number, l: number, extra = '', inclinacao = 0) => {
  const topo = CHAO - h;
  const tronco = `M${x - l / 2 - 2} ${CHAO}Q${x - l / 2} ${CHAO - 10} ${x - l / 2} ${CHAO - 18}L${x - l / 3} ${topo + 24}H${x + l / 3}L${x + l / 2} ${CHAO - 18}Q${x + l / 2} ${CHAO - 10} ${x + l / 2 + 2} ${CHAO}Z`;
  const copa = `M${x - 26} ${topo + 24}a10 10 0 0 1 4 -16a12 12 0 0 1 16 -8a12 12 0 0 1 18 0a12 12 0 0 1 16 8a10 10 0 0 1 4 16q-26 8 -58 0Z`;
  return `<g${inclinacao ? ` transform="rotate(${inclinacao} ${x} ${CHAO})"` : ''}>`
    + t.liso(copa, K.veg, 'vista').replace(`stroke="${K.tinta}"`, `stroke="${K.vegL}"`) + t.liso(tronco, K.madeira, 'corte') + extra + '</g>';
};
const chao = (t: Traco) => t.area(`M${XE} ${CHAO}H${XD}${S}`, 's');
/** Zona de queda: arco de raio = altura, centrado no pé da árvore. */
const zona = (t: Traco, x: number, r: number) => t.tracejado(`M${x - r} ${CHAO}A${r} ${r} 0 0 1 ${x + r} ${CHAO}`, 'aux', K.acc);

const item1 = (alvo: 0 | 1 | 2 | 3): Corpo => (t) => {
  let s = chao(t) + zona(t, 40, 66) + arvoreGrande(t, 40, 66, 8);
  if (alvo === 0) s += t.casa(122, CHAO, 30, 24) + t.cotaH(92, 40, 106, K.acc) + t.rotulo(122, 22, 'alvo fora da zona', 'middle');
  if (alvo === 1) s += t.pessoa(84, CHAO, 26) + t.liso(`M60 ${CHAO}H120V${CHAO + 2}H60Z`, K.pav, null) + t.rotulo(124, 22, 'passagem eventual', 'middle', K.acc);
  if (alvo === 2) s += carro(t, 70, CHAO) + t.casa(110, CHAO, 34, 26) + t.rotulo(130, 22, 'bens', 'middle', K.acc);
  if (alvo === 3) {
    s += t.casa(76, CHAO, 40, 30) + t.pessoa(126, CHAO, 26) + t.pessoa(136, CHAO, 18) + t.pessoa(62, CHAO, 26)
      + t.rotulo(126, 22, 'ocupação contínua', 'middle', K.acc);
  }
  return s;
};

/** Seção transversal do tronco (vista de cima): fração f da área perdida pela cavidade. */
const secao = (t: Traco, cx: number, cy: number, r: number, f: number, rachado = false) => {
  const madeira = t.liso(`M${cx - r} ${cy}A${r} ${r} 0 1 0 ${cx + r} ${cy}A${r} ${r} 0 1 0 ${cx - r} ${cy}Z`, K.madeira, 'corte');
  const rc = Math.round(r * Math.sqrt(f) * 10) / 10;
  const cav = f ? t.abertura(`M${cx - rc} ${cy + r - rc - 1}A${rc} ${rc} 0 1 0 ${cx + rc} ${cy + r - rc - 1}A${rc} ${rc} 0 1 0 ${cx - rc} ${cy + r - rc - 1}Z`) : '';
  return madeira + t.linha(`M${cx - r * 0.55} ${cy}A${r * 0.55} ${r * 0.55} 0 1 0 ${cx + r * 0.55} ${cy}A${r * 0.55} ${r * 0.55} 0 1 0 ${cx - r * 0.55} ${cy}`, 'aux', '#8D6E4A')
    + cav + (rachado ? t.destaque(`M${cx} ${cy - r}L${cx + 2} ${cy - r * 0.3}L${cx - 1} ${cy + r * 0.2}`) : '');
};

const item2 = (grau: 0 | 1 | 2 | 3): Corpo => (t) => {
  // grau 0 = baixo … 3 = extremamente alto
  const galhoSeco = t.linha('M28 30l-8 -8m4 4l-6 2M60 28l8 -10m-4 5l6 1', 'corte', '#8D6E4A');
  let tronco = '';
  if (grau === 1) tronco = t.abertura('M41 62q-3 5 0 10q3 -5 0 -10Z');
  if (grau === 2) tronco = t.abertura('M40 56q-5 9 0 18q5 -9 0 -18Z') + t.trinca(44, 40, 46, 54, 0, 3);
  if (grau === 3) tronco = t.abertura('M41 50q-7 13 0 28q7 -15 0 -28Z') + t.trinca(46, 34, 48, 76, 2.4, 5);
  let s = chao(t) + arvoreGrande(t, 44, 70, 12, tronco, grau === 3 ? 6 : 0);
  if (grau === 0) s += galhoSeco + t.rotulo(122, 34, 'galhos secos, copa rala', 'middle', K.acc);
  if (grau > 0) {
    const f = [0, 0.12, 0.33, 0.55][grau];
    s += secao(t, 118, 56, 20, f, grau === 3) + t.linha('M52 64L96 58', 'aux', K.aux)
      + t.rotulo(118, 22, ['', 'cavidade pequena', 'cavidade > 30%', 'tronco degradado'][grau], 'middle', K.acc);
  }
  if (grau === 3) s += t.tracejado(`M44 ${CHAO}V${CHAO - 70}`);
  return s;
};

const item3 = (faixa: 0 | 1 | 2): Corpo => (t) => {
  // faixa 0 = > 51 cm (tronco), 1 = 10 a 51 cm (galho grosso), 2 = < 10 cm (galho fino)
  let s = chao(t) + t.pessoa(140, CHAO, 34);
  if (faixa === 0) {
    s += arvoreGrande(t, 60, 76, 26, t.abertura('M52 60q-4 10 2 18h8q4 -10 -2 -18Z'))
      + t.cotaH(70, 46, 74, K.acc, true) + t.rotulo(110, 44, 'maior que 51 cm', 'middle', K.acc);
  }
  if (faixa === 1) {
    s += arvoreGrande(t, 50, 76, 14) + t.liso('M54 44L104 28L106 34L56 52Z', K.madeira, 'corte') + t.trinca(76, 38, 78, 44, 1.6, 2)
      + t.cotaV(110, 28, 36, K.acc, true) + t.rotulo(106, 18, '10 a 51 cm', 'middle', K.acc);
  }
  if (faixa === 2) {
    s += arvoreGrande(t, 50, 76, 14) + t.linha('M56 40L96 30', 'corte', '#8D6E4A') + t.destaque('M84 33L96 30')
      + t.rotulo(104, 18, 'menor que 10 cm', 'middle', K.acc);
  }
  return s;
};

export const ARV_CORPOS: Record<string, Corpo> = {
  arv_item1_nenhum_alvo: item1(0),
  arv_item1_pessoas_ocasional: item1(1),
  arv_item1_bens_propriedades: item1(2),
  arv_item1_pessoas_frequente: item1(3),
  arv_item2_baixo: item2(0),
  arv_item2_moderado: item2(1),
  arv_item2_alto: item2(2),
  arv_item2_extremamente_alto: item2(3),
  arv_item3_maior_51: item3(0),
  arv_item3_entre_10_51: item3(1),
  arv_item3_menor_10: item3(2),
};
