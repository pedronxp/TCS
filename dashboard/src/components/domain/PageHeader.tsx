import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Cabeçalho de página V4 (web_kit.page_head): título 28/34 bold, subtítulo 15/20 cinza e
 * 20 px até o conteúdo.
 *
 * - `segments`: período ou visão (Hoje · 7 dias · 30 dias, Executiva · Técnica…), sempre à
 *   direita do título (item G3). Passe um <Segmented />.
 * - `actions`: só o que não couber na barra superior; a ação principal e a busca da página
 *   vão para a barra com <ToolbarActions> (item G2, ver components/layout/Toolbar.tsx).
 */
export function PageHeader({
  eyebrow,
  title,
  description,
  segments,
  actions,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  segments?: ReactNode;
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
      {(segments || actions) && (
        <div className="flex shrink-0 flex-wrap items-center gap-2.5 sm:justify-end">
          {segments && <div className="min-w-0 max-sm:w-full sm:w-auto">{segments}</div>}
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
    </header>
  );
}
