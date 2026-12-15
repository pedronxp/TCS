import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { IconComponent } from '@/components/icons/TcsSymbols';
import { cn } from '@/lib/utils';

export type KpiTone = 'blue' | 'indigo' | 'purple' | 'teal' | 'green' | 'orange' | 'red' | 'pink' | 'gray';

const toneText: Record<KpiTone, string> = {
  blue: 'text-tile-blue', indigo: 'text-tile-indigo', purple: 'text-tile-purple', teal: 'text-tile-teal', green: 'text-tile-green',
  orange: 'text-tile-orange', red: 'text-tile-red', pink: 'text-tile-pink', gray: 'text-tile-gray',
};

const deltaText = { green: 'text-tile-green', red: 'text-tile-red', gray: 'text-muted-foreground' } as const;

/**
 * Indicador V4 (web_kit.kpi): ícone 16 e rótulo 13/18 semibold coloridos na mesma linha,
 * número 34/40 bold em ROUNDED, unidade 15 e variação à direita, rodapé 13. Padding 18.
 * Um só componente para o console e o portal.
 */
export function KpiCard({
  label,
  value,
  unit,
  icon: Icon,
  tone = 'blue',
  delta,
  deltaTone = 'green',
  foot,
  to,
  className,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  icon?: IconComponent;
  tone?: KpiTone;
  delta?: ReactNode;
  deltaTone?: keyof typeof deltaText;
  foot?: ReactNode;
  to?: string;
  className?: string;
}) {
  const body = (
    <>
      <span className={cn('flex min-w-0 items-center gap-1.5 text-[13px] font-semibold leading-[18px]', toneText[tone])}>
        {Icon && <Icon className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />}
        <span className="min-w-0 truncate">{label}</span>
      </span>
      <span className="mt-2 flex items-baseline gap-1.5">
        <span className="font-rounded text-[28px] font-bold leading-[34px] tracking-[0.2px] text-foreground tabular-nums sm:text-[34px] sm:leading-10">
          {typeof value === 'number' ? value.toLocaleString('pt-BR') : value}
        </span>
        {unit && <span className="text-[15px] text-muted-foreground">{unit}</span>}
        {delta !== undefined && delta !== null && (
          <span className={cn('ml-auto text-[13px] font-semibold', deltaText[deltaTone])}>{delta}</span>
        )}
      </span>
      {foot && <span className="mt-0.5 block text-[13px] leading-[18px] text-muted-foreground">{foot}</span>}
    </>
  );
  const base = 'block min-w-0 rounded-lg bg-card p-4 text-left shadow-card sm:p-[18px]';
  return to ? (
    <Link
      to={to}
      className={cn(base, 'transition-[box-shadow,transform] duration-200 hover:-translate-y-px hover:shadow-[0_6px_24px_rgba(0,0,0,0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none motion-reduce:hover:translate-y-0', className)}
    >
      {body}
    </Link>
  ) : (
    <div className={cn(base, className)}>{body}</div>
  );
}

/** Faixa de indicadores: 4 por linha no desktop, 2 no celular, espaço 16. */
export function KpiGrid({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <section aria-label={label} className={cn('grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4', className)}>
      {children}
    </section>
  );
}
