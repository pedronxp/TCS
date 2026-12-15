import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

// Cabeçalho de página V4 (web_kit.page_head): título 28/34 bold, subtítulo 15/20 cinza,
// ações alinhadas embaixo à direita e 20 px até o conteúdo.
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
        'mb-1 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between',
        className
      )}
    >
      <div className="min-w-0">
        {eyebrow && (
          <p className="mb-1 text-xs font-semibold text-muted-foreground">{eyebrow}</p>
        )}
        <h1 className="text-[28px] font-bold leading-[34px] tracking-[0.36px]">{title}</h1>
        {description && (
          <p className="mt-1 max-w-3xl text-[15px] leading-5 text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </header>
  );
}
