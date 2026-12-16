import { useCallback, useEffect, useRef, type PointerEvent, type RefObject } from 'react';
import { createSignatureRecorder, traceSignature } from '../../../utils/signatureCurve';
import type { SignaturePoint, SignatureStroke } from '../../../types/documentAcknowledgement';

/** Pontos do evento, incluindo os intermediários do navegador, sem limitar a 0–1. */
function pontosDoEvento(event: PointerEvent<HTMLCanvasElement>): SignaturePoint[] {
  const native = event.nativeEvent;
  const juntos = native.getCoalescedEvents?.() ?? [];
  const bounds = event.currentTarget.getBoundingClientRect();
  return (juntos.length ? juntos : [native]).map(item => ({
    x: (item.clientX - bounds.left) / Math.max(bounds.width, 1),
    y: (item.clientY - bounds.top) / Math.max(bounds.height, 1),
  }));
}

/**
 * Desenho da assinatura num canvas: o traço em andamento fica em ref, com no
 * máximo um redesenho por quadro, e a página só recebe o resultado ao soltar.
 */
export function useSignatureCanvas(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  strokes: SignatureStroke[],
  onGesture: (novos: SignatureStroke[]) => void,
  lineWidth: number,
) {
  const strokesRef = useRef(strokes);
  const gestureRef = useRef<{ pointerId: number; recorder: ReturnType<typeof createSignatureRecorder> } | null>(null);
  const frameRef = useRef<number | null>(null);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const bounds = canvas.getBoundingClientRect();
    const scale = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.floor(bounds.width * scale));
    const height = Math.max(1, Math.floor(bounds.height * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, bounds.width, bounds.height);
    context.strokeStyle = '#172033';
    context.lineWidth = lineWidth;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    [...strokesRef.current, ...(gestureRef.current?.recorder.strokes() ?? [])].forEach(stroke => {
      context.beginPath();
      traceSignature(context, stroke.points, bounds.width, bounds.height);
      context.stroke();
    });
  }, [canvasRef, lineWidth]);

  const cancelFrame = () => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
  };

  useEffect(() => {
    strokesRef.current = strokes;
    draw();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(draw);
    if (canvasRef.current) observer.observe(canvasRef.current);
    return () => observer.disconnect();
  }); // a cada render: a área pode ser remontada com a mesma assinatura
  useEffect(() => cancelFrame, []);

  const finish = (event: PointerEvent<HTMLCanvasElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    // A soltura pode trazer a posição que nenhum movimento entregou.
    if (event.type === 'pointerup') {
      pontosDoEvento(event)
        .filter(point => point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1)
        .forEach(point => gesture.recorder.add(point));
    }
    gestureRef.current = null;
    cancelFrame();
    gesture.recorder.end();
    draw();
    const novos = gesture.recorder.strokes();
    if (novos.length) onGesture(novos);
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  return {
    /** Descarta o gesto em andamento (usado ao limpar). */
    reset: () => { gestureRef.current = null; cancelFrame(); },
    handlers: {
      onPointerDown: (event: PointerEvent<HTMLCanvasElement>) => {
        if (gestureRef.current || (event.pointerType === 'mouse' && event.button !== 0)) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        const recorder = createSignatureRecorder(strokesRef.current.length);
        recorder.start(pontosDoEvento(event).at(-1)!);
        gestureRef.current = { pointerId: event.pointerId, recorder };
        draw();
      },
      onPointerMove: (event: PointerEvent<HTMLCanvasElement>) => {
        const gesture = gestureRef.current;
        if (!gesture || gesture.pointerId !== event.pointerId) return;
        event.preventDefault();
        pontosDoEvento(event).forEach(point => gesture.recorder.add(point));
        if (frameRef.current === null) {
          frameRef.current = requestAnimationFrame(() => { frameRef.current = null; draw(); });
        }
      },
      onPointerUp: finish,
      onPointerCancel: finish,
      onLostPointerCapture: finish,
    },
  };
}
