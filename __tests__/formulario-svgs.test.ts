import fs from 'fs';
import path from 'path';
import { FORM_SVGS, FORM_SVG_POR_OPCAO, FORM_SVG_POR_PERGUNTA, desenhoPorChave, svgDaOpcao, svgDaPergunta } from '../utils/formularioSvgs';
import { DESL_SVGS } from '../utils/deslizamentoSvgs';

type Opcao = { id: string; svgKey?: string };
type Pergunta = { id: string; opcoes?: Opcao[] };
const pastaModelos = path.join(__dirname, '..', 'assets', 'formularios');
const raiz = path.join(__dirname, '..');

function perguntasDoModelo(codigo: string): Pergunta[] {
  const arquivo = path.join(pastaModelos, `${codigo}.json`);
  expect(fs.existsSync(arquivo)).toBe(true);
  const modelo = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  return (modelo.fases ?? []).flatMap((f: { perguntas?: Pergunta[] }) => f.perguntas ?? []);
}

const modelos = () => fs.readdirSync(pastaModelos).filter(n => n.endsWith('.json')).map(n => n.replace('.json', ''));
const arquivosDeDesenho = () => ['utils/desenhoTecnico.ts', 'utils/formularioSvgs.ts', 'utils/deslizamentoSvgs.ts',
  ...fs.readdirSync(path.join(raiz, 'utils', 'desenhos')).map(f => `utils/desenhos/${f}`)];

/** Toda chave ligada a uma opção ou pergunta: svgKey dos JSON e destinos dos mapas. */
function chavesLigadas(): Set<string> {
  const ligadas = new Set<string>([...Object.values(FORM_SVG_POR_OPCAO), ...Object.values(FORM_SVG_POR_PERGUNTA)]);
  for (const codigo of modelos()) for (const p of perguntasDoModelo(codigo)) for (const o of p.opcoes ?? []) if (o.svgKey) ligadas.add(o.svgKey);
  return ligadas;
}

// Elementos que o SvgXml desenha e que usamos; qualquer outro (script, style, image, filter…) reprova.
const PERMITIDOS = new Set(['svg', 'g', 'rect', 'circle', 'ellipse', 'line', 'path', 'polygon', 'polyline', 'text', 'defs', 'pattern', 'linearGradient', 'radialGradient', 'stop']);
const TECNICO = '<svg width="160" height="100" viewBox="0 0 160 100">';
const ANTIGO = '<svg width="100" height="100" viewBox="0 0 100 100">';

function validarXml(chave: string, xml: string) {
  if (!xml.startsWith(TECNICO) && !xml.startsWith(ANTIGO)) throw new Error(`${chave}: cabeçalho inesperado`);
  expect(xml.endsWith('</svg>')).toBe(true);
  expect(xml).not.toMatch(/href|url\(\s*['"]?http|on[a-z]+=|font-face|@import/i);
  const pilha: string[] = [];
  for (const m of xml.matchAll(/<(\/?)([A-Za-z]+)([^>]*?)(\/?)>/g)) {
    const [, fecha, nome, attrs, auto] = m;
    if (!PERMITIDOS.has(nome)) throw new Error(`${chave}: elemento <${nome}> não permitido`);
    for (const a of attrs.matchAll(/([a-zA-Z-:]+)="([^"]*)"/g)) {
      if (a[2].includes('<')) throw new Error(`${chave}: atributo inválido`);
      if (/NaN|undefined|Infinity/.test(a[2])) throw new Error(`${chave}: número inválido em ${a[1]}="${a[2]}"`);
    }
    if (fecha) {
      if (pilha.pop() !== nome) throw new Error(`${chave}: </${nome}> fora de ordem`);
    } else if (!auto) pilha.push(nome);
  }
  expect(pilha).toEqual([]);
  // texto fora de tags só dentro de <text>
  const solto = xml.replace(/<text[^>]*>[^<]*<\/text>/g, '').replace(/<[^>]+>/g, '');
  if (solto.trim() !== '') throw new Error(`${chave}: texto solto "${solto.trim().slice(0, 40)}"`);
  // toda referência url(#id) aponta para um id definido no próprio desenho
  const ids = new Set([...xml.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
  for (const m of xml.matchAll(/url\(#([^)]+)\)/g)) if (!ids.has(m[1])) throw new Error(`${chave}: url(#${m[1]}) sem definição`);
}

const todasAsChaves = () => [...new Set([...Object.keys(DESL_SVGS), ...Object.keys(FORM_SVGS)])];
const VARIANTES = ['miniatura', 'detalhe'] as const;

describe('desenhos dos formulários', () => {
  it('toda chave tem miniatura e detalhe válidos, só com elementos aceitos pelo SvgXml', () => {
    for (const chave of todasAsChaves()) {
      for (const variante of VARIANTES) {
        const xml = desenhoPorChave(chave, variante);
        if (!xml) throw new Error(`${chave}: sem ${variante}`);
        validarXml(`${chave} (${variante})`, xml);
      }
    }
  });

  it('a miniatura do desenho técnico não tem hachura, cota nem texto, e é leve', () => {
    for (const chave of todasAsChaves()) {
      const mini = desenhoPorChave(chave, 'miniatura')!;
      if (!mini.startsWith(TECNICO)) continue;
      if (/<pattern|<text|url\(#/.test(mini)) throw new Error(`${chave}: miniatura com hachura ou texto`);
      if (mini.length > 2500) throw new Error(`${chave}: miniatura com ${mini.length} bytes (máximo 2500)`);
      if (desenhoPorChave(chave, 'detalhe')!.length > 7000) throw new Error(`${chave}: detalhe pesado demais`);
    }
  });

  it('toda opção ou pergunta ligada tem as duas variantes', () => {
    for (const chave of chavesLigadas()) {
      for (const variante of VARIANTES) if (!desenhoPorChave(chave, variante)) throw new Error(`${chave}: sem ${variante}`);
    }
  });

  it('ids internos (padrões de hachura) são únicos entre todos os desenhos', () => {
    const dono = new Map<string, string>();
    for (const chave of todasAsChaves()) {
      for (const variante of VARIANTES) {
        for (const m of desenhoPorChave(chave, variante)!.matchAll(/\sid="([^"]+)"/g)) {
          if (dono.has(m[1]) && dono.get(m[1]) !== chave) throw new Error(`id "${m[1]}" repetido em ${chave} e ${dono.get(m[1])}`);
          dono.set(m[1], chave);
        }
      }
    }
  });

  it('sem nome de instituição, R1–R4 ou pontuação nos desenhos', () => {
    for (const chave of todasAsChaves()) {
      for (const variante of VARIANTES) {
        const xml = desenhoPorChave(chave, variante)!;
        const textos = [...xml.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(m => m[1]).join(' | ');
        if (/CBMMG/i.test(xml) || /\bR[1-4]\b|\d+\s*pts?\b|\d+\s*pontos?\b|pontua[cç][aã]o/i.test(textos)) throw new Error(`${chave}: texto proibido "${textos}"`);
      }
    }
    // o código do modelo (avaliacao_arvore_cbmmg_v1) é id do JSON e fica; o nome não aparece em mais nada
    for (const arquivo of arquivosDeDesenho()) {
      expect(fs.readFileSync(path.join(raiz, arquivo), 'utf8').replace(/avaliacao_arvore_cbmmg_v1/g, '')).not.toMatch(/CBMMG/i);
    }
  });

  it('o conjunto inteiro cabe no orçamento de peso (≈250 KB)', () => {
    const total = arquivosDeDesenho().reduce((s, a) => s + fs.statSync(path.join(raiz, a)).size, 0);
    expect(total).toBeLessThan(260_000);
  });

  it('desenhos técnicos são montados sob demanda e guardados em memória', () => {
    const descritor = Object.getOwnPropertyDescriptor(DESL_SVGS, 'desl2_q5_b');
    expect(typeof descritor?.get).toBe('function');
    expect(DESL_SVGS.desl2_q5_b).toBe(desenhoPorChave('desl2_q5_b'));
    expect('desl2_q5_b' in DESL_SVGS).toBe(true);
    expect({ ...DESL_SVGS }.desl2_q5_b).toBe(DESL_SVGS.desl2_q5_b);
  });

  it('toda chave dos mapas existe em FORM_SVGS', () => {
    for (const destino of [...Object.values(FORM_SVG_POR_OPCAO), ...Object.values(FORM_SVG_POR_PERGUNTA)]) {
      expect(FORM_SVGS[destino]).toBeDefined();
    }
  });

  it('todo id de opção mapeado existe no JSON do modelo, sem ambiguidade', () => {
    for (const chave of Object.keys(FORM_SVG_POR_OPCAO)) {
      const partes = chave.split(':');
      const perguntas = perguntasDoModelo(partes[0]);
      if (partes.length === 3) {
        const pergunta = perguntas.find(p => p.id === partes[1]);
        expect(pergunta?.opcoes?.some(o => o.id === partes[2])).toBe(true);
      } else {
        expect(partes).toHaveLength(2);
        const donas = perguntas.filter(p => p.opcoes?.some(o => o.id === partes[1]));
        if (donas.length !== 1) throw new Error(`${chave}: opção em ${donas.length} perguntas; use codigo:perguntaId:opcaoId`);
      }
    }
  });

  it('todo id de pergunta mapeado existe no JSON do modelo', () => {
    for (const chave of Object.keys(FORM_SVG_POR_PERGUNTA)) {
      const [codigo, perguntaId] = chave.split(':');
      expect(perguntasDoModelo(codigo).some(p => p.id === perguntaId)).toBe(true);
    }
  });

  it('todo svgKey dos JSON tem desenho em DESL_SVGS ou FORM_SVGS', () => {
    for (const codigo of modelos()) {
      for (const p of perguntasDoModelo(codigo)) {
        for (const o of p.opcoes ?? []) {
          if (o.svgKey && !DESL_SVGS[o.svgKey] && !FORM_SVGS[o.svgKey]) throw new Error(`${codigo}: svgKey ${o.svgKey} sem desenho`);
        }
      }
    }
  });

  it('helpers: miniatura por padrão na opção, detalhe por padrão na pergunta, undefined fora do mapa', () => {
    expect(svgDaOpcao('risco_inundacao_v1', 'inundacao_q2', 'lamina_media')).toBe(FORM_SVGS.inund_q2_lamina_media);
    expect(svgDaOpcao('risco_inundacao_v1', 'inundacao_q2', 'nao_existe')).toBeUndefined();
    expect(svgDaOpcao(undefined, 'x', 'y')).toBeUndefined();
    expect(svgDaOpcao('vistoria_deslizamento_v3', 'desl2_q2', 'q2_f', 'detalhe')).toBe(desenhoPorChave('desl3_q2_negativa', 'detalhe'));
    expect(svgDaPergunta('vistoria_deslizamento_v3', 'desl2_q2_exposicao_altura_distancia')).toBe(desenhoPorChave('desl3_ref_altura_distancia', 'detalhe'));
    expect(svgDaPergunta('vistoria_deslizamento_v3', 'desl2_q2_exposicao_altura_distancia', 'miniatura')).toBe(FORM_SVGS.desl3_ref_altura_distancia);
    expect(svgDaPergunta('vistoria_deslizamento_v3', 'desl2_q1')).toBeUndefined();
    expect(desenhoPorChave('nao_existe')).toBeUndefined();
    expect(desenhoPorChave(undefined)).toBeUndefined();
    expect(desenhoPorChave('desl2_q2_c', 'detalhe')).toContain('<pattern');
  });
});
