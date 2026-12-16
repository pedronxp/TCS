import { riskLabel } from '@/lib/riskLevels';
import { cn } from '@/lib/utils';
import { pinTypeName, RISK_FILL, type PinType } from './pinLayer';
import { TypeSymbol } from './TypeSymbol';

/** Desenho = tipo, cor = risco. Recolhível para não cobrir o mapa no celular. */
export function MapLegend({ types, className }: { types: PinType[]; className?: string }) {
  const shown = Array.from(new Set(types));
  const wide = typeof window !== 'undefined' && window.matchMedia?.('(min-width: 1024px)').matches;
  return (
    <details className={cn('max-h-[60%] overflow-y-auto rounded-[10px] bg-card/95 px-3 py-2 text-xs text-foreground shadow-card', className)} open={wide || undefined}>
      <summary className="min-h-6 cursor-pointer font-semibold">Legenda</summary>
      <p className="mt-2 font-semibold">Risco</p>
      <ul className="mt-1 space-y-1">
        {(['r4', 'r3', 'r2', 'r1'] as const).map((level) => (
          <li key={level} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: RISK_FILL[level] }} aria-hidden="true" />
            {riskLabel(level)}
          </li>
        ))}
      </ul>
      {shown.length > 0 && <>
        <p className="mt-2 font-semibold">Tipo</p>
        <ul className="mt-1 space-y-1">
          {shown.map((type) => <li key={type} className="flex items-center gap-2"><TypeSymbol type={type} />{pinTypeName(type)}</li>)}
        </ul>
      </>}
    </details>
  );
}
