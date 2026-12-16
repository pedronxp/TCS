/**
 * Desenhos técnicos — Vistoria de Risco de Deslizamento (v2 e v3).
 * Cortes de encosta, viewBox 160×100. Ver utils/desenhoTecnico.ts.
 */
import { K, XD, XE, YB, type Corpo, type Traco } from '../desenhoTecnico';

const S = `V${YB}H${XE}Z`; // fecha um perfil de solo pelo fundo

/* ── Q1 Caracterização do local ── */
const encostaNatural: Corpo = (t) =>
  t.area(`M${XE} 26Q10 24 40 32Q70 42 96 70Q108 80 130 82H${XD}${S}`, 's')
  + t.area(`M${XE} 66Q20 60 60 70Q100 82 140 94Q170 100 ${XD} 100${S}`, 'r', 'vista')
  + t.arvore(6, 24.5, 18, 5) + t.arvore(22, 25.5, 15, 4.5)
  + t.linha('M58 39.5l-1 -3M72 47l-1 -3M86 59l-1 -3', 'aux', K.vegL)
  + t.destaque(`M${XE} 26Q10 24 40 32Q70 42 96 70Q108 80 130 82H${XD}`)
  + t.rotulo(40, 56, 'solo') + t.rotulo(22, 86, 'rocha') + t.rotulo(108, 50, 'perfil natural', 'middle', K.acc);

const aterro: Corpo = (t) =>
  t.area(`M${XE} 62L40 64L80 76L110 78L${XD} 84${S}`, 's', null)
  + t.area(`M${XE} 30H56L110 78L80 76L40 64L${XE} 62Z`, 'f')
  + (t.det ? t.linha(`M${XE} 38H65M${XE} 46H74M${XE} 54H83`, 'aux', K.soloH) : '')
  + t.tracejado(`M${XE} 62L40 64L80 76L110 78`, 'vista') + t.linha(`M110 78L${XD} 84`, 'corte')
  + t.casa(2, 30, 26, 17)
  + t.destaque('M28 30H56L110 78')
  + t.rotulo(44, 48, 'aterro', 'middle', K.acc) + t.rotulo(128, 96, 'terreno natural');

/* ── Q2 Inclinação: solo à esquerda, face descendo para a direita, pé em (130, 82) ── */
const inclinacao = (graus: number): Corpo => (t) => {
  const tg = Math.tan((graus * Math.PI) / 180);
  const h = graus >= 90 ? 60 : Math.min(60, 150 * tg);
  const cx = Math.round((130 - (graus >= 90 ? 0 : h / tg)) * 10) / 10;
  const cy = Math.round((82 - h) * 10) / 10;
  const rad = (graus / 2) * (Math.PI / 180);
  const [lx, ly] = graus < 30 ? [cx + 30, cy - 5] : [cx + 34 * Math.cos(rad), cy + 34 * Math.sin(rad) + 3];
  return t.area(`M${XE} ${cy}H${cx}L130 82H${XD}${S}`, 's')
    + (t.det ? t.tracejado(`M${cx} ${cy}H${cx + 40}`) : '')
    + (t.det || graus >= 30 ? t.arco(cx, cy, 24, 0, graus, K.acc, t.det ? 'vista' : 'acc') : '')
    + t.destaque(`M${cx} ${cy}L130 82`)
    + t.rotulo(Math.round(lx), Math.round(ly), `${graus}°`, 'middle', K.acc);
};

const negativa: Corpo = (t) =>
  t.area(`M${XE} 22H112L104 52Q86 62 96 82H${XD}${S}`, 's')
  + t.tracejado('M112 22H150') + t.tracejado('M112 22L112 82')
  + t.destaque('M112 22L104 52Q86 62 96 82')
  + t.rotulo(139, 66, 'solapamento', 'middle', K.acc);

/* ── Q3 Drenagem superficial: talude com berma e canaletas ── */
const PERFIL3 = `M${XE} 24H22L52 46H72L104 78H${XD}${S}`;
const canaleta = (t: Traco, x: number, y: number, conteudo: 'agua' | 'entulho' | 'quebrada') => {
  let s = t.liso(`M${x + 1.5} ${y - 0.5}H${x + 6.5}V${y + 3.5}H${x + 1.5}Z`, K.fundo, null)
    + t.area(`M${x} ${y}V${y + 5}H${x + 8}V${y}H${x + 6.5}V${y + 3.5}H${x + 1.5}V${y}Z`, 'c', 'vista');
  if (conteudo === 'agua') s += t.liso(`M${x + 1.5} ${y + 1.5}H${x + 6.5}V${y + 3.5}H${x + 1.5}Z`, K.agua, null);
  if (conteudo === 'entulho') s += t.area(`M${x + 1.5} ${y - 1}Q${x + 4} ${y - 2.5} ${x + 6.5} ${y - 1}V${y + 3.5}H${x + 1.5}Z`, 'f', null);
  return s;
};
const U = (x: number, y: number) => `M${x} ${y}V${y + 5}H${x + 8}V${y}`;

const drenagem = (estado: 'ok' | 'precaria' | 'sem'): Corpo => (t) => {
  let s = t.area(PERFIL3, 's');
  if (estado !== 'sem') {
    s += canaleta(t, 6, 24, 'agua')
      + canaleta(t, 54, 46, estado === 'ok' ? 'agua' : 'entulho')
      + canaleta(t, 108, 78, 'agua');
  }
  if (estado === 'ok') {
    s += t.destaque(U(6, 24) + U(54, 46) + U(108, 78))
      + t.rotulo(80, 38, 'canaletas', 'middle', K.acc) + t.linha('M80 41L62 46', 'aux', K.acc);
  } else if (estado === 'precaria') {
    s += t.liso('M63 46V44.2H72V46Z', K.agua, null) + t.linha('M63 44.2H72', 'aux', K.aguaL)
      + t.destaque(U(54, 46)) + t.seta(74, 49, 88, 63, K.acc, 'acc')
      + t.rotulo(116, 52, 'transbordo', 'middle', K.acc);
  } else {
    s += t.liso('M2 24V22.4H16V24Z', K.agua, null) + t.liso('M56 46V44.2H70V46Z', K.agua, null)
      + t.seta(26, 30, 40, 40, K.aguaL, 'acc') + t.seta(76, 52, 90, 66, K.aguaL, 'acc')
      + t.abertura('M34 34.5l1.5 4l1.5 -2.5ZM84 59.5l1.5 4l1.5 -2.5ZM94 69.8l1.5 4l1.5 -2.5Z')
      + t.rotulo(120, 54, 'sulcos de erosão', 'middle', K.acc);
  }
  return s;
};

/* ── Q4 Vegetação no talude ── */
const PERFIL4 = `M${XE} 30H40L100 80H${XD}${S}`;
const yFace4 = (x: number) => Math.round((30 + ((x - 40) * 50) / 60) * 10) / 10;
const vegetacao = (tipo: 'arvores' | 'rasteira' | 'desmatada' | 'cultivo'): Corpo => (t) => {
  let s = t.area(PERFIL4, 's');
  if (tipo === 'arvores') {
    const raiz = (x: number, y: number) => `M${x} ${y}l-6 10M${x} ${y}l0 16M${x} ${y}l6 11M${x - 3} ${y + 5}l-5 3`;
    s += t.destaque(raiz(10, 30) + raiz(56, yFace4(56)) + raiz(80, yFace4(80)))
      + t.arvore(10, 30, 26, 8) + t.arvore(56, yFace4(56), 24, 7) + t.arvore(80, yFace4(80), 22, 7)
      + t.rotulo(132, 40, 'raízes profundas', 'middle', K.acc);
  } else if (tipo === 'rasteira') {
    let tufos = '', raizes = '';
    for (const x of [-4, 8, 20, 32, 48, 60, 72, 84, 94]) {
      const y = x <= 40 ? 30 : yFace4(x);
      tufos += `M${x} ${y}l-1.6 -4M${x} ${y}v-5M${x} ${y}l1.6 -4`;
      raizes += `M${x} ${y}v3.5`;
    }
    s += t.linha(tufos, 'vista', K.vegL) + t.destaque(raizes)
      + t.rotulo(130, 40, 'raízes rasas', 'middle', K.acc);
  } else if (tipo === 'desmatada') {
    s += t.liso(`M8 30V26H11V30Z`, K.madeira, 'aux') + t.liso(`M24 30V27H27V30Z`, K.madeira, 'aux')
      + t.abertura('M52 40l1.5 5l1.5 -3.5ZM66 51.7l1.5 5l1.5 -3.5ZM80 63.3l1.5 5l1.5 -3.5Z')
      + t.destaque(`M${XE} 30H40L100 80`)
      + t.rotulo(122, 46, 'solo exposto', 'middle', K.acc);
  } else {
    let serra = `M${XE} 30`;
    for (let x = -36; x <= 40; x += 8) serra += `L${x} 28L${x + 4} 30`;
    let plantas = '';
    for (let x = -32; x <= 36; x += 16) plantas += `M${x} 28v-7M${x} 24l-3 -2M${x} 25l3 -2`;
    s += t.area(`${serra}L40 30L44 33.3L40 33H${XE}Z`, 'f', null)
      + t.destaque(serra)
      + t.linha(plantas, 'vista', K.vegL)
      + t.rotulo(100, 30, 'solo revolvido', 'middle', K.acc);
  }
  return s;
};

/* ── Q5 Trincas no solo ou estruturas ── */
const PERFIL5 = `M${XE} 30H60L112 80H${XD}${S}`;
const trincas = (sim: boolean): Corpo => (t) =>
  t.area(PERFIL5, 's') + t.casa(8, 30, 26, 18)
  + (sim
    ? t.abertura('M43 30L44.5 42L46 30Z') + t.abertura('M51 30L52.2 38L53.4 30Z')
      + t.linha('M22 15l1.5 3l-1.2 2.5l1.8 3l-1 3.5', t.det ? 'vista' : 'acc', K.acc)
      + t.rotulo(80, 16, 'trincas de tração', 'middle', K.acc) + t.linha('M72 19L50 29', 'aux', K.acc)
    : '');

/* ── Q6 Degraus de abatimento ── */
const degraus = (sim: boolean): Corpo => (t) => sim
  ? t.area(`M${XE} 28H20L21.5 35H44L45.5 42H62L110 80H${XD}${S}`, 's')
    + t.tracejado('M20 28H62') + t.destaque('M20 28L21.5 35M44 35L45.5 42')
    + t.rotulo(98, 30, 'degraus', 'middle', K.acc) + t.linha('M90 33L47 39', 'aux', K.acc)
  : t.area(`M${XE} 28H62L110 80H${XD}${S}`, 's');

/* ── Q7 Inclinação de estruturas ou árvores ── */
const PERFIL7 = `M${XE} 30H30L100 78H${XD}${S}`;
const yFace7 = (x: number) => Math.round((30 + ((x - 30) * 48) / 70) * 10) / 10;
const inclinadas = (sim: boolean): Corpo => (t) => {
  const yp = yFace7(52), ya = yFace7(78);
  const poste = `M52 ${yp}V${yp - 30}M47 ${yp - 26}H57`;
  return t.area(PERFIL7, 's')
    + (t.det ? t.tracejado(`M52 ${yp}V${yp - 32}M78 ${ya}V${ya - 30}`) : '')
    + `<g${sim ? ` transform="rotate(12 52 ${yp})"` : ''}>${t.destaque(poste)}</g>`
    + t.arvore(78, ya, 26, 7, sim ? 14 : 0)
    + t.rotulo(120, 30, sim ? 'poste e árvore inclinados' : 'no prumo', 'middle', K.acc);
};

/* ── Q8 Muro de contenção ── */
const muro = (barriga: boolean): Corpo => (t) => {
  const face = barriga ? 'M80 26Q91 53 80 80' : 'M80 26V80';
  const corpo = barriga ? 'M70 26H80Q91 53 80 80H70Q81 53 70 26Z' : 'M70 26H80V80H70Z';
  return t.area(`M${XE} 26H70${barriga ? 'Q81 53 70 80' : 'V80'}H${XD}${S}`, 's')
    + t.area('M64 80H90V86H64Z', 'c', 'vista') + t.area(corpo, 'm')
    + (barriga ? t.tracejado('M80 22V84') : '')
    + (barriga && t.det ? t.seta(36, 44, 62, 50) + t.seta(36, 58, 62, 60) : '')
    + t.destaque(face)
    + t.rotulo(122, 40, barriga ? 'barriga' : 'muro no prumo', 'middle', K.acc);
};

/* ── Q9 Trinca de escorregamento próxima ── */
const escorregamento = (estado: 'nao' | 'esperado' | 'ocorrido'): Corpo => (t) => {
  if (estado === 'ocorrido') {
    return t.area(`M${XE} 28H36L38 40Q50 44 60 50L84 68Q98 84 116 82H${XD}${S}`, 's')
      + t.tracejado('M36 28H48L106 80') + t.casa(4, 28, 24, 18)
      + t.destaque('M36 28L38 40') + t.destaque('M38 40Q44 76 116 82', ' stroke-dasharray="4 3"')
      + t.rotulo(124, 54, 'escorregamento', 'middle', K.acc);
  }
  let s = t.area(`M${XE} 28H48L106 80H${XD}${S}`, 's') + t.casa(4, 28, 24, 18);
  if (estado === 'esperado') {
    s += t.abertura('M37 28L38.4 37L39.8 28Z') + t.tracejado('M38.4 37Q44 74 108 80', 'acc', K.acc)
      + t.rotulo(112, 50, 'superfície provável', 'middle', K.acc);
  }
  return s;
};

/* ── Q10 Processos de instabilização ── */
const PERFIL10 = `M${XE} 26H40L100 80H${XD}${S}`;
const processo = (estado: 'nao' | 'esperado' | 'ocorrido'): Corpo => (t) => {
  const casa = t.casa(122, 80, 24, 17);
  if (estado === 'ocorrido') {
    return t.area(`M${XE} 26H40L52 36Q62 58 80 64Q100 66 122 74V80H${XD}${S}`, 's')
      + t.tracejado('M52 36.8L100 80') + casa
      + t.destaque('M52 36Q62 58 80 64Q100 66 122 74')
      + t.rotulo(74, 42, 'cicatriz', 'middle', K.acc) + t.rotulo(100, 58, 'depósito', 'middle', K.acc);
  }
  if (estado === 'esperado') {
    return t.area(`M${XE} 26H40L86 67.4Q98 68 100 80H${XD}${S}`, 's') + casa
      + t.abertura('M28 26L29.4 35L30.8 26Z')
      + `<g transform="rotate(12 62 45.8)">${t.destaque('M62 45.8V20M58 23H66')}</g>`
      + t.destaque('M86 67.4Q98 68 100 80')
      + t.liso('M104 70.5a1.3 1.3 0 1 0 0.1 0ZM108 74a1.3 1.3 0 1 0 0.1 0Z', K.aguaL, null)
      + t.rotulo(120, 30, 'sinais de movimento', 'middle', K.acc);
  }
  return t.area(PERFIL10, 's') + casa;
};

/* ── Deslizamento v3: altura do talude × distância até o alvo ── */
const alturaDistancia: Corpo = (t) =>
  t.area(`M${XE} 20H40L74 76H${XD}${S}`, 's')
  + t.casa(116, 76, 22, 16)
  + (t.det ? t.tracejado('M40 20H156') + t.tracejado('M74 76V64M116 76V64') : '')
  + t.cotaV(150, 20, 76, K.acc, true) + t.cotaH(68, 74, 116, K.acc, true)
  + t.rotulo(145, 50, 'altura', 'end', K.acc) + t.rotulo(93, 61, 'distância', 'middle', K.acc);

/* ── "Inexistente": o item tracejado, sobre o terreno ── */
const inexistente = (base: Corpo, chao = 80): Corpo => (t) => base(t.comoFantasma()) + t.solo(chao);

export const DESL_CORPOS: Record<string, Corpo> = {
  desl2_q1_a: encostaNatural,
  desl2_q1_b: aterro,
  desl2_q2_a: inclinacao(10),
  desl2_q2_b: inclinacao(17),
  desl2_q2_c: inclinacao(30),
  desl2_q2_d: inclinacao(60),
  desl2_q2_e: inclinacao(90),
  desl2_q3_a: drenagem('ok'),
  desl2_q3_b: drenagem('precaria'),
  desl2_q3_c: drenagem('sem'),
  desl2_q4_a: vegetacao('arvores'),
  desl2_q4_b: vegetacao('rasteira'),
  desl2_q4_c: vegetacao('desmatada'),
  desl2_q4_d: vegetacao('cultivo'),
  desl2_q5_a: trincas(false),
  desl2_q5_b: trincas(true),
  desl2_q6_a: degraus(false),
  desl2_q6_b: degraus(true),
  desl2_q7_a: inclinadas(false),
  desl2_q7_b: inclinadas(true),
  desl2_q8_a: muro(false),
  desl2_q8_b: muro(true),
  desl2_q9_a: escorregamento('nao'),
  desl2_q9_b: escorregamento('esperado'),
  desl2_q9_c: escorregamento('ocorrido'),
  desl2_q10_a: processo('nao'),
  desl2_q10_b: processo('esperado'),
  desl2_q10_c: processo('ocorrido'),
};

/** Desenhos de deslizamento que vivem em FORM_SVGS (referência v3, opção nova e "inexistente"). */
export const DESL_FORM_CORPOS: Record<string, Corpo> = {
  desl3_ref_altura_distancia: alturaDistancia,
  desl3_q2_negativa: negativa,
  inex_desl_encosta: inexistente((t) => t.area(`M${XE} 30H46L104 80H${XD}${S}`, 's')),
  inex_desl_inclinacao: inexistente((t) => t.area(`M${XE} 22H26L130 82H${XD}${S}`, 's') + t.arco(26, 22, 24, 0, 30), 82),
  inex_desl_drenagem: inexistente((t) => t.area(PERFIL3, 's') + canaleta(t, 6, 24, 'agua') + canaleta(t, 54, 46, 'agua') + canaleta(t, 108, 78, 'agua'), 78),
  inex_desl_vegetacao: inexistente((t) => t.arvore(50, 80, 40, 12) + t.arvore(104, 80, 30, 9)),
  inex_desl_trinca: inexistente((t) => t.area(PERFIL5, 's') + t.abertura('M43 30L44.5 42L46 30Z') + t.abertura('M51 30L52.2 38L53.4 30Z')),
  inex_desl_degrau: inexistente((t) => t.linha('M20 50H60V62H100V74H140V80')),
  inex_desl_estruturas: inexistente((t) => t.linha('M56 80V44M50 48H62') + t.arvore(104, 80, 36, 10)),
  inex_desl_muro: inexistente((t) => t.area('M70 30H82V80H70Z', 'm')),
  inex_desl_trinca_escorregamento: inexistente((t) => t.linha('M30 80Q36 30 80 26Q124 30 130 80')),
  inex_desl_processo: inexistente((t) => t.linha('M20 80Q26 44 60 40Q100 40 130 80') + t.seta(60, 48, 92, 66)),
};
