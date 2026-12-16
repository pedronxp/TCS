/**
 * Traço da assinatura manuscrita: curva suave e captura dos pontos.
 * Puro (sem React nem DOM): usado pelo app, pelo painel web e pelos PDFs.
 * O dado gravado não muda (pontos 0–1); a curva existe só no desenho.
 */
import type { SignaturePoint, SignatureStroke } from '../types/documentAcknowledgement';

// Os mesmos tetos de normalizeSignatureStrokes: passar deles invalidaria a assinatura só no envio.
export const MAX_SIGNATURE_STROKES = 80;
export const MAX_SIGNATURE_POINTS = 2000;
/** Fração da área abaixo da qual o ponto novo não muda o desenho. */
export const MIN_SIGNATURE_POINT_DISTANCE = 0.004;

interface Caneta {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void;
}

/** Quadráticas pelos pontos médios; um toque vira um segmento mínimo, visível com ponta redonda. */
export function traceSignature(caneta: Caneta, points: readonly SignaturePoint[], width: number, height: number): void {
  if (!points.length) return;
  const px = points.map(point => point.x * width);
  const py = points.map(point => point.y * height);
  caneta.moveTo(px[0], py[0]);
  if (points.length === 1) {
    caneta.lineTo(px[0] + 0.1, py[0]);
    return;
  }
  for (let i = 1; i < points.length - 1; i += 1) {
    const meioX = (px[i] + px[i + 1]) / 2;
    const meioY = (py[i] + py[i + 1]) / 2;
    if (i === 1) caneta.lineTo((px[0] + px[1]) / 2, (py[0] + py[1]) / 2);
    caneta.quadraticCurveTo(px[i], py[i], meioX, meioY);
  }
  caneta.lineTo(px[px.length - 1], py[py.length - 1]);
}

/** A mesma curva como atributo `d` de um `<path>` SVG. */
export function signaturePath(points: readonly SignaturePoint[], width: number, height: number): string {
  const n = (valor: number) => Math.round(valor * 100) / 100;
  const partes: string[] = [];
  traceSignature({
    moveTo: (x, y) => partes.push(`M${n(x)} ${n(y)}`),
    lineTo: (x, y) => partes.push(`L${n(x)} ${n(y)}`),
    quadraticCurveTo: (cx, cy, x, y) => partes.push(`Q${n(cx)} ${n(cy)} ${n(x)} ${n(y)}`),
  }, points, width, height);
  return partes.join(' ');
}

const limitar = (point: SignaturePoint): SignaturePoint => ({
  x: Math.max(0, Math.min(1, point.x)),
  y: Math.max(0, Math.min(1, point.y)),
});

/**
 * Um gesto, do toque à soltura. Sair da área encerra o traço na borda e voltar
 * abre outro, para não sobrar um risco atravessado.
 * Os pontos chegam já divididos pelo tamanho da área, sem limitar a 0–1.
 */
export function createSignatureRecorder(tracosExistentes: number) {
  const tracos: SignaturePoint[][] = [];
  let atual: SignaturePoint[] | null = null;
  /** Último ponto descartado por estar perto demais: entra ao encerrar. */
  let pendente: SignaturePoint | null = null;

  const abrir = (point: SignaturePoint) => {
    pendente = null;
    if (tracosExistentes + tracos.length >= MAX_SIGNATURE_STROKES) return;
    atual = [limitar(point)];
    tracos.push(atual);
  };
  const acrescentar = (point: SignaturePoint) => {
    if (!atual) return;
    const ultimo = atual[atual.length - 1];
    if (Math.hypot(point.x - ultimo.x, point.y - ultimo.y) < MIN_SIGNATURE_POINT_DISTANCE) {
      pendente = point;
      return;
    }
    pendente = null;
    if (atual.length < MAX_SIGNATURE_POINTS) atual.push(point);
  };
  const encerrar = () => {
    if (atual && pendente && atual.length < MAX_SIGNATURE_POINTS) {
      const ultimo = atual[atual.length - 1];
      if (pendente.x !== ultimo.x || pendente.y !== ultimo.y) atual.push(pendente);
    }
    atual = null;
    pendente = null;
  };

  return {
    start: abrir,
    add(point: SignaturePoint) {
      if (point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) {
        acrescentar(limitar(point));
        encerrar();
      } else if (atual) acrescentar(point);
      else abrir(point);
    },
    end: encerrar,
    /** Cópia dos traços do gesto, pronta para desenhar ou gravar. */
    strokes: (): SignatureStroke[] => tracos.map(points => ({ points: points.slice() })),
  };
}
