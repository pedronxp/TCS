import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type ConsoleKpiTone = 'success' | 'info' | 'warning' | 'danger' | 'neutral';

const toneClass: Record<ConsoleKpiTone, string> = {
  success: 'text-success',
  info: 'text-info',
  warning: 'text-warning',
  danger: 'text-destructive',
  neutral: 'text-muted-foreground',
};

/** Faixa de indicadores do console (prancha V4): 4 cartões, 2 por linha no celular. */
export function ConsoleKpiGrid({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <section aria-label={label} className={cn('grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4', className)}>
      {children}
    </section>
  );
}

/**
 * Indicador: rótulo com ícone colorido, número grande e legenda.
 * A cor fica só no ícone: o texto do rótulo usa a cor principal para manter
 * contraste AA também no tema escuro.
 */
export function ConsoleKpi({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'neutral',
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: LucideIcon;
  tone?: ConsoleKpiTone;
}) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-card p-4 sm:p-[18px]">
      <p className="flex items-start gap-1.5 text-[13px] font-semibold leading-[18px] text-foreground">
        <Icon className={cn('mt-px h-4 w-4 shrink-0', toneClass[tone])} aria-hidden="true" />
        <span className="min-w-0">{label}</span>
      </p>
      <p className="mt-2 text-[28px] font-bold leading-[34px] tabular-nums sm:text-[34px] sm:leading-10">
        {typeof value === 'number' ? value.toLocaleString('pt-BR') : value}
      </p>
      {hint && <p className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Cabeçalho de bloco: título 17/22 à esquerda e ferramentas (busca, filtros) à direita. */
export function ConsoleSectionHeader({ title, id, children }: { title: string; id?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
      <h2 id={id} className="flex-1 whitespace-nowrap text-[17px] font-semibold leading-[22px]">{title}</h2>
      {children && <div className="flex min-w-0 max-w-full flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">{children}</div>}
    </div>
  );
}

/** Pílula de situação sem ponto, como na prancha. Pares de fundo suave + texto AA. */
export function ConsoleStatus({ tone, children }: { tone: 'green' | 'amber' | 'red' | 'blue' | 'gray'; children: ReactNode }) {
  const tones = {
    green: 'bg-success-soft text-success-foreground',
    amber: 'bg-warning-soft text-warning-foreground',
    // O vermelho do tema escuro não chega a 4,5:1 sobre o fundo suave: o texto fica na cor principal.
    red: 'bg-destructive-soft text-foreground',
    blue: 'bg-info-soft text-info',
    gray: 'bg-muted text-muted-foreground',
  } as const;
  return (
    <span className={cn('inline-flex h-[22px] items-center whitespace-nowrap rounded-md px-2 text-[13px] font-semibold', tones[tone])}>
      {children}
    </span>
  );
}
