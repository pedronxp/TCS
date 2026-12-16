import fs from 'fs';
import path from 'path';
import { FORM_SVGS, FORM_SVG_POR_OPCAO, FORM_SVG_POR_PERGUNTA, svgDaOpcao, svgDaPergunta } from '../utils/formularioSvgs';
import { DESL_SVGS } from '../utils/deslizamentoSvgs';

type Pergunta = { id: string; opcoes?: { id: string }[] };
const pastaModelos = path.join(__dirname, '..', 'assets', 'formularios');

function perguntasDoModelo(codigo: string): Pergunta[] {
  const arquivo = path.join(pastaModelos, `${codigo}.json`);
  expect(fs.existsSync(arquivo)).toBe(true);
  const modelo = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  return (modelo.fases ?? []).flatMap((f: { perguntas?: Pergunta[] }) => f.perguntas ?? []);
}

// Elementos que o SvgXml desenha e que usamos; qualquer outro (script, style, image, filter…) reprova.
const PERMITIDOS = new Set(['svg', 'g', 'rect', 'circle', 'ellipse', 'line', 'path', 'polygon', 'polyline', 'text', 'defs', 'linearGradient', 'radialGradient', 'stop']);

function validarXml(chave: string, xml: string) {
  expect(xml.startsWith('<svg width="100" height="100" viewBox="0 0 100 100">')).toBe(true);
  expect(xml.endsWith('</svg>')).toBe(true);
  expect(xml).not.toMatch(/href|url\(\s*['"]?http|on[a-z]+=|font-face|@import/i);
  const pilha: string[] = [];
  for (const m of xml.matchAll(/<(\/?)([A-Za-z]+)([^>]*?)(\/?)>/g)) {
    const [, fecha, nome, attrs, auto] = m;
    if (!PERMITIDOS.has(nome)) throw new Error(`${chave}: elemento <${nome}> não permitido`);
    for (const a of attrs.matchAll(/([a-zA-Z-:]+)="([^"]*)"/g)) {
      if (a[2].includes('<')) throw new Error(`${chave}: atributo inválido`);
    }
    if (fecha) {
      if (pilha.pop() !== nome) throw new Error(`${chave}: </${nome}> fora de ordem`);
    } else if (!auto) pilha.push(nome);
  }
  expect(pilha).toEqual([]);
  // texto fora de tags só dentro de <text>
  const solto = xml.replace(/<text[^>]*>[^<]*<\/text>/g, '').replace(/<[^>]+>/g, '');
  expect(solto.trim()).toBe('');
}

describe('formularioSvgs', () => {
  it('todo xml é um SVG válido, leve e só com elementos aceitos pelo SvgXml', () => {
    for (const [chave, xml] of Object.entries(FORM_SVGS)) {
      validarXml(chave, xml);
      if (xml.length > 1500) throw new Error(`${chave}: ${xml.length} bytes (máximo 1500)`);
    }
  });

  it('ids internos são únicos entre todos os desenhos, inclusive os de deslizamento', () => {
    const vistos = new Map<string, string>();
    for (const [chave, xml] of Object.entries({ ...DESL_SVGS, ...FORM_SVGS })) {
      for (const m of xml.matchAll(/\sid="([^"]+)"/g)) {
        if (vistos.has(m[1]) && vistos.get(m[1]) !== chave && chave in FORM_SVGS) {
          throw new Error(`id "${m[1]}" repetido em ${chave} e ${vistos.get(m[1])}`);
        }
        vistos.set(m[1], chave);
      }
    }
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
    for (const arquivo of fs.readdirSync(pastaModelos).filter(n => n.endsWith('.json'))) {
      for (const p of perguntasDoModelo(arquivo.replace('.json', '')) as (Pergunta & { opcoes?: { id: string; svgKey?: string }[] })[]) {
        for (const o of p.opcoes ?? []) {
          if (o.svgKey && !DESL_SVGS[o.svgKey] && !FORM_SVGS[o.svgKey]) throw new Error(`${arquivo}: svgKey ${o.svgKey} sem desenho`);
        }
      }
    }
  });

  it('helpers devolvem o xml certo e undefined fora do mapa', () => {
    expect(svgDaOpcao('risco_inundacao_v1', 'inundacao_q2', 'lamina_media')).toBe(FORM_SVGS.inund_q2_lamina_media);
    expect(svgDaOpcao('risco_inundacao_v1', 'inundacao_q2', 'nao_existe')).toBeUndefined();
    expect(svgDaOpcao(undefined, 'x', 'y')).toBeUndefined();
    expect(svgDaPergunta('vistoria_deslizamento_v3', 'desl2_q2_exposicao_altura_distancia')).toBe(FORM_SVGS.desl3_ref_altura_distancia);
    expect(svgDaPergunta('vistoria_deslizamento_v3', 'desl2_q1')).toBeUndefined();
  });
});
