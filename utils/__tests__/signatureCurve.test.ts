import {
  createSignatureRecorder,
  MAX_SIGNATURE_POINTS,
  MAX_SIGNATURE_STROKES,
  signaturePath,
  traceSignature,
} from '../signatureCurve';
import { normalizeSignatureStrokes } from '../documentIntegrity';
import { buildLaudoHtml } from '../laudoPdfBuilder';

jest.mock('expo-file-system', () => ({ File: class {}, Paths: { cache: { uri: 'file:///cache' } } }));
jest.mock('expo-crypto', () => ({}));

/** Assinatura no formato já gravado, sem nada novo. */
const antiga = [{ points: [{ x: 0.1, y: 0.5 }, { x: 0.3, y: 0.2 }, { x: 0.5, y: 0.8 }, { x: 0.7, y: 0.4 }] }];

describe('curva da assinatura', () => {
  it('começa e termina nos pontos gravados, com quadráticas pelos pontos médios', () => {
    expect(signaturePath(antiga[0].points, 100, 100))
      .toBe('M10 50 L20 35 Q30 20 40 50 Q50 80 60 60 L70 40');
  });

  it('dois pontos viram reta, um toque vira ponto visível e vazio não desenha', () => {
    expect(signaturePath([{ x: 0, y: 0 }, { x: 1, y: 1 }], 10, 10)).toBe('M0 0 L10 10');
    expect(signaturePath([{ x: 0.5, y: 0.5 }], 100, 100)).toBe('M50 50 L50.1 50');
    expect(signaturePath([], 100, 100)).toBe('');
  });

  it('desenha no canvas os mesmos comandos do path', () => {
    const caneta = { moveTo: jest.fn(), lineTo: jest.fn(), quadraticCurveTo: jest.fn() };
    traceSignature(caneta, antiga[0].points, 100, 100);
    expect(caneta.moveTo).toHaveBeenCalledTimes(1);
    expect(caneta.quadraticCurveTo).toHaveBeenCalledTimes(2);
    expect(caneta.lineTo).toHaveBeenCalledTimes(2);
  });

  it('o PDF desenha a assinatura antiga com a curva, sem alterar o dado', async () => {
    const copia = JSON.parse(JSON.stringify(antiga));
    const html = await buildLaudoHtml({
      id: 'x', nivelRisco: 'r1', pontuacaoTotal: 0, endereco: 'Rua Fictícia', municipio: 'Cidade',
      dataVistoria: null, agenteNome: 'Agente', agentSignatureStrokes: copia,
    });
    expect(html).toContain(`<path d="${signaturePath(antiga[0].points, 600, 180)}"`);
    expect(html).not.toContain('<polyline');
    expect(copia).toEqual(antiga);
  });
});

describe('captura do gesto', () => {
  it('guarda o último ponto mesmo perto do anterior', () => {
    const gesto = createSignatureRecorder(0);
    gesto.start({ x: 0.1, y: 0.1 });
    gesto.add({ x: 0.2, y: 0.1 });
    gesto.add({ x: 0.201, y: 0.1 });
    gesto.end();
    expect(gesto.strokes()[0].points.map(p => p.x)).toEqual([0.1, 0.2, 0.201]);
  });

  it('sair da área e voltar abre outro traço, risco baixo atravessado', () => {
    const gesto = createSignatureRecorder(0);
    gesto.start({ x: 0.5, y: 0.5 });
    gesto.add({ x: 1.4, y: 0.5 });
    gesto.add({ x: 1.6, y: 0.9 });
    gesto.add({ x: 0.3, y: 0.9 });
    gesto.end();
    expect(gesto.strokes()).toEqual([
      { points: [{ x: 0.5, y: 0.5 }, { x: 1, y: 0.5 }] },
      { points: [{ x: 0.3, y: 0.9 }] },
    ]);
  });

  it('respeita os tetos aceitos por normalizeSignatureStrokes', () => {
    const longo = createSignatureRecorder(0);
    longo.start({ x: 0, y: 0 });
    for (let i = 1; i <= MAX_SIGNATURE_POINTS + 100; i += 1) longo.add({ x: i % 2, y: 0 });
    longo.end();
    expect(longo.strokes()[0].points).toHaveLength(MAX_SIGNATURE_POINTS);
    expect(() => normalizeSignatureStrokes(longo.strokes())).not.toThrow();

    const cheio = createSignatureRecorder(MAX_SIGNATURE_STROKES);
    cheio.start({ x: 0.5, y: 0.5 });
    cheio.add({ x: 0.6, y: 0.5 });
    expect(cheio.strokes()).toEqual([]);
  });
});
