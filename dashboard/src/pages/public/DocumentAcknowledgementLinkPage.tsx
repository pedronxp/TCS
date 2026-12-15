import { FormEvent, KeyboardEvent, PointerEvent, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  FileCheck2,
  FileText,
  Link2Off,
  LoaderCircle,
  PenLine,
  ShieldCheck,
  X,
} from 'lucide-react';
import { TcsMark } from '@/components/brand/TcsMark';
import { supabaseConfigurationAvailable } from '@/lib/supabase';

type Outcome = 'acknowledged' | 'refused' | 'unable_to_sign';
type SignaturePoint = { x: number; y: number };
type SignatureStroke = { points: SignaturePoint[] };
type LinkDocument = { type: string; protocol: string | null; address: string | null };
type SubmissionResult = { protocol: string; outcome: Outcome };
type DocumentView = { document: LinkDocument; signedUrl: string };

const KEYBOARD_SIGNATURE_STEP = 0.06;
const MIN_SIGNATURE_DISPLACEMENT = 0.02;

const DECLARATION = 'Declaro que tive acesso ao documento apresentado, recebi as orientações nele registradas e estou ciente de seu conteúdo. Esta ciência registra o recebimento e não substitui assinatura digital qualificada.';

const OUTCOMES: Array<{
  value: Outcome;
  label: string;
  description: string;
  icon: typeof Check;
}> = [
  { value: 'acknowledged', label: 'Reconhecer ciência', description: 'Li e vou assinar', icon: Check },
  { value: 'refused', label: 'Registrar recusa', description: 'Não reconheço a ciência', icon: X },
  { value: 'unable_to_sign', label: 'Informar impossibilidade', description: 'Não foi possível assinar', icon: AlertCircle },
];

function endpoint() {
  const url = import.meta.env.VITE_SUPABASE_URL;
  return url ? `${url}/functions/v1/remote-document-acknowledgement` : '';
}

function getCanvasPoint(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
): SignaturePoint {
  const bounds = canvas.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(1, (clientX - bounds.left) / Math.max(bounds.width, 1))),
    y: Math.max(0, Math.min(1, (clientY - bounds.top) / Math.max(bounds.height, 1))),
  };
}

export function DocumentAcknowledgementLinkPage() {
  const { token = '' } = useParams();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const activePointerRef = useRef<number | null>(null);
  const keyboardDrawingRef = useRef(false);
  const keyboardPointRef = useRef<SignaturePoint>({ x: 0.5, y: 0.5 });
  const keyboardStrokeStartRef = useRef<SignaturePoint | null>(null);
  const [document, setDocument] = useState<LinkDocument | null>(null);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome>('acknowledged');
  const [name, setName] = useState('');
  const [relationship, setRelationship] = useState('Morador ou responsável');
  const [accepted, setAccepted] = useState(false);
  const [reason, setReason] = useState('');
  const [signature, setSignature] = useState<SignatureStroke[]>([]);
  const [keyboardSignatureStatus, setKeyboardSignatureStatus] = useState('Assinatura por teclado pronta.');
  const [showDocument, setShowDocument] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submissionResult, setSubmissionResult] = useState<SubmissionResult | null>(null);

  const request = useCallback(async (payload: Record<string, unknown>) => {
    const url = endpoint();
    const apiKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
    if (!url || !apiKey || !supabaseConfigurationAvailable) {
      throw new Error('A página de ciência não está configurada. Solicite outro link ao agente.');
    }
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: apiKey },
      body: JSON.stringify({ ...payload, token }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) throw new Error(result.error || 'Não foi possível concluir a operação.');
    return result;
  }, [token]);

  useEffect(() => {
    let active = true;
    request({ action: 'view' })
      .then((result) => {
        if (!active) return;
        const view = parseDocumentView(result);
        setDocument(view.document);
        setSignedUrl(view.signedUrl);
      })
      .catch((cause: Error) => active && setError(cause.message === 'link_expired'
        ? 'Este link expirou. Solicite um novo ao agente responsável.'
        : 'Este link não está disponível. Solicite um novo ao agente responsável ou à Defesa Civil.'))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [request]);

  const draw = useCallback((strokes: SignatureStroke[]) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;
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
    context.lineWidth = 2.6;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    strokes.forEach((stroke) => {
      context.beginPath();
      stroke.points.forEach((point, index) => {
        const x = point.x * bounds.width;
        const y = point.y * bounds.height;
        if (index === 0) context.moveTo(x, y); else context.lineTo(x, y);
      });
      context.stroke();
    });
  }, []);

  useEffect(() => {
    draw(signature);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => draw(signature));
    if (canvasRef.current) observer.observe(canvasRef.current);
    return () => observer.disconnect();
  }, [draw, signature]);

  const startSignature = (event: PointerEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    const canvas = event.currentTarget;
    const firstPoint = getCanvasPoint(canvas, event.clientX, event.clientY);
    canvas.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    activePointerRef.current = event.pointerId;
    setSignature((previous) => [...previous, { points: [firstPoint] }]);
  };

  const extendSignature = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || activePointerRef.current !== event.pointerId) return;
    event.preventDefault();
    const nextPoint = getCanvasPoint(event.currentTarget, event.clientX, event.clientY);
    setSignature((previous) => previous.map((stroke, index) => index === previous.length - 1
      ? { points: [...stroke.points, nextPoint] }
      : stroke));
  };

  const finishSignature = (event: PointerEvent<HTMLCanvasElement>) => {
    if (activePointerRef.current !== event.pointerId) return;
    drawingRef.current = false;
    activePointerRef.current = null;
    setSignature((previous) => {
      const lastStroke = previous.at(-1);
      return lastStroke && !isVisibleStroke(lastStroke) ? previous.slice(0, -1) : previous;
    });
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const clearSignature = () => {
    keyboardDrawingRef.current = false;
    keyboardPointRef.current = { x: 0.5, y: 0.5 };
    keyboardStrokeStartRef.current = null;
    setSignature([]);
    setKeyboardSignatureStatus('Assinatura limpa. Pressione Enter ou Espaço para iniciar um novo traço.');
  };

  const handleSignatureKeyDown = (event: KeyboardEvent<HTMLCanvasElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (keyboardDrawingRef.current) {
        keyboardDrawingRef.current = false;
        const start = keyboardStrokeStartRef.current;
        keyboardStrokeStartRef.current = null;
        if (!start || !hasMeaningfulDisplacement(start, keyboardPointRef.current)) {
          setSignature((previous) => previous.slice(0, -1));
          setKeyboardSignatureStatus('Traço sem deslocamento descartado. Use as setas para criar uma assinatura visível.');
        } else {
          setKeyboardSignatureStatus('Traço finalizado. Pressione Enter ou Espaço para iniciar outro traço.');
        }
      } else {
        keyboardDrawingRef.current = true;
        const start = keyboardPointRef.current;
        keyboardStrokeStartRef.current = start;
        setSignature((previous) => [...previous, { points: [start] }]);
        setKeyboardSignatureStatus('Traço iniciado. Use as setas para estender e Enter ou Espaço para finalizar.');
      }
      return;
    }

    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      clearSignature();
      return;
    }

    const directions: Record<string, SignaturePoint> = {
      ArrowUp: { x: 0, y: -KEYBOARD_SIGNATURE_STEP },
      ArrowDown: { x: 0, y: KEYBOARD_SIGNATURE_STEP },
      ArrowLeft: { x: -KEYBOARD_SIGNATURE_STEP, y: 0 },
      ArrowRight: { x: KEYBOARD_SIGNATURE_STEP, y: 0 },
    };
    const direction = directions[event.key];
    if (!direction) return;
    event.preventDefault();
    const current = keyboardPointRef.current;
    const next = {
      x: Math.max(0, Math.min(1, current.x + direction.x)),
      y: Math.max(0, Math.min(1, current.y + direction.y)),
    };
    keyboardPointRef.current = next;
    if (keyboardDrawingRef.current) {
      setSignature((previous) => previous.map((stroke, index) => index === previous.length - 1
        ? { points: [...stroke.points, next] }
        : stroke));
      setKeyboardSignatureStatus(`Traço estendido para ${Math.round(next.x * 100)}% horizontal e ${Math.round(next.y * 100)}% vertical.`);
    } else {
      setKeyboardSignatureStatus(`Cursor movido para ${Math.round(next.x * 100)}% horizontal e ${Math.round(next.y * 100)}% vertical.`);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (outcome === 'acknowledged' && (!accepted || !isVisibleSignature(signature))) {
      setError('Leia e aceite a declaração e faça a assinatura antes de continuar.');
      return;
    }
    if (outcome !== 'acknowledged' && reason.trim().length < 3) {
      setError('Informe o motivo para continuar.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await request({
        action: 'sign', outcome, recipient_name: name, recipient_relationship: relationship,
        declaration_version: 'tcs-ack-v1', declaration_text: DECLARATION,
        signature_strokes: outcome === 'acknowledged' ? signature : null,
        reason: outcome === 'acknowledged' ? null : reason,
      });
      const nextProtocol = result.result?.protocol;
      if (typeof nextProtocol !== 'string' || !nextProtocol) throw new Error('O servidor não retornou o protocolo do registro.');
      setSubmissionResult({ protocol: nextProtocol, outcome });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível registrar a ciência.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <AckShell><div className="flex min-h-[50vh] items-center justify-center text-muted-foreground"><LoaderCircle className="mr-3 h-5 w-5 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />Carregando documento seguro…</div></AckShell>;
  }

  if (submissionResult) {
    const resultCopy = acknowledgementResultCopy(submissionResult.outcome);
    return (
      <AckShell>
        <section className={`${cardClass} mt-6 text-center`} role="status">
          <span className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-full bg-success text-success-foreground" aria-hidden="true"><CheckCircle2 className="h-8 w-8" /></span>
          <h1 className="text-2xl font-bold leading-[30px]">{resultCopy.title}</h1>
          <p className="mt-1.5 text-sm leading-5 text-muted-foreground">{resultCopy.text}</p>
          <dl className="mt-5 overflow-hidden rounded-xl bg-background text-left">
            <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-3 px-3.5 py-2"><dt className="text-[13px] text-muted-foreground">Protocolo do registro</dt><dd className="font-mono text-sm font-semibold">{submissionResult.protocol}</dd></div>
            {document?.protocol && <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-3 border-t border-border/70 px-3.5 py-2"><dt className="text-[13px] text-muted-foreground">Documento</dt><dd className="text-right text-sm font-medium">{documentTypeLabel(document.type)} · <span className="font-mono">{document.protocol}</span></dd></div>}
            {name.trim() && <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-3 border-t border-border/70 px-3.5 py-2"><dt className="text-[13px] text-muted-foreground">Registrado por</dt><dd className="text-right text-sm font-medium">{name.trim()}</dd></div>}
          </dl>
          <p className="mt-4 text-xs leading-5 text-muted-foreground">O resultado foi vinculado à versão exibida do documento. Este link foi encerrado e não pode ser usado de novo. Guarde o protocolo; a Defesa Civil tem a mesma cópia.</p>
        </section>
      </AckShell>
    );
  }

  if (error && !document) {
    return (
      <AckShell>
        <section className={`${cardClass} mt-6 text-center`}>
          <span className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-full bg-muted-foreground text-background" aria-hidden="true"><Link2Off className="h-8 w-8" /></span>
          <h1 className="text-2xl font-bold leading-[30px]">Link indisponível</h1>
          <p className="mt-1.5 text-sm leading-5 text-muted-foreground">{error}</p>
        </section>
      </AckShell>
    );
  }

  const documentTitle = documentTypeLabel(document?.type);
  const hasVisibleSignature = isVisibleSignature(signature);

  return <AckShell>
    <p className="text-[15px] font-semibold text-muted-foreground">Recebimento seguro de documento</p>
    <h1 className="mt-1 text-[28px] font-bold leading-[34px] sm:text-[34px] sm:leading-[41px]">Ciência eletrônica</h1>
    <p className="mt-2 text-[15px] leading-[22px] text-muted-foreground sm:text-base sm:leading-[23px]">Confira o documento apresentado pela Defesa Civil, identifique quem recebeu e registre ciência, recusa ou impossibilidade de assinatura. Não é preciso criar conta.</p>

    <section className={`${cardClass} mt-6`} aria-labelledby="documento-apresentado">
      <div className="flex items-start gap-3.5">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[11px] bg-primary text-primary-foreground" aria-hidden="true"><FileText className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <h2 id="documento-apresentado" className="text-[17px] font-semibold leading-[22px]">{documentTitle}</h2>
          <p className="mt-0.5 font-mono text-[13px] text-muted-foreground">{document?.protocol || 'Sem protocolo'}</p>
        </div>
      </div>
      {document?.address && (
        <dl className="mt-5 overflow-hidden rounded-xl bg-background">
          <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-3 px-3.5 py-2"><dt className="text-[13px] text-muted-foreground">Endereço</dt><dd className="text-right text-sm font-medium">{document.address}</dd></div>
        </dl>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={() => setShowDocument((value) => !value)} aria-expanded={showDocument} aria-controls="document-preview" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-secondary px-3 text-sm font-semibold outline-none ring-ring focus-visible:ring-2 lg:min-h-8"><ChevronDown className={`h-4 w-4 transition-transform motion-reduce:transition-none ${showDocument ? 'rotate-180' : ''}`} aria-hidden="true" />{showDocument ? 'Ocultar prévia' : 'Ver prévia aqui'}</button>
        <a href={signedUrl || '#'} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-primary/10 px-3 text-sm font-semibold text-primary outline-none ring-ring focus-visible:ring-2 lg:min-h-8"><ExternalLink className="h-4 w-4" aria-hidden="true" />Abrir documento</a>
      </div>
      <div id="document-preview" hidden={!showDocument} className="mt-4 rounded-[10px] bg-background p-2 sm:p-4">{signedUrl && <iframe className="h-[58vh] min-h-[390px] w-full rounded-lg border bg-white lg:h-[680px]" title="Documento apresentado" src={signedUrl} />}</div>
      <p className="mt-3 text-xs leading-5 text-muted-foreground">A prévia e o formulário permanecem vinculados à mesma versão do documento durante todo o registro.</p>
    </section>

    <form onSubmit={submit} className="space-y-4">
      <section className={`${cardClass} mt-4`}>
        <StepTitle number={1} title="Identificação" subtitle="Dados de quem recebeu o documento" />
        <label className="mt-4 block" htmlFor="ack-name"><span className={labelClass}>Nome completo <span className="text-destructive" aria-hidden="true">*</span></span></label>
        <input id="ack-name" required autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Digite o nome de quem recebeu" className={inputClass} />
        <label className="mt-4 block" htmlFor="ack-relationship"><span className={labelClass}>Relação com o atendimento <span className="text-destructive" aria-hidden="true">*</span></span></label>
        <input id="ack-relationship" required value={relationship} onChange={(event) => setRelationship(event.target.value)} className={inputClass} />
      </section>

      <section className={cardClass}>
        <StepTitle number={2} title="Resultado da apresentação" subtitle="Escolha o que aconteceu" />
        <div className="mt-4 grid gap-2.5 sm:grid-cols-3">{OUTCOMES.map((option) => {
          const Icon = option.icon;
          const selected = outcome === option.value;
          return <button key={option.value} type="button" onClick={() => { setOutcome(option.value); setError(null); }} aria-pressed={selected} className={`flex min-h-16 items-center gap-3 rounded-xl border p-3 text-left outline-none ring-ring focus-visible:ring-2 sm:block ${selected ? 'border-primary bg-primary/10' : 'border-border bg-card hover:bg-secondary/60'}`}><span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${selected ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground'}`} aria-hidden="true"><Icon className="h-4 w-4" /></span><span className="sm:mt-2 sm:block"><strong className={`block text-sm font-semibold ${selected ? 'text-primary' : ''}`}>{option.label}</strong><span className="mt-0.5 block text-xs leading-4 text-muted-foreground">{option.description}</span></span></button>;
        })}</div>
      </section>

      <section className={cardClass}>
        <StepTitle number={3} title={outcome === 'acknowledged' ? 'Declaração e assinatura' : 'Justificativa'} subtitle="Finalize o registro de recebimento" />
        {outcome === 'acknowledged' ? <>
          <label className="mt-4 flex cursor-pointer gap-3 rounded-xl bg-background p-3.5 text-[13px] leading-[18px] text-muted-foreground"><input type="checkbox" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-primary" /><span><span className="block">{DECLARATION}</span><span className="mt-2 block font-semibold text-foreground">Li e aceito a declaração acima.</span></span></label>
          <div className="mt-5 flex items-center justify-between gap-3"><div><p className="text-[13px] font-semibold">Assinatura manuscrita <span className="text-destructive" aria-hidden="true">*</span></p><p className="mt-0.5 text-xs text-muted-foreground">Use o dedo, caneta, mouse ou teclado</p></div>{hasVisibleSignature ? <span className="flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success-soft-foreground"><Check className="h-3.5 w-3.5" aria-hidden="true" />Assinatura capturada</span> : null}</div>
          <p id="keyboard-signature-instructions" className="mt-3 rounded-lg bg-background px-3 py-2 text-xs leading-5 text-muted-foreground">Pelo teclado: foque a área de assinatura, pressione Enter ou Espaço para iniciar, use as setas para estender o traço e pressione Enter ou Espaço novamente para finalizar. Delete ou Backspace limpa todos os traços.</p>
          <div className="relative mt-3 overflow-hidden rounded-xl border-2 border-dashed border-primary/40 bg-white">
            <canvas ref={canvasRef} role="application" tabIndex={0} aria-label="Área para assinatura manuscrita" aria-describedby="keyboard-signature-instructions" onKeyDown={handleSignatureKeyDown} onPointerDown={startSignature} onPointerMove={extendSignature} onPointerUp={finishSignature} onPointerCancel={finishSignature} className="block h-48 w-full cursor-crosshair touch-none outline-none ring-primary [touch-action:none] focus-visible:ring-2 focus-visible:ring-inset" />
            {!hasVisibleSignature && <div className="pointer-events-none absolute inset-0 flex items-center justify-center"><div className="text-center text-[#5E5E66]"><PenLine className="mx-auto h-7 w-7" aria-hidden="true" /><p className="mt-2 text-sm font-semibold">Assine dentro desta área</p></div></div>}
            <div className="pointer-events-none absolute bottom-8 left-8 right-8 border-b border-[#D1D1D6]" />
          </div>
          <p className="sr-only" role="status" aria-live="polite">{keyboardSignatureStatus}</p>
          <button type="button" onClick={clearSignature} disabled={signature.length === 0} className="mt-1 inline-flex min-h-11 items-center rounded-md text-[13px] font-semibold text-destructive outline-none ring-ring focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-40 lg:min-h-8">Limpar assinatura</button>
        </> : <>
          <label className="mt-4 block" htmlFor="ack-reason"><span className={labelClass}>Informe o motivo <span className="text-destructive" aria-hidden="true">*</span></span></label>
          <textarea id="ack-reason" required value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Descreva o motivo do registro" className="min-h-28 w-full resize-y rounded-[10px] border border-input bg-card px-3 py-2.5 text-[15px] outline-none ring-ring focus-visible:ring-2" />
        </>}

        {error && <p role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive-soft p-3 text-sm font-medium text-foreground"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />{error}</p>}
        <button disabled={submitting} className="mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-primary px-4 text-[15px] font-semibold text-primary-foreground outline-none ring-ring ring-offset-2 hover:bg-primary-hover focus-visible:ring-2 disabled:opacity-60">{submitting ? <LoaderCircle className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <><FileCheck2 className="h-5 w-5" aria-hidden="true" />{submissionActionLabel(outcome)}</>}</button>
        <p className="mt-3 flex items-start gap-2 text-xs leading-5 text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />A assinatura e o resultado ficam vinculados exclusivamente à versão do documento exibida nesta página.</p>
      </section>
    </form>
  </AckShell>;
}

const cardClass = 'rounded-2xl border border-border/70 bg-card p-5 text-card-foreground sm:p-6';
const labelClass = 'mb-1.5 block text-[13px] font-semibold leading-[18px]';
const inputClass = 'h-[42px] w-full rounded-[10px] border border-input bg-card px-3 text-[15px] outline-none ring-ring focus-visible:ring-2 max-lg:h-11';

function AckShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-10 border-b border-border/70 bg-card/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[688px] items-center gap-2.5 px-4 sm:px-6">
          <TcsMark decorative size={28} />
          <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">TCS · Defesa Civil</span>
          <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground"><ShieldCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" /><span className="max-sm:sr-only">Link individual · uso único</span></span>
        </div>
      </header>
      <main className="mx-auto max-w-[688px] px-4 pb-16 pt-7 sm:px-6 sm:pt-9">
        {children}
        <footer className="mt-10 text-center text-xs text-muted-foreground">Registro eletrônico protegido e auditável · TCS · Tecnologia para Defesa Civil</footer>
      </main>
    </div>
  );
}

function StepTitle({ number, title, subtitle }: { number: number; title: string; subtitle: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground" aria-hidden="true">{number}</span>
      <span><h2 className="text-[17px] font-semibold leading-[22px]">{title}</h2><span className="block text-[13px] leading-[18px] text-muted-foreground">{subtitle}</span></span>
    </div>
  );
}

function documentTypeLabel(type?: string | null) {
  return type === 'interdiction_term' ? 'Termo de interdição' : 'Relatório de vistoria';
}

function submissionActionLabel(outcome: Outcome) {
  if (outcome === 'refused') return 'Registrar recusa';
  if (outcome === 'unable_to_sign') return 'Registrar impossibilidade';
  return 'Registrar ciência e assinatura';
}

function hasMeaningfulDisplacement(first: SignaturePoint, next: SignaturePoint) {
  return Math.hypot(next.x - first.x, next.y - first.y) >= MIN_SIGNATURE_DISPLACEMENT;
}

function isVisibleStroke(stroke: SignatureStroke) {
  if (stroke.points.length < 2) return false;
  const first = stroke.points[0];
  return stroke.points.slice(1).some((point) => hasMeaningfulDisplacement(first, point));
}

function isVisibleSignature(strokes: SignatureStroke[]) {
  return strokes.some(isVisibleStroke);
}

function acknowledgementResultCopy(outcome: Outcome) {
  if (outcome === 'refused') {
    return {
      title: 'Recusa registrada',
      text: 'A recusa e a justificativa informada foram registradas pelo servidor.',
    };
  }
  if (outcome === 'unable_to_sign') {
    return {
      title: 'Impossibilidade registrada',
      text: 'A impossibilidade de assinatura e a justificativa informada foram registradas pelo servidor.',
    };
  }
  return {
    title: 'Ciência e assinatura registradas',
    text: 'A declaração de ciência e a assinatura manuscrita foram registradas pelo servidor.',
  };
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function parseDocumentView(value: unknown): DocumentView {
  if (!value || typeof value !== 'object') throw new Error('invalid_document_response');
  const response = value as Record<string, unknown>;
  const candidate = response.document;
  if (!candidate || typeof candidate !== 'object') throw new Error('invalid_document_response');
  const document = candidate as Record<string, unknown>;
  if (
    typeof document.type !== 'string'
    || document.type.trim().length === 0
    || !isNullableString(document.protocol)
    || !isNullableString(document.address)
    || typeof response.signed_url !== 'string'
  ) {
    throw new Error('invalid_document_response');
  }

  let signedUrl: URL;
  try {
    signedUrl = new URL(response.signed_url);
  } catch {
    throw new Error('invalid_document_response');
  }
  if (signedUrl.protocol !== 'https:') throw new Error('invalid_document_response');

  return {
    document: {
      type: document.type,
      protocol: document.protocol,
      address: document.address,
    },
    signedUrl: signedUrl.href,
  };
}
