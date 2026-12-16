/**
 * utils/desenhoTecnico.ts
 * Núcleo dos desenhos técnicos dos formulários (corte/elevação, hachura, cotas).
 *
 * Cada desenho é uma função (corpo) que recebe um "traço" e devolve o miolo do SVG.
 * O mesmo corpo gera duas variantes:
 *   - miniatura: sem hachura, cota ou texto, traço grosso — para o cartão da opção;
 *   - detalhe:   hachura convencional, cotas e rótulos — para o quadro grande do wizard.
 * Nada é montado ao importar: o SVG nasce no primeiro pedido e fica guardado em memória.
 *
 * viewBox 0 0 160 100 (1,6). O fundo e as faixas de solo/água passam das bordas do viewBox,
 * para cobrir as sobras quando o quadro é 16:9 ou o cartão é 56×40.
 */

export type VarianteDesenho = 'miniatura' | 'detalhe';
export type Mat = 's' | 'f' | 'r' | 'c' | 'm' | 'a';
export type Peso = 'corte' | 'vista' | 'aux' | 'acc';
export type Ancora = 'start' | 'middle' | 'end';

/** Paleta neutra + uma cor de destaque (o que a opção pergunta). */
export const K = {
  fundo: '#F4F6F7', tinta: '#263238', medio: '#546E7A', aux: '#78909C',
  solo: '#E8DCCB', soloH: '#A1887F', aterro: '#E3D2BA', rocha: '#D3D7DA', rochaH: '#8D969B',
  conc: '#DCE2E5', concH: '#8A9BA4', alv: '#EEDFD2', alvH: '#B08F7A',
  agua: '#D3E8F8', aguaL: '#2F78B7', parede: '#FBFBFB', vazio: '#FFFFFF',
  veg: '#DCE7D2', vegL: '#5B7F4A', madeira: '#C8A57E', pav: '#5F6F78', acc: '#D9480F',
};

/** Limites da "sangria": o que passa do viewBox para cobrir quadros mais largos ou altos. */
export const XE = -40;
export const XD = 200;
export const YB = 120;

const PESO: Record<'d' | 'm', Record<Peso, number>> = {
  d: { corte: 1.6, vista: 1, aux: 0.6, acc: 1.8 },
  m: { corte: 2.8, vista: 2, aux: 1.3, acc: 3.4 },
};

const BASE: Record<Mat, string> = { s: K.solo, f: K.aterro, r: K.rocha, c: K.conc, m: K.alv, a: K.agua };

// Hachuras convencionais, desenhadas sem patternTransform (compatível com react-native-svg).
const PADRAO: Record<Mat, [number, number, string]> = {
  s: [6, 6, `<path d="M0 6L6 0M-1 1L1 -1M5 7L7 5" stroke="${K.soloH}" stroke-width="0.5"/>`],
  f: [8, 8, `<path d="M0 8L8 0" stroke="${K.soloH}" stroke-width="0.5"/><circle cx="2.5" cy="2.5" r="0.7" fill="${K.soloH}"/><circle cx="6" cy="6.5" r="0.5" fill="${K.soloH}"/>`],
  r: [16, 12, `<path d="M0 5L6 2L11 6L16 4M5 12L7 7M12 0L11 6" stroke="${K.rochaH}" stroke-width="0.5" fill="none"/>`],
  c: [9, 9, `<circle cx="2" cy="2" r="0.7" fill="${K.concH}"/><path d="M6 5L7.6 7.6H4.4Z" fill="none" stroke="${K.concH}" stroke-width="0.5"/>`],
  m: [10, 5, `<path d="M0 0.3H10M0 2.8H10M0.3 0.3V2.8M5 2.8V5" stroke="${K.alvH}" stroke-width="0.5" fill="none"/>`],
  a: [14, 6, `<path d="M2 3H8" stroke="${K.aguaL}" stroke-width="0.6"/>`],
};

const r1 = (v: number) => Math.round(v * 10) / 10;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export interface Traco {
  /** true na variante detalhe. */
  det: boolean;
  /** true no desenho "inexistente": tudo tracejado, sem preenchimento. */
  fantasma: boolean;
  /** Área de material: cor base, hachura (detalhe) e contorno com o peso dado (null = sem contorno). */
  area(d: string, mat: Mat, contorno?: Peso | null, extra?: string): string;
  /** Superfície lisa (parede, telhado) com contorno. */
  liso(d: string, cor: string, contorno?: Peso | null, extra?: string): string;
  linha(d: string, peso?: Peso, cor?: string, extra?: string): string;
  tracejado(d: string, peso?: Peso, cor?: string): string;
  /** Traço de destaque: o que a opção pergunta. */
  destaque(d: string, extra?: string): string;
  /** Vazio aberto (trinca, cava, descalçamento): branco com borda de destaque. */
  abertura(d: string): string;
  /** Símbolo de nível d'água (só detalhe). */
  nivel(x: number, y: number): string;
  /** Rótulo curto com fundo, legível sobre hachura (só detalhe). */
  rotulo(x: number, y: number, texto: string, ancora?: Ancora, cor?: string): string;
  /** Linha de chamada de um rótulo: só no detalhe, como o rótulo. */
  chamada(d: string, cor?: string): string;
  /** Cota vertical/horizontal com marcas oblíquas (só detalhe; na miniatura, seta dupla se pedida). */
  cotaV(x: number, y1: number, y2: number, cor?: string, naMiniatura?: boolean): string;
  cotaH(y: number, x1: number, x2: number, cor?: string, naMiniatura?: boolean): string;
  seta(x1: number, y1: number, x2: number, y2: number, cor?: string, peso?: Peso): string;
  /** Arco de ângulo com centro (cx,cy), raio r, de a1 a a2 em graus (0 = direita, positivo = para baixo). */
  arco(cx: number, cy: number, r: number, a1: number, a2: number, cor?: string, peso?: Peso): string;
  /** Solo em corte da cota y até o fundo, com linha de terreno. */
  solo(y: number, mat?: Mat): string;
  /** Água da cota y até "ate", em toda a largura, com linha d'água e símbolo de nível em xNivel. */
  agua(y: number, ate?: number, xNivel?: number): string;
  /** Casa em elevação: paredes, porta, janela, telhado de duas águas; fundação opcional. */
  casa(x: number, chao: number, w: number, h: number, fundacao?: boolean): string;
  /** Figura humana neutra, de pé, com altura h. */
  pessoa(x: number, chao: number, h: number): string;
  /** Árvore em elevação: tronco e copa. */
  arvore(x: number, chao: number, h: number, copa: number, inclinacao?: number): string;
  /** Trinca em zigue-zague de (x1,y1) a (x2,y2): larg 0 = fissura (traço fino); larg > 0 = trinca aberta, larga no início. */
  trinca(x1: number, y1: number, x2: number, y2: number, larg?: number, passos?: number): string;
  /** Peso numérico do traço na variante atual. */
  w(p: Peso): number;
  /** Mesmo traço, modo "item inexistente". */
  comoFantasma(): Traco;
}

function criarTraco(id: string, det: boolean, usados: Set<Mat>, fantasma = false): Traco {
  const P = PESO[det ? 'd' : 'm'];
  const tr = `fill="none" stroke="${K.aux}" stroke-width="${det ? 0.8 : 1.6}" stroke-dasharray="${det ? '3 2' : '5 3'}"`;
  const t: Traco = {
    det,
    fantasma,
    w: (p) => P[p],
    area(d, mat, contorno = 'corte', extra = '') {
      if (fantasma) return `<path d="${d}" ${tr}${extra}/>`;
      let s = `<path d="${d}" fill="${BASE[mat]}"${extra}/>`;
      if (det) { usados.add(mat); s += `<path d="${d}" fill="url(#${id}_${mat})"${extra}/>`; }
      if (contorno) s += `<path d="${d}" fill="none" stroke="${K.tinta}" stroke-width="${P[contorno]}" stroke-linejoin="miter"${extra}/>`;
      return s;
    },
    liso(d, cor, contorno = 'vista', extra = '') {
      if (fantasma) return `<path d="${d}" ${tr}${extra}/>`;
      return `<path d="${d}" fill="${cor}"${contorno ? ` stroke="${K.tinta}" stroke-width="${P[contorno]}"` : ''}${extra}/>`;
    },
    linha(d, peso = 'vista', cor = K.tinta, extra = '') {
      if (fantasma) return `<path d="${d}" ${tr}${extra}/>`;
      return `<path d="${d}" fill="none" stroke="${cor}" stroke-width="${P[peso]}"${extra}/>`;
    },
    tracejado(d, peso = 'aux', cor = K.medio) {
      return `<path d="${d}" fill="none" stroke="${cor}" stroke-width="${P[peso]}" stroke-dasharray="${det ? '3 2' : '4 3'}"/>`;
    },
    destaque(d, extra = '') {
      if (fantasma) return `<path d="${d}" ${tr}${extra}/>`;
      return `<path d="${d}" fill="none" stroke="${K.acc}" stroke-width="${P.acc}" stroke-linejoin="round" stroke-linecap="round"${extra}/>`;
    },
    abertura(d) {
      if (fantasma) return `<path d="${d}" ${tr}/>`;
      return `<path d="${d}" fill="${K.vazio}" stroke="${K.acc}" stroke-width="${P.acc * 0.6}" stroke-linejoin="round"/>`;
    },
    nivel(x, y) {
      if (!det || fantasma) return '';
      return `<path d="M${x - 3.5} ${y - 6}H${x + 3.5}L${x} ${y}Z" fill="none" stroke="${K.aguaL}" stroke-width="0.8"/><path d="M${x - 4} ${y + 2}H${x + 4}M${x - 2.5} ${y + 4}H${x + 2.5}" stroke="${K.aguaL}" stroke-width="0.8"/>`;
    },
    chamada(d, cor = K.acc) {
      return det && !fantasma ? t.linha(d, 'aux', cor) : '';
    },
    rotulo(x, y, texto, ancora = 'middle', cor = K.tinta) {
      if (!det || fantasma) return '';
      const larg = r1(texto.length * 4.3 + 4);
      const x0 = r1(ancora === 'start' ? x - 2 : ancora === 'end' ? x - larg + 2 : x - larg / 2);
      return `<rect x="${x0}" y="${y - 7.5}" width="${larg}" height="10" fill="${K.fundo}" opacity="0.88"/>`
        + `<text x="${x}" y="${y}" font-family="Arial, Helvetica, sans-serif" font-size="8" fill="${cor}" text-anchor="${ancora}">${esc(texto)}</text>`;
    },
    cotaV(x, y1, y2, cor = K.tinta, naMiniatura = false) {
      if (fantasma) return '';
      if (!det) return naMiniatura ? t.seta(x, (y1 + y2) / 2, x, y1, cor, 'acc') + t.seta(x, (y1 + y2) / 2, x, y2, cor, 'acc') : '';
      return `<path d="M${x} ${y1}V${y2}M${x - 2} ${y1 + 2}l4 -4M${x - 2} ${y2 + 2}l4 -4M${x - 4} ${y1}h8M${x - 4} ${y2}h8" stroke="${cor}" stroke-width="0.7" fill="none"/>`;
    },
    cotaH(y, x1, x2, cor = K.tinta, naMiniatura = false) {
      if (fantasma) return '';
      if (!det) return naMiniatura ? t.seta((x1 + x2) / 2, y, x1, y, cor, 'acc') + t.seta((x1 + x2) / 2, y, x2, y, cor, 'acc') : '';
      return `<path d="M${x1} ${y}H${x2}M${x1 - 2} ${y + 2}l4 -4M${x2 - 2} ${y + 2}l4 -4M${x1} ${y - 4}v8M${x2} ${y - 4}v8" stroke="${cor}" stroke-width="0.7" fill="none"/>`;
    },
    seta(x1, y1, x2, y2, cor = K.tinta, peso = 'vista') {
      const a = Math.atan2(y2 - y1, x2 - x1);
      const p = det ? 4 : 5.5;
      const q = (s: number) => `${r1(x2 - p * Math.cos(a + s))} ${r1(y2 - p * Math.sin(a + s))}`;
      if (fantasma) return '';
      return `<path d="M${r1(x1)} ${r1(y1)}L${r1(x2)} ${r1(y2)}M${q(-0.45)}L${r1(x2)} ${r1(y2)}L${q(0.45)}" fill="none" stroke="${cor}" stroke-width="${P[peso]}" stroke-linecap="round" stroke-linejoin="round"/>`;
    },
    arco(cx, cy, r, a1, a2, cor = K.acc, peso = 'vista') {
      if (fantasma) return '';
      const pt = (g: number) => `${r1(cx + r * Math.cos((g * Math.PI) / 180))} ${r1(cy + r * Math.sin((g * Math.PI) / 180))}`;
      const grande = Math.abs(a2 - a1) > 180 ? 1 : 0;
      return `<path d="M${pt(a1)}A${r} ${r} 0 ${grande} ${a2 > a1 ? 1 : 0} ${pt(a2)}" fill="none" stroke="${cor}" stroke-width="${P[peso]}"/>`;
    },
    solo(y, mat = 's') {
      if (fantasma) return '';
      return t.area(`M${XE} ${y}H${XD}V${YB}H${XE}Z`, mat, null) + t.linha(`M${XE} ${y}H${XD}`, 'corte');
    },
    agua(y, ate = YB, xNivel = 20) {
      if (fantasma) return '';
      return t.area(`M${XE} ${y}H${XD}V${ate}H${XE}Z`, 'a', null, ' opacity="0.92"')
        + t.linha(`M${XE} ${y}H${XD}`, 'vista', K.aguaL) + t.nivel(xNivel, y);
    },
    casa(x, chao, w, h, fundacao = false) {
      const tp = chao - h;
      const cume = r1(tp - w * 0.32);
      const pw = r1(Math.min(9, w * 0.22)), ph = r1(Math.min(h * 0.72, 21 * (h / 30)));
      const px = r1(x + w * 0.2);
      const jx = r1(x + w * 0.58), jw = r1(w * 0.24), jy = r1(tp + h * 0.22);
      return (fundacao ? t.area(`M${x - 2} ${chao}H${x + w + 2}V${chao + 6}H${x - 2}Z`, 'c', 'vista') : '')
        + t.liso(`M${x} ${chao}V${tp}H${x + w}V${chao}Z`, K.parede, 'vista')
        + t.liso(`M${x - 3} ${tp}L${r1(x + w / 2)} ${cume}L${x + w + 3} ${tp}Z`, '#E4E7E9', 'vista')
        + t.linha(`M${px} ${chao}V${r1(chao - ph)}H${r1(px + pw)}V${chao}`, 'aux')
        + t.linha(`M${jx} ${jy}h${jw}v${r1(jw * 0.8)}h${-jw}Z`, 'aux');
    },
    pessoa(x, chao, h) {
      if (fantasma) return '';
      const k = h / 34;
      const f = (v: number) => r1(v * k);
      const hy = r1(chao - h + f(3.2));
      return `<circle cx="${x}" cy="${hy}" r="${f(3.2)}" fill="${K.medio}"/>`
        + `<path d="M${r1(x - f(5))} ${r1(chao - h + f(8))}H${r1(x + f(5))}L${r1(x + f(4.6))} ${r1(chao - f(14))}H${r1(x + f(3.6))}L${r1(x + f(3.4))} ${chao}H${r1(x + f(0.8))}L${x} ${r1(chao - f(12))}L${r1(x - f(0.8))} ${chao}H${r1(x - f(3.4))}L${r1(x - f(3.6))} ${r1(chao - f(14))}H${r1(x - f(4.6))}Z" fill="${K.medio}"/>`;
    },
    arvore(x, chao, h, copa, inclinacao = 0) {
      const g = `${inclinacao ? ` transform="rotate(${inclinacao} ${x} ${chao})"` : ''}`;
      const ty = r1(chao - h + copa);
      return `<g${g}>` + t.liso(`M${r1(x - 1.6)} ${chao}L${r1(x - 1)} ${ty}H${r1(x + 1)}L${r1(x + 1.6)} ${chao}Z`, K.madeira, 'aux')
        + t.liso(`M${r1(x - copa)} ${r1(ty + copa * 0.3)}A${r1(copa * 0.5)} ${r1(copa * 0.5)} 0 0 1 ${r1(x - copa * 0.5)} ${r1(ty - copa * 0.5)}A${r1(copa * 0.62)} ${r1(copa * 0.62)} 0 0 1 ${r1(x + copa * 0.5)} ${r1(ty - copa * 0.5)}A${r1(copa * 0.5)} ${r1(copa * 0.5)} 0 0 1 ${r1(x + copa)} ${r1(ty + copa * 0.3)}Q${x} ${r1(ty + copa * 0.75)} ${r1(x - copa)} ${r1(ty + copa * 0.3)}Z`, K.veg, 'aux') + '</g>';
    },
    trinca(x1, y1, x2, y2, larg = 0, passos = 4) {
      const L = Math.hypot(x2 - x1, y2 - y1) || 1;
      const nx = -(y2 - y1) / L, ny = (x2 - x1) / L;
      const pts: [number, number][] = [];
      for (let i = 0; i <= passos; i++) {
        const z = i === 0 || i === passos ? 0 : (i % 2 ? 1.4 : -1.4);
        pts.push([x1 + ((x2 - x1) * i) / passos + nx * z, y1 + ((y2 - y1) * i) / passos + ny * z]);
      }
      if (larg <= 0) return t.linha('M' + pts.map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L'), det ? 'vista' : 'acc', K.acc, ' stroke-linejoin="round"');
      const lado = (sn: number) => pts.map(([x, y], i) => { const w = ((larg * (1 - i / passos)) / 2) * sn; return `${r1(x + nx * w)} ${r1(y + ny * w)}`; });
      return t.abertura(`M${[...lado(1), ...lado(-1).reverse()].join('L')}Z`);
    },
    comoFantasma: () => criarTraco(id, det, usados, true),
  };
  return t;
}

export type Corpo = (t: Traco) => string;

const memoria = new Map<string, string>();

/** Monta (ou devolve da memória) o SVG de um corpo na variante pedida. */
export function desenhar(chave: string, corpo: Corpo, variante: VarianteDesenho = 'miniatura'): string {
  const k = `${variante}:${chave}`;
  const pronto = memoria.get(k);
  if (pronto) return pronto;
  const det = variante === 'detalhe';
  const usados = new Set<Mat>();
  const miolo = corpo(criarTraco(chave, det, usados));
  let defs = '';
  usados.forEach((m) => {
    const [w, h, conteudo] = PADRAO[m];
    defs += `<pattern id="${chave}_${m}" width="${w}" height="${h}" patternUnits="userSpaceOnUse">${conteudo}</pattern>`;
  });
  const svg = `<svg width="160" height="100" viewBox="0 0 160 100"><rect x="${XE}" y="-20" width="${XD - XE}" height="${YB + 20}" fill="${K.fundo}"/>`
    + (defs ? `<defs>${defs}</defs>` : '') + miolo + '</svg>';
  memoria.set(k, svg);
  return svg;
}

/**
 * Objeto chave → SVG (miniatura), montado só quando cada chave é lida.
 * Compatível com quem já indexa DESL_SVGS[k] / FORM_SVGS[k] e com `k in`.
 */
export function catalogoSobDemanda(corpos: Record<string, Corpo>, legado: Record<string, string> = {}): Record<string, string> {
  const o: Record<string, string> = { ...legado };
  for (const k of Object.keys(corpos)) {
    Object.defineProperty(o, k, { enumerable: true, configurable: false, get: () => desenhar(k, corpos[k], 'miniatura') });
  }
  return o;
}
