import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

// Cabeçalho de página V4 (macOS/iCloud):
// - eyebrow discreto em cinza
// - título 28/34 bold
// - descrição 14/20 em cinza
// - ações à direita (uma principal em azul)
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        'flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between',
        className
      )}
    >
      <div className="min-w-0">
        {eyebrow && (
          <p className="mb-1 text-xs font-semibold text-muted-foreground">{eyebrow}</p>
        )}
        <h1 className="text-[28px] font-bold leading-[34px] tracking-[-0.01em]">{title}</h1>
        {description && (
          <p className="mt-1 max-w-3xl text-sm leading-5 text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </header>
  );
}
