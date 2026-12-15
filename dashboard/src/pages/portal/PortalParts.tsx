import type { ReactNode } from 'react';
import { AlertTriangle, Inbox, LockKeyhole, RefreshCw, type LucideIcon } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';
import { RISK_LABELS, type RiskCode, statusLabel, statusTone } from '@/pages/portal/portalPresentation';

// Preenchimento e texto oficiais da escala R1–R4 (iguais no claro e no escuro).
const RISK_CHIP: Record<RiskCode, string> = {
  R1: 'bg-[#1E7A4A] text-white',
  R2: 'bg-[#F2C230] text-[#2B2000] shadow-[inset_0_0_0_1px_#A67C00]',
  R3: 'bg-[#DF6510] text-[#1F0E00]',
  R4: 'bg-[#C62A21] text-white',
};

/** Código R1–R4 em quadrado colorido + rótulo oficial. Risco nunca é só cor. */
export function RiskTag({ risk, showLabel = true, tile = false, className }: { risk: RiskCode | null; showLabel?: boolean; tile?: boolean; className?: string }) {
  // tile: selo da prancha nas listas (30 px, raio 7, 13 bold).
  const chip = tile ? 'h-[30px] w-[30px] rounded-[7px] text-[13px]' : 'h-[18px] min-w-[24px] rounded px-1 text-[11px]';
  if (!risk) {
    return showLabel
      ? <span className={cn('text-xs text-muted-foreground', className)}>Sem classificação</span>
      : <span className={cn('grid place-items-center bg-muted font-bold leading-none text-muted-foreground', chip, className)} title="Sem classificação"><span aria-hidden="true">—</span><span className="sr-only">Sem classificação</span></span>;
  }
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium', className)} title={showLabel ? undefined : RISK_LABELS[risk]}>
      <span className={cn('grid shrink-0 place-items-center font-bold leading-none', chip, RISK_CHIP[risk])}>{risk}</span>
      {showLabel ? RISK_LABELS[risk] : <span className="sr-only">{RISK_LABELS[risk]}</span>}
    </span>
  );
}

export function StatusPill({ value, label }: { value: unknown; label?: string }) {
  const tone = statusTone(value);
  return <Badge variant={tone} className="shrink-0 whitespace-nowrap">{label ?? statusLabel(value)}</Badge>;
}

/** Estado de página: vazio, erro, sem permissão. */
export function PortalState({
  kind = 'empty',
  icon,
  title,
  description,
  action,
  className,
  headingLevel = 2,
}: {
  kind?: 'empty' | 'error' | 'locked';
  icon?: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  headingLevel?: 1 | 2 | 3;
}) {
  const Icon = icon ?? (kind === 'error' ? AlertTriangle : kind === 'locked' ? LockKeyhole : Inbox);
  const Heading = headingLevel === 3 ? 'h3' : headingLevel === 1 ? 'h1' : 'h2';
  return (
    <div className={cn('grid min-h-56 place-items-center px-6 py-10 text-center', className)} role={kind === 'error' ? 'alert' : undefined}>
      <div>
        <span className={cn('mx-auto grid h-10 w-10 place-items-center rounded-full', kind === 'error' ? 'bg-destructive-soft text-destructive' : 'bg-muted text-muted-foreground')}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <Heading className="mt-3 text-[15px] font-semibold">{title}</Heading>
        {description && <p className="mx-auto mt-1 max-w-md text-sm leading-5 text-muted-foreground">{description}</p>}
        {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
      </div>
    </div>
  );
}

export function RetryButton({ onRetry, retrying = false, label = 'Tentar novamente' }: { onRetry: () => void; retrying?: boolean; label?: string }) {
  return (
    <Button variant="outline" onClick={onRetry} disabled={retrying}>
      <RefreshCw className={retrying ? 'animate-spin motion-reduce:animate-none' : undefined} aria-hidden="true" />
      {retrying ? 'Tentando novamente…' : label}
    </Button>
  );
}

/** Controle segmentado (radiogroup) no padrão macOS. */
export function Segmented<T extends string>({ label, value, options, onChange, className }: { label: string; value: T; options: Array<{ value: T; label: string }>; onChange: (value: T) => void; className?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('inline-flex rounded-lg bg-muted p-0.5', className)}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'min-h-8 flex-1 whitespace-nowrap rounded-md px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              active ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** Cartão de seção V4: título 17/22, subtítulo e ação à direita. */
export function SectionCard({ title, subtitle, action, children, className, bodyClassName, titleId }: { title: string; subtitle?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string; titleId?: string }) {
  return (
    <section className={cn('overflow-hidden rounded-lg bg-card shadow-card', className)} aria-labelledby={titleId}>
      <header className="flex items-start justify-between gap-3 px-4 pb-2 pt-4 sm:px-5">
        <div className="min-w-0">
          <h2 id={titleId} className="text-[17px] font-semibold leading-[22px]">{title}</h2>
          {subtitle && <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">{subtitle}</p>}
        </div>
        {action && <div className="-mr-2 -mt-1 shrink-0">{action}</div>}
      </header>
      <div className={cn('pb-2', bodyClassName)}>{children}</div>
    </section>
  );
}
