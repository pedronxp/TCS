import { symbolSvg, type PinType } from './pinLayer';

/** Desenho do tipo de vistoria, na cor do texto. Sempre acompanhado do nome. */
export function TypeSymbol({ type, className = 'h-4 w-4' }: { type: PinType; className?: string }) {
  // Desenhos fixos do projeto (constants/simbolosVistoria.json), nunca texto de usuário.
  return <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: symbolSvg(type, 'currentColor') }} />;
}
