import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

/**
 * Inspetor V4 (macOS/iCloud): painel de 380 px à direita da lista para ver o
 * detalhe sem sair dela. Em telas estreitas vira um bloco abaixo da lista.
 * Use `InspectorSection` para agrupar blocos e `InspectorField` para pares
 * rótulo/valor.
 */
export function Inspector({
  title,
  subtitle,
  onClose,
  children,
  footer,
  className,
  'aria-label': ariaLabel,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  /** Nome acessível; padrão `Detalhe: {title}`. */
  'aria-label'?: string;
}) {
  return (
    <aside
      aria-label={ariaLabel ?? `Detalhe: ${title}`}
      className={cn('flex w-full flex-col overflow-hidden rounded-lg bg-card shadow-card xl:w-[380px] xl:shrink-0', className)}
    >
      <header className="flex min-h-[52px] items-center justify-between gap-2 border-b border-hairline py-2 pl-5 pr-3">
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-semibold leading-5">{title}</h2>
          {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        <Button type="button" variant="secondary" size="icon" className="h-7 w-7 shrink-0 rounded-full text-muted-foreground max-lg:h-11 max-lg:w-11" onClick={onClose} aria-label="Fechar detalhe">
          <X className="!size-[13px]" strokeWidth={2.4} aria-hidden="true" />
        </Button>
      </header>
      <div className="min-h-0 flex-1 divide-y divide-hairline overflow-y-auto">{children}</div>
      {footer && <footer className="flex flex-wrap gap-2 border-t border-hairline px-5 py-3">{footer}</footer>}
    </aside>
  );
}

export function InspectorSection({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="px-5 py-4">
      {title && <h3 className="mb-2 text-xs font-semibold text-muted-foreground">{title}</h3>}
      <div className="space-y-2">{children}</div>
    </section>
  );
}

export function InspectorField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 text-sm">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate text-right font-medium">{children}</dd>
    </div>
  );
}
