/**
 * Desenhos técnicos — Vistoria Geral (ocorrências, seleção múltipla com 16 itens na tela).
 * Miniaturas simples; o detalhe só aparece no quadro grande.
 */
import { K, XD, XE, YB, type Corpo, type Traco } from '../desenhoTecnico';

const S = `V${YB}H${XE}Z`;
const FOGO = '#F6B48F';

/** Chama em elevação: base em (x, y), altura h. */
export const chama = (t: Traco, x: number, y: number, h: number) => {
  const w = h * 0.42;
  const r = (v: number) => Math.round(v * 10) / 10;
  const d = `M${r(x - w)} ${r(y)}Q${r(x - w * 1.1)} ${r(y - h * 0.55)} ${r(x - w * 0.2)} ${r(y - h)}Q${r(x + w * 0.1)} ${r(y - h * 0.55)} ${r(x + w * 0.45)} ${r(y - h * 0.7)}Q${r(x + w * 1.2)} ${r(y - h * 0.35)} ${r(x + w)} ${r(y)}Z`;
  return t.liso(d, FOGO, null) + t.destaque(d);
};

/* ── Casa ── */
const casaAmeaca: Corpo = (t) => t.solo(84)
  + `<g transform="rotate(3 132 84)">${t.casa(40, 84, 84, 44, true)}${t.trinca(48, 46, 60, 80, 2.2, 4)}${t.trinca(116, 44, 104, 66, 1.6, 3)}</g>`
  + t.tracejado('M124 30V84') + t.rotulo(80, 97, 'trincas e desaprumo', 'middle', K.acc);
const casaDesabada: Corpo = (t) => t.solo(84) + t.area('M40 84V44H52V84Z', 'm') + t.tracejado('M40 40H124V84')
  + t.liso('M52 50L126 80L124 84L52 56Z', '#E4E7E9', 'vista')
  + t.area('M60 84l4 -8 10 2 6 -6 12 4 8 -4 14 6 6 6Z', 'm') + t.destaque('M52 44L46 40M52 50V44')
  + t.rotulo(100, 40, 'casa desabada', 'middle', K.acc);

/* ── Muro ── */
const muroAmeaca: Corpo = (t) => t.solo(84) + t.tracejado('M80 20V84')
  + `<g transform="rotate(7 86 84)">${t.area('M74 22H86V84H74Z', 'm')}${t.trinca(86, 76, 76, 80, 2, 2)}</g>`
  + t.seta(98, 40, 110, 44, K.acc, 'acc') + t.rotulo(132, 22, 'muro inclinado', 'middle', K.acc);
const muroDesabado: Corpo = (t) => t.solo(84) + t.area('M48 84V70L52 66L56 70L60 64V84Z', 'm') + t.tracejado('M48 70V20H60V64')
  + t.area('M66 84L68 74L124 78L122 84Z', 'm') + t.destaque('M48 70L52 66L56 70L60 64') + t.destaque('M66 84L68 74')
  + t.rotulo(100, 58, 'ruptura na base', 'middle', K.acc);

/* ── Barranco ── */
const barrancoAmeaca: Corpo = (t) => t.area(`M${XE} 26H40L100 80H${XD}${S}`, 's') + t.casa(118, 80, 30, 22)
  + t.abertura('M26 26L27.6 37L29.2 26Z') + t.tracejado('M27.6 37Q34 76 100 80', 'acc', K.acc)
  + t.rotulo(110, 34, 'trinca no topo', 'middle', K.acc);
const barrancoEscorregado: Corpo = (t) => t.area(`M${XE} 26H40L52 36Q62 58 80 64Q100 66 122 74V80H${XD}${S}`, 's')
  + t.tracejado('M52 36.8L100 80') + t.casa(122, 80, 26, 20) + t.destaque('M52 36Q62 58 80 64Q100 66 122 74')
  + t.rotulo(110, 40, 'material escorregado', 'middle', K.acc);

/* ── Pedra ── */
const BLOCO = 'M-12 0Q-14 -16 -2 -24Q14 -30 24 -20Q30 -10 22 -2Q14 4 2 2Z';
const bloco = (t: Traco, x: number, y: number) => `<g transform="translate(${x} ${y})">`
  + t.liso(BLOCO, K.rocha, 'corte') + (t.det ? t.linha('M-4 -16l8 4M10 -22l6 6M4 -6l10 -2', 'aux', K.medio) : '') + '</g>';
const pedraAmeaca: Corpo = (t) => t.area(`M${XE} 46H74L122 92H${XD}${S}`, 's') + bloco(t, 64, 46)
  + t.abertura('M66 48Q72 52 80 46L74 46Z') + t.destaque('M60 47Q72 54 84 45')
  + t.linha('M92 40Q112 50 128 88', 'aux', K.medio, ' stroke-dasharray="3 3"') + t.rotulo(126, 30, 'base descalçada', 'middle', K.acc);
const pedraRolada: Corpo = (t) => t.area(`M${XE} 46H74L122 92H${XD}${S}`, 's')
  + t.tracejado('M52 46Q50 30 62 22Q78 16 88 26Q94 36 86 44') + t.linha('M86 40Q108 46 122 80', 'aux', K.medio, ' stroke-dasharray="3 3"')
  + bloco(t, 140, 92) + t.destaque('M126 92Q140 96 156 92') + t.rotulo(70, 14, 'posição original', 'middle') + t.rotulo(140, 54, 'bloco rolado', 'middle', K.acc);

/* ── Água ── */
const inundacao: Corpo = (t) => t.solo(82) + t.casa(60, 82, 60, 50)
  + t.liso(`M${XE} 64H${XD}V82H${XE}Z`, K.agua, null, ' opacity="0.85"') + t.linha(`M${XE} 64H${XD}`, 'vista', K.aguaL) + t.nivel(140, 64)
  + t.destaque(`M${XE} 64H${XD}`) + t.seta(30, 60, 30, 44, K.acc, 'acc') + t.rotulo(30, 36, 'água subindo', 'middle', K.acc);
const alagamento: Corpo = (t) => t.area(`M${XE} 84H96V80H${XD}${S}`, 's', null) + t.liso(`M${XE} 84H96V86H${XE}Z`, K.pav, null)
  + t.linha(`M${XE} 84H96V80H${XD}`, 'corte') + t.area('M96 80h4v8h-4Z', 'c', 'vista') + t.casa(112, 80, 40, 34)
  + t.liso(`M${XE} 84V77H96V84Z`, K.agua, null) + t.destaque(`M${XE} 77H96`) + t.nivel(20, 77) + t.rotulo(56, 64, 'água acumulada', 'middle', K.acc);
const afogamento: Corpo = (t) => t.agua(56, YB, 140)
  + `<circle cx="78" cy="52" r="5" fill="${K.medio}"/>` + t.linha('M84 50L90 34', 'corte', K.medio) + t.linha('M60 58q4 -3 8 0t8 0M88 58q4 -3 8 0t8 0', 'vista', K.aguaL)
  + t.destaque('M68 62Q78 66 88 62') + t.rotulo(60, 30, 'pessoa na água', 'middle', K.acc);

/* ── Fogo ── */
const queimada: Corpo = (t) => t.solo(84) + t.liso(`M20 84H130V85.6H20Z`, '#5B5148', null)
  + t.linha('M136 84l-2 -6M139 84v-8M142 84l2 -6M150 84l-2 -6M153 84v-8', 'vista', K.vegL)
  + chama(t, 40, 84, 22) + chama(t, 66, 84, 30) + chama(t, 92, 84, 24) + chama(t, 116, 84, 16)
  + t.seta(124, 64, 140, 64, K.acc, 'acc') + t.rotulo(70, 40, 'vegetação queimando', 'middle', K.acc);
const incendio: Corpo = (t) => t.solo(84) + t.casa(44, 84, 72, 44) + chama(t, 96, 58, 16) + chama(t, 70, 40, 24) + chama(t, 86, 38, 20)
  + t.rotulo(130, 20, 'incêndio', 'middle', K.acc);

/* ── Pessoas ── */
const desabrigada: Corpo = (t) => t.solo(84) + t.area('M30 84V60H38V84Z', 'm') + t.tracejado('M30 56H94V84')
  + t.area('M40 84l4 -6 10 1 6 -5 12 3 8 -3 12 6 4 4Z', 'm') + t.pessoa(124, 84, 26)
  + t.destaque('M30 60L34 56L38 60') + t.rotulo(64, 40, 'moradia perdida', 'middle', K.acc);
const desalojada: Corpo = (t) => t.solo(84) + t.casa(10, 84, 40, 34) + t.casa(126, 84, 30, 26) + t.pessoa(74, 84, 26)
  + t.destaque('M60 70H112') + t.seta(104, 70, 116, 70, K.acc, 'acc') + t.rotulo(88, 44, 'saída temporária', 'middle', K.acc);

/* ── Outros ── */
const outros: Corpo = (t) => t.liso('M56 14H104V90H56Z', K.parede, 'corte') + t.area('M70 10H90V18H70Z', 'c', 'vista')
  + t.linha('M64 32H96M64 44H96M64 56H88', 'vista', K.medio)
  + `<circle cx="70" cy="74" r="2.6" fill="${K.acc}"/><circle cx="80" cy="74" r="2.6" fill="${K.acc}"/><circle cx="90" cy="74" r="2.6" fill="${K.acc}"/>`;

export const VG_CORPOS: Record<string, Corpo> = {
  vg_desab_casa_ameaca: casaAmeaca,
  vg_desab_muro_ameaca: muroAmeaca,
  vg_escor_barranco_ameaca: barrancoAmeaca,
  vg_escor_pedra_ameaca: pedraAmeaca,
  vg_desab_casa: casaDesabada,
  vg_desab_muro: muroDesabado,
  vg_escor_barranco: barrancoEscorregado,
  vg_escor_pedra: pedraRolada,
  vg_inundacao: inundacao,
  vg_alagamento: alagamento,
  vg_queimada: queimada,
  vg_incendio: incendio,
  vg_desabrigada: desabrigada,
  vg_desalojada: desalojada,
  vg_afogamento: afogamento,
  vg_outros: outros,
};
