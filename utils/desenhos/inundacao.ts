/**
 * Desenhos técnicos — Risco de Inundação (v1).
 * Escala da casa: 1 m = 20 unidades (porta ≈ 2,1 m). Ver utils/desenhoTecnico.ts.
 */
import { K, XD, XE, YB, type Corpo, type Traco } from '../desenhoTecnico';

const S = `V${YB}H${XE}Z`;

/** Rua em corte: pista em 84, meio-fio e calçada em 80, casa à direita. */
const rua = (t: Traco, casa = true) =>
  t.area(`M${XE} 84H96V80H${XD}${S}`, 's', null) + t.liso(`M${XE} 84H96V86H${XE}Z`, K.pav, null)
  + t.linha(`M${XE} 84H96V80H${XD}`, 'corte') + t.area('M96 80h4v8h-4Z', 'c', 'vista')
  + (casa ? t.casa(112, 80, 40, 34) : '');
const fluxo = (t: Traco, ...setas: [number, number, number, number][]) => setas.map(([a, b, c, d]) => t.seta(a, b, c, d, K.acc, 'acc')).join('');

/* ── Q1 Condição hídrica ── */
const q1 = (estado: 0 | 1 | 2 | 3): Corpo => (t) => {
  if (estado === 0) return rua(t) + t.rotulo(48, 60, 'sem água', 'middle');
  if (estado === 1) {
    return rua(t) + t.liso(`M${XE} 84V78H96V84Z`, K.agua, null) + t.linha(`M${XE} 78H96`, 'vista', K.aguaL) + t.nivel(20, 78)
      + t.destaque(`M${XE} 78H96`) + t.rotulo(56, 66, 'água parada', 'middle', K.acc);
  }
  if (estado === 2) {
    return t.area(`M${XE} 92Q-10 92 10 80L40 72H${XD}${S}`, 's') + t.casa(100, 72, 40, 30)
      + t.tracejado(`M${XE} 86H14`, 'vista', K.aguaL)
      + t.liso(`M${XE} 62H${XD}V72H40L10 80Q-10 92 ${XE} 92Z`, K.agua, null, ' opacity="0.85"') + t.linha(`M${XE} 62H${XD}`, 'vista', K.aguaL)
      + t.nivel(150, 62) + t.seta(60, 70, 60, 50, K.acc, 'acc') + t.rotulo(26, 48, 'nível subindo', 'middle', K.acc) + t.rotulo(12, 97, 'leito', 'middle');
  }
  return t.area(`M${XE} 50L${XD} 92${S}`, 's') + t.liso(`M${XE} 45L${XD} 87V92L${XE} 50Z`, K.agua, null)
    + t.linha(`M${XE} 45L${XD} 87`, 'vista', K.aguaL)
    + fluxo(t, [6, 47, 30, 55.5], [48, 61.5, 72, 70], [92, 76.5, 116, 85])
    + t.liso('M58 60l8 2.8M64 58.8l-2 4', K.madeira, null) + t.linha('M58 60l8 2.8M64 58.8l-2 4', 'vista', K.madeira)
    + t.rotulo(110, 50, 'correnteza forte', 'middle', K.acc);
};

/* ── Q2 Altura da lâmina d'água (porta = 2,1 m) ── */
const q2 = (y: number | null, rotulo = '', sobe = false): Corpo => (t) => {
  let s = t.solo(82) + t.area('M66 82H134V88H66Z', 'c', 'vista') + t.casa(70, 82, 60, 60);
  if (y !== null) {
    s += t.liso(`M${XE} ${y}H${XD}V82H${XE}Z`, K.agua, null, ' opacity="0.85"') + t.linha(`M${XE} ${y}H${XD}`, 'vista', K.aguaL)
      + t.nivel(154, y) + t.destaque(`M${XE} ${y}H${XD}`)
      + t.cotaV(14, y, 82, K.acc) + t.rotulo(20, y - 6, rotulo, 'start', K.acc);
    if (sobe) s += t.seta(142, y - 4, 142, y - 22, K.acc, 'acc');
  }
  return s;
};

/* ── Q3 Escoamento: rua, boca de lobo e galeria em corte ── */
const q3 = (estado: 0 | 1 | 2 | 3): Corpo => (t) => {
  const tubo = [86, 84, 80, 80][estado];
  let s = t.area(`M${XE} 70H100V66H${XD}${S}`, 's', null) + t.liso(`M${XE} 70H100V72H${XE}Z`, K.pav, null)
    + t.linha(`M${XE} 70H100M118 66H${XD}`, 'corte')
    + t.area(`M100 66H118V92H100Z`, 'c', 'vista') + t.liso('M103 70H115V89H103Z', K.fundo, null)
    + t.area(`M115 78H${XD}V92H115Z`, 'c', 'vista') + t.liso(`M115 80H${XD}V89H115Z`, K.fundo, null)
    + t.liso(`M115 ${tubo}H${XD}V89H103V${tubo}Z`, K.agua, null) + t.linha('M100 70H103', 'corte');
  if (estado === 0) {
    s += t.liso('M78 70V68.6H100V70Z', K.agua, null) + t.seta(84, 66, 102, 74, K.aguaL) + t.seta(124, 86, 144, 86, K.aguaL)
      + t.destaque('M103 70V89H115') + t.rotulo(40, 52, 'boca de lobo livre', 'middle', K.acc);
  }
  if (estado === 1) {
    s += t.liso('M40 70V67H100V70Z', K.agua, null) + t.linha('M40 67H100', 'vista', K.aguaL) + t.seta(124, 86, 136, 86, K.aguaL)
      + t.destaque('M40 67H100') + t.rotulo(56, 52, 'retenção', 'middle', K.acc);
  }
  if (estado === 2) {
    s += t.liso(`M${XE} 70V66.5H100V70Z`, K.agua, null) + t.liso('M103 70H115V89H103Z', K.agua, null) + t.linha(`M${XE} 66.5H100`, 'vista', K.aguaL)
      + t.seta(109, 76, 109, 60, K.acc, 'acc') + t.rotulo(56, 52, 'água retorna', 'middle', K.acc);
  }
  if (estado === 3) {
    s += t.liso(`M${XE} 70V60H150V66H100V70Z`, K.agua, null) + t.liso('M103 70H115V89H103Z', K.agua, null) + t.linha(`M${XE} 60H150`, 'vista', K.aguaL)
      + t.area('M99 70Q104 64 110 66Q116 64 119 67V70Z', 'f', null) + t.destaque('M99 70Q104 64 110 66Q116 64 119 67')
      + t.seta(120, 62, 146, 62, K.acc, 'acc') + t.rotulo(56, 50, 'transbordando', 'middle', K.acc);
  }
  return s + t.rotulo(150, 98, 'galeria', 'end');
};

/* ── Q4 Terreno / área de escoamento ── */
const q4 = (estado: 0 | 1 | 2 | 3): Corpo => (t) => {
  if (estado === 0) {
    return t.area(`M${XE} 90Q20 88 50 62Q70 40 100 40H${XD}${S}`, 's') + t.casa(108, 40, 32, 24)
      + t.liso(`M${XE} 90V84H6Q14 88 20 89Z`, K.agua, null) + t.nivel(-8, 84)
      + t.cotaV(150, 40, 84, K.acc) + t.tracejado('M14 84H154') + t.rotulo(146, 66, 'acima da água', 'end', K.acc);
  }
  if (estado === 1) {
    return t.area(`M${XE} 46L40 50L60 76H100L120 50L${XD} 46${S}`, 's') + t.casa(68, 76, 24, 18)
      + t.liso('M55.4 70H104.6L100 76H60Z', K.agua, null) + t.linha('M55.4 70H104.6', 'vista', K.aguaL)
      + t.seta(28, 45, 52, 62, K.aguaL, 'acc') + t.seta(132, 45, 108, 62, K.aguaL, 'acc')
      + t.destaque('M40 50L60 76H100L120 50') + t.rotulo(80, 30, 'ponto baixo', 'middle', K.acc);
  }
  if (estado === 2) {
    return t.agua(82, YB, -12) + t.area(`M${XE} 96Q-10 96 6 76L20 70H${XD}${S}`, 's') + t.casa(90, 70, 36, 26)
      + t.tracejado(`M${XE} 60H150`, 'acc', K.acc) + t.rotulo(52, 54, 'cota de cheia', 'middle', K.acc) + t.rotulo(8, 95, 'rio', 'middle');
  }
  return t.area(`M${XE} 40Q40 60 80 74Q100 80 ${XD} 84${S}`, 's') + t.casa(112, 79.6, 30, 22)
    + t.liso(`M${XE} 36Q40 56 80 70Q96 75 112 76.5V79.6Q96 79 80 74Q40 60 ${XE} 40Z`, K.agua, null)
    + fluxo(t, [0, 46, 24, 54], [44, 59, 68, 67], [84, 71, 106, 76]) + t.rotulo(56, 40, 'caminho da água', 'middle', K.acc);
};

/* ── Q5 Erosão da margem perto da casa ── */
const q5 = (estado: 0 | 1 | 2 | 3): Corpo => (t) => {
  const margem = [
    'M30 96L52 66', 'M30 96L36 88Q32 84 40 82L52 66', 'M30 96Q46 90 60 86Q80 80 84 66', 'M30 96Q66 94 86 86Q100 80 96 72L104 68L106 66',
  ][estado];
  const topo = [52, 52, 84, 106][estado];
  return t.agua(80, YB, -10) + t.area(`M${XE} 96H30${margem.slice(6)}H${XD}${S}`, 's')
    + t.casa(100, 66, 40, 28, true)
    + (estado ? t.destaque(margem) : '') + (estado >= 2 ? t.tracejado('M30 96L52 66') : '')
    + (t.det && estado >= 2 ? t.cotaH(58, topo, 98, K.acc) : '')
    + t.rotulo(44, 30, ['margem estável', 'erosão no pé', 'erosão perto da casa', 'solapamento'][estado], 'middle', estado ? K.acc : K.tinta);
};

/* ── Q6 Exposição de pessoas (também usada no Incêndio em vegetação) ── */
const cadeira = (t: Traco, x: number, chao: number) => t.fantasma ? '' :
  `<circle cx="${x}" cy="${chao - 5}" r="5" fill="none" stroke="${K.medio}" stroke-width="${t.w('vista')}"/>`
  + `<circle cx="${x + 1}" cy="${chao - 23}" r="2.6" fill="${K.medio}"/>`
  + `<path d="M${x - 2} ${chao - 19}h5v8h7l2 8h-3l-1.6 -5H${x - 2}Z" fill="${K.medio}"/>`;
const q6 = (estado: 0 | 1 | 2 | 3): Corpo => (t) => {
  let s = t.solo(84);
  if (estado === 0) return s + t.arvore(40, 84, 34, 11) + t.arvore(110, 84, 28, 9) + t.linha('M70 84l-2 -5M72 84v-6M74 84l2 -5M140 84l-2 -5M142 84v-6', 'vista', K.vegL);
  if (estado === 1) return s + t.liso('M20 84H140V86H20Z', '#CFC6B8', null) + t.arvore(30, 84, 30, 10) + t.pessoa(84, 84, 24) + t.seta(92, 66, 110, 66, K.tinta) + t.rotulo(120, 40, 'passagem', 'middle');
  if (estado === 2) return s + t.casa(14, 84, 40, 32) + t.casa(96, 84, 40, 32) + t.pessoa(68, 84, 24) + t.pessoa(78, 84, 22) + t.pessoa(148, 84, 24);
  return s + t.casa(4, 84, 36, 30) + t.pessoa(54, 84, 24) + t.pessoa(66, 84, 15)
    + t.pessoa(84, 84, 22) + t.linha('M90 70L94 84', 'vista', K.medio) + cadeira(t, 108, 84) + t.pessoa(132, 84, 24) + t.pessoa(144, 84, 16)
    + t.destaque('M46 88H152') + t.rotulo(100, 40, 'pessoas vulneráveis', 'middle', K.acc);
};

/* ── Q7 Danos materiais ── */
const q7 = (estado: 0 | 1 | 2 | 3): Corpo => (t) => {
  if (estado === 3) {
    return t.agua(78, YB, 70) + t.area(`M${XE} 66H40L52 92H108L120 66H${XD}${S}`, 's')
      + t.casa(-4, 66, 30, 24) + t.casa(132, 66, 30, 24)
      + t.area('M36 58H70V64H36Z', 'c', 'vista') + t.area('M88 58H124V64H88Z', 'c', 'vista') + t.area('M74 60l10 -4 2 5 -10 4Z', 'c', 'vista')
      + t.destaque('M70 58V64M88 58V64') + t.rotulo(80, 44, 'ponte e acessos', 'middle', K.acc);
  }
  let s = rua(t, false) + t.casa(104, 80, 48, 40);
  if (estado === 1) s += t.trinca(60, 84, 66, 86, 0, 2) + t.trinca(108, 76, 112, 66, 0, 3) + t.rotulo(56, 60, 'dano localizado', 'middle', K.acc);
  if (estado === 2) {
    s += t.abertura('M30 84Q44 96 58 84Z') + t.trinca(146, 52, 136, 80, 2.4, 4) + t.liso('M104 70H152V71H104Z', K.aguaL, null)
      + t.rotulo(56, 60, 'casa e via atingidas', 'middle', K.acc);
  }
  return s;
};

/* ── Q8 Acesso e saída segura ── */
const q8 = (estado: 0 | 1 | 2 | 3): Corpo => (t) => {
  let s = t.area(`M${XE} 80H112L140 66H${XD}${S}`, 's') + t.liso(`M${XE} 80H112V82H${XE}Z`, K.pav, null) + t.casa(-6, 80, 34, 26);
  if (estado === 0) s += t.destaque('M30 74H108L132 62') + t.seta(126, 65, 136, 60, K.acc, 'acc');
  if (estado === 1) {
    s += t.liso('M50 80V78.6H64V80ZM84 80V78.6H94V80Z', K.agua, null) + t.destaque('M30 72H108L132 60') + t.seta(126, 63, 136, 58, K.acc, 'acc')
      + t.rotulo(72, 58, 'pontos molhados', 'middle', K.acc);
  }
  if (estado === 2) {
    s += t.liso('M44 80V74H104V80Z', K.agua, null) + t.linha('M44 74H104', 'vista', K.aguaL)
      + t.destaque('M30 70Q74 44 116 56L130 60') + t.seta(124, 58, 136, 61, K.acc, 'acc') + t.rotulo(74, 38, 'rota alternativa', 'middle', K.acc);
  }
  if (estado === 3) {
    s = t.agua(76, YB, 84) + t.area(`M${XE} 80H46L52 100H96L102 80H112L140 66H${XD}${S}`, 's') + t.liso(`M${XE} 80H46V82H${XE}Z`, K.pav, null)
      + t.casa(-6, 80, 34, 26) + t.destaque('M30 72H40') + t.linha('M44 62V80', 'corte', K.acc)
      + t.rotulo(74, 58, 'sem saída segura', 'middle', K.acc);
  }
  return s;
};

const quatro = (prefixo: string, nomes: string[], cena: (e: 0 | 1 | 2 | 3) => Corpo) =>
  Object.fromEntries(nomes.map((n, i) => [`${prefixo}_${n}`, cena(i as 0 | 1 | 2 | 3)]));

export const INUND_CORPOS: Record<string, Corpo> = {
  ...quatro('inund_q1', ['sem_evidencia', 'alagamento_lento', 'inundacao_progressiva', 'enxurrada_correnteza'], q1),
  inund_q2_sem_marca: q2(null),
  inund_q2_lamina_baixa: q2(76, 'até 30 cm'),
  inund_q2_lamina_media: q2(70, '30 cm a 1 m'),
  inund_q2_lamina_alta: q2(58, 'acima de 1 m', true),
  ...quatro('inund_q3', ['escoamento_normal', 'escoamento_lento', 'drenagem_insuficiente', 'drenagem_obstruida'], q3),
  ...quatro('inund_q4', ['area_elevada', 'baixo_localizado', 'varzea_margem', 'canal_passagem'], q4),
  ...quatro('inund_q5', ['sem_erosao', 'erosao_leve', 'erosao_visivel', 'solapamento_ativo'], q5),
  ...quatro('inund_q6', ['sem_pessoas', 'ocupacao_eventual', 'residencias_proximas', 'vulneraveis_expostos'], q6),
  ...quatro('inund_q7', ['sem_dano', 'dano_localizado', 'imovel_ou_via_atingida', 'infraestrutura_critica'], q7),
  ...quatro('inund_q8', ['acesso_livre', 'acesso_atencao', 'acesso_restrito', 'acesso_bloqueado'], q8),
};
