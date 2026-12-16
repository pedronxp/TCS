/**
 * Desenhos técnicos — Risco de Incêndio em Vegetação (v1).
 * Elevação do terreno com a vegetação: verde (haste ereta, folha) × seca (haste quebrada,
 * cor palha). A forma muda junto com a cor, então o estado não depende só da cor.
 * A pergunta das pessoas expostas (q6) usa inund_q6, como no formulário.
 */
import { K, XD, XE, YB, type Corpo, type Traco } from '../desenhoTecnico';
import { chama } from './vistoriaGeral';

type E = 0 | 1 | 2 | 3;
const S = `V${YB}H${XE}Z`;
const CHAO = 80;
const SECO = '#B8955A';
const FUMACA = '#B0BEC5';

/** Touceira de capim: verde = hastes eretas; seca = hastes tombadas e quebradas. */
const capim = (t: Traco, x: number, h: number, seco: boolean, y = CHAO) => {
  if (t.fantasma) return '';
  const d = seco
    ? `M${x - 4} ${y}L${x - 6} ${y - h * 0.6}L${x - 9} ${y - h * 0.8}M${x} ${y}L${x + 1} ${y - h}L${x + 5} ${y - h * 0.8}M${x + 4} ${y}L${x + 8} ${y - h * 0.55}L${x + 11} ${y - h * 0.6}`
    : `M${x - 4} ${y}Q${x - 6} ${y - h * 0.5} ${x - 7} ${y - h * 0.85}M${x} ${y}V${y - h}M${x + 4} ${y}Q${x + 6} ${y - h * 0.5} ${x + 7} ${y - h * 0.85}`;
  return t.linha(d, t.det ? 'vista' : 'corte', seco ? SECO : K.vegL);
};
/** Faixa contínua de vegetação seca (combustível) entre x1 e x2, altura h. */
const faixa = (t: Traco, x1: number, x2: number, h: number, y = CHAO) => {
  if (t.fantasma) return '';
  let d = `M${x1} ${y}`;
  for (let x = x1; x < x2; x += 6) d += `L${x + 3} ${y - h}L${x + 6} ${y - h * 0.55}`;
  return t.liso(`${d}L${x2} ${y}Z`, '#E9D7A8', null) + t.linha(d, t.det ? 'vista' : 'corte', SECO);
};
const fumaca = (t: Traco, x: number, y: number, s = 1) =>
  t.linha(`M${x} ${y}q${-6 * s} ${-6 * s} 0 ${-12 * s}q${6 * s} ${-6 * s} 0 ${-12 * s}q${8 * s} ${-4 * s} ${6 * s} ${-12 * s}`, 'acc', FUMACA);
const chao = (t: Traco, y = CHAO) => t.area(`M${XE} ${y}H${XD}${S}`, 's') ;

const q1 = (e: E): Corpo => (t) => {
  let s = chao(t);
  if (e === 0) s += t.arvore(30, CHAO, 40, 12) + capim(t, 70, 10, false) + capim(t, 96, 12, false) + capim(t, 124, 10, false) + t.arvore(140, CHAO, 30, 9);
  if (e === 1) s += capim(t, 30, 12, true) + faixa(t, 50, 130, 12) + capim(t, 146, 12, true) + t.rotulo(80, 50, 'vegetação seca, sem fogo', 'middle');
  if (e === 2) s += faixa(t, 20, 140, 10) + chama(t, 76, CHAO - 4, 14) + fumaca(t, 76, CHAO - 20) + t.rotulo(110, 40, 'foco e fumaça', 'middle', K.acc);
  if (e === 3) {
    s += faixa(t, 100, 170, 10) + chama(t, 20, CHAO, 26) + chama(t, 44, CHAO, 32) + chama(t, 68, CHAO, 24) + chama(t, 88, CHAO, 16)
      + fumaca(t, 36, CHAO - 34, 1.3) + t.seta(100, 56, 128, 56, K.acc, 'acc') + t.rotulo(116, 44, 'propagação', 'middle', K.acc);
  }
  return s;
};

const q2 = (e: E): Corpo => (t) => {
  let s = chao(t);
  const xs = [14, 38, 62, 86, 110, 134];
  // quantos tufos secos em cada estado
  const secos = [0, 2, 5, 6][e];
  xs.forEach((x, i) => { s += capim(t, x, 14, i >= xs.length - secos); });
  if (e === 3) s = chao(t) + faixa(t, XE, XD, 16);
  if (e === 1) s += t.cotaH(56, 100, 144, K.acc) + t.rotulo(122, 46, 'trecho seco', 'middle', K.acc);
  if (e === 3) s += t.rotulo(80, 46, 'seca, leve e contínua', 'middle', K.acc);
  return s;
};

const q3 = (e: E): Corpo => (t) => {
  let s = chao(t);
  if (e === 0) s += capim(t, 40, 8, true) + capim(t, 112, 8, true);
  if (e === 1) s += faixa(t, 20, 50, 10) + faixa(t, 100, 132, 10);
  if (e === 2) s += faixa(t, 6, 154, 12);
  if (e === 3) {
    s += faixa(t, XE, 118, 22) + t.linha('M30 72L52 64M70 74L94 66M60 66l6 -6', 'corte', K.madeira) + t.casa(122, CHAO, 34, 26)
      + t.cotaV(8, 58, 80, K.acc) + t.rotulo(60, 44, 'mato alto junto à casa', 'middle', K.acc);
  }
  return s;
};

const q4 = (e: E): Corpo => (t) => {
  if (e === 2) {
    // declive e vento a favor
    let s = t.area(`M${XE} 92L${XD} 40${S}`, 's');
    for (let x = 60; x <= 150; x += 18) s += capim(t, x, 12, true, Math.round(92 - (x + 40) * (52 / 240)));
    s += chama(t, 30, 77, 22) + chama(t, 48, 73, 18)
      + t.seta(20, 30, 56, 30, K.medio, 'acc') + t.seta(30, 40, 62, 40, K.medio, 'acc') + t.seta(80, 52, 120, 40, K.acc, 'acc')
      + t.rotulo(42, 18, 'vento', 'middle') + t.rotulo(120, 26, 'declive', 'middle', K.acc);
    return s;
  }
  let s = chao(t);
  if (e === 0) s += chama(t, 50, CHAO, 16) + faixa(t, 40, 60, 4) + capim(t, 110, 10, false) + capim(t, 134, 10, false) + t.cotaH(70, 62, 100) + t.rotulo(81, 60, 'sem continuidade', 'middle');
  if (e === 1) s += chama(t, 26, CHAO, 20) + faixa(t, 36, 150, 10) + t.seta(60, 56, 120, 56, K.acc, 'acc') + t.rotulo(90, 44, 'combustível contínuo', 'middle', K.acc);
  if (e === 3) {
    s += chama(t, 14, CHAO, 30) + chama(t, 40, CHAO, 36) + chama(t, 66, CHAO, 28) + faixa(t, 80, 118, 10) + t.casa(120, CHAO, 36, 28)
      + t.seta(70, 40, 110, 40, K.acc, 'acc') + t.seta(80, 50, 112, 50, K.acc, 'acc') + t.rotulo(60, 20, 'avanço para a ocupação', 'middle', K.acc);
  }
  return s;
};

const q5 = (e: E): Corpo => (t) => {
  let s = chao(t) + faixa(t, 50, 110, 8) + chama(t, 70, CHAO, 22) + chama(t, 90, CHAO, 16);
  if (e === 0) s += t.arvore(140, CHAO, 30, 9) + t.arvore(20, CHAO, 26, 8);
  if (e === 1) s += t.casa(-4, CHAO, 34, 26) + t.seta(104, 56, 140, 56, K.acc, 'acc') + t.rotulo(122, 44, 'fogo se afasta', 'middle', K.acc);
  if (e === 2) s += t.casa(116, CHAO, 40, 30) + t.cotaH(92, 100, 116, K.acc) + t.rotulo(60, 40, 'imóvel próximo', 'middle', K.acc);
  if (e === 3) s += t.casa(100, CHAO, 44, 32) + chama(t, 108, CHAO - 32, 12) + fumaca(t, 124, CHAO - 46) + t.rotulo(56, 30, 'casa atingida', 'middle', K.acc);
  return s;
};

/** Viatura de combate em elevação (rodas no chão y). */
const viatura = (t: Traco, x: number, y: number, w = 40) => t.fantasma ? '' :
  t.liso(`M${x} ${y - 4}V${y - 18}H${x + w * 0.7}V${y - 14}H${x + w * 0.78}L${x + w * 0.9} ${y - 18}H${x + w}V${y - 4}Z`, '#ECEFF1', 'vista')
  + t.liso(`M${x + 2} ${y - 16}h${w * 0.6}v2h${-w * 0.6}Z`, K.acc, null)
  + `<circle cx="${x + w * 0.2}" cy="${y - 3}" r="3.4" fill="${K.tinta}"/><circle cx="${x + w * 0.82}" cy="${y - 3}" r="3.4" fill="${K.tinta}"/>`;

const q7 = (e: E): Corpo => (t) => {
  let s = chao(t) + chama(t, 140, CHAO, 22);
  if (e === 0) s += t.liso(`M${XE} 78H124V80H${XE}Z`, K.pav, null) + viatura(t, 30, 78) + t.seta(76, 66, 116, 66, K.medio, 'acc') + t.rotulo(64, 44, 'rota livre', 'middle');
  if (e === 1) s += t.liso(`M${XE} 78H60V80H${XE}Z`, K.pav, null) + viatura(t, 6, 78, 30) + t.pessoa(78, CHAO, 22) + t.seta(86, 66, 120, 66, K.medio, 'acc') + t.rotulo(80, 30, 'só a pé ou veículo menor', 'middle');
  if (e === 2) {
    s = t.area(`M${XE} 84H40L84 44H${XD}V${YB}H${XE}Z`, 's') + chama(t, 140, 44, 22) + viatura(t, 0, 84, 34) + t.arvore(62, 64, 26, 9, -6) + t.arvore(76, 51, 24, 8, -6)
      + t.destaque('M40 84L84 44') + t.rotulo(120, 76, 'encosta e mata', 'middle', K.acc);
  }
  if (e === 3) {
    s = chao(t) + t.liso(`M${XE} 78H${XD}V80H${XE}Z`, K.pav, null) + viatura(t, -2, 78, 32) + chama(t, 64, CHAO, 26) + chama(t, 86, CHAO, 30) + chama(t, 108, CHAO, 24)
      + chama(t, 140, CHAO, 26) + fumaca(t, 146, 56) + t.rotulo(72, 18, 'fogo sobre a via de acesso', 'middle', K.acc);
  }
  return s;
};

const q9 = (e: E): Corpo => (t) => {
  // vegetação à esquerda, casa à direita; aceiro = faixa de solo exposto entre as duas
  const larg = [44, 30, 12, 0][e];
  const fimVeg = 112 - larg;
  let s = chao(t) + faixa(t, XE, fimVeg, 14) + t.casa(116, CHAO, 40, 30);
  if (e === 1) s += capim(t, 96, 12, true) + faixa(t, 84, 92, 10);
  if (larg) s += t.liso(`M${fimVeg} 80H112V81.5H${fimVeg}Z`, SECO, null) + t.cotaH(74, fimVeg, 112, e >= 2 ? K.acc : undefined, e <= 1);
  s += t.rotulo(e === 3 ? 60 : fimVeg / 2 + 30, 40, ['aceiro largo', 'aceiro com falhas', 'aceiro estreito', 'mato até a casa'][e], 'middle', e ? K.acc : undefined);
  return s;
};

const quatro = (prefixo: string, nomes: string[], cena: (e: E) => Corpo) =>
  Object.fromEntries(nomes.map((n, i) => [`${prefixo}_${n}`, cena(i as E)]));

export const INC_CORPOS: Record<string, Corpo> = {
  ...quatro('inc_q1', ['sem_fogo', 'vegetacao_suscetivel', 'fumaca_ou_foco', 'fogo_propagando'], q1),
  ...quatro('inc_q2', ['vegetacao_umida', 'secamento_local', 'vegetacao_seca', 'material_extremamente_seco'], q2),
  ...quatro('inc_q3', ['baixo', 'moderado', 'alto', 'muito_alto'], q3),
  ...quatro('inc_q4', ['propagacao_limitada', 'propagacao_direcionada', 'propagacao_facilitada', 'propagacao_rapida'], q4),
  ...quatro('inc_q5', ['sem_exposicao', 'alvo_distante', 'imoveis_proximos', 'alvo_ameacado'], q5),
  ...quatro('inc_q7', ['acesso_bom', 'acesso_limitado', 'acesso_dificil', 'sem_acesso_seguro'], q7),
  ...quatro('inc_q9', ['manutencao_adequada', 'manutencao_parcial', 'sem_aceiro_suficiente', 'area_sem_controle'], q9),
};
