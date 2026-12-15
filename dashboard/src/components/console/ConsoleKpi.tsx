import type { IconComponent } from '@/components/icons/TcsSymbols';
import { KpiCard, KpiGrid, type KpiTone } from '@/components/ui/KpiCard';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type ConsoleKpiTone = 'success' | 'info' | 'warning' | 'danger' | 'neutral';

const toneMap: Record<ConsoleKpiTone, KpiTone> = {
  success: 'green',
  info: 'blue',
  warning: 'orange',
  danger: 'red',
  neutral: 'gray',
};

/** Faixa de indicadores do console (prancha V4): 4 cartões, 2 por linha no celular. */
export function ConsoleKpiGrid({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return <KpiGrid label={label} className={className}>{children}</KpiGrid>;
}

/** Indicador do console: mesmo componente do portal (ui/KpiCard), com tom semântico. */
export function ConsoleKpi({
  label,
  value,
  hint,
  icon,
  tone = 'neutral',
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: IconComponent;
  tone?: ConsoleKpiTone;
}) {
  return <KpiCard label={label} value={value} foot={hint} icon={icon} tone={toneMap[tone]} />;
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

/** Etiqueta de situação sem ponto, raio 6 como na prancha. Pares de fundo suave + texto AA. */
export function ConsoleStatus({ tone, children }: { tone: 'green' | 'amber' | 'red' | 'blue' | 'gray'; children: ReactNode }) {
  const tones = {
    green: 'bg-success-soft text-success-foreground',
    amber: 'bg-warning-soft text-warning-foreground',
    // destructive-ink é o vermelho de texto com 4,5:1 sobre o fundo suave nos dois temas (o mesmo do Badge).
    red: 'bg-destructive-soft text-destructive-ink',
    blue: 'bg-accent text-accent-foreground',
    gray: 'bg-fill/[0.12] text-muted-foreground',
  } as const;
  return (
    <span className={cn('inline-flex h-[22px] items-center whitespace-nowrap rounded-[6px] px-2 text-[13px] font-semibold', tones[tone])}>
      {children}
    </span>
  );
}
