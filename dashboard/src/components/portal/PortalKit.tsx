/* eslint-disable react-refresh/only-export-components */
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Peças V4 do portal (macOS/iCloud) que o kit `components/ui` ainda não tem:
 * controle segmentado, avatar com iniciais, cartão de lista e cartão de número.
 */

export function PortalSegmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string; count?: number }>;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('flex gap-0.5 overflow-x-auto rounded-[9px] [scrollbar-width:none] bg-muted p-0.5 sm:grid sm:auto-cols-fr sm:grid-flow-col', className)}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              'min-h-7 flex-[1_0_auto] whitespace-nowrap rounded-[7px] px-2.5 text-[13px] font-medium text-foreground outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-9 sm:truncate',
              selected ? 'bg-card font-semibold shadow-sm' : 'hover:bg-card/50',
            )}
          >
            {option.label}
            {typeof option.count === 'number' && <span className="ml-1 tabular-nums text-muted-foreground">{option.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function portalInitials(name: string) {
  const parts = name.replace(/@.*/, '').trim().split(/[\s._-]+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1][0] ?? '' : '';
  return (first + last).toLocaleUpperCase('pt-BR');
}

export function PortalAvatar({ name, size = 32, className }: { name: string; size?: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('grid shrink-0 place-items-center rounded-full bg-primary font-semibold text-primary-foreground', className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
    >
      {portalInitials(name)}
    </span>
  );
}

/** Cartão branco raio 12 que abriga tabelas e listas (linha de 48 px). */
export function PortalListCard({ children, footer, className }: { children: ReactNode; footer?: ReactNode; className?: string }) {
  return (
    <div className={cn('overflow-hidden rounded-xl border border-border bg-card', className)}>
      {children}
      {footer && <div className="border-t border-border px-4 py-2.5 text-[13px] text-muted-foreground">{footer}</div>}
    </div>
  );
}

/** Número de resumo: rótulo, valor grande e detalhe. */
export function PortalStat({ label, value, detail }: { label: string; value: ReactNode; detail?: ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-card px-4 py-3.5">
      <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 text-[22px] font-bold leading-7 tabular-nums sm:text-[28px] sm:leading-[34px]">{value}</p>
      {detail && <p className="mt-0.5 text-[13px] text-muted-foreground">{detail}</p>}
    </div>
  );
}

/** Estado vazio centrado dentro de uma lista. */
export function PortalListEmpty({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="px-6 py-14 text-center">
      <p className="text-[17px] font-semibold leading-[22px]">{title}</p>
      {description && <p className="mx-auto mt-1 max-w-[380px] text-sm leading-5 text-muted-foreground">{description}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}
