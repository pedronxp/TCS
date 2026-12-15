import { cn } from '@/lib/utils';

/**
 * Controle segmentado das páginas de Comunicação (Mensagens, Avisos push, Comunicados).
 * Local até o kit publicar um `Segmented` web; cada opção é um botão com `aria-pressed`.
 */
export function SegmentedFilter<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn('grid auto-cols-fr grid-flow-col gap-0.5 overflow-x-auto rounded-lg bg-foreground/[0.06] p-0.5', className)}>
      {options.map(([id, text]) => {
        const on = id === value;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(id)}
            className={cn(
              'h-8 whitespace-nowrap rounded-md px-2.5 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
              on ? 'bg-card font-semibold text-foreground shadow-sm' : 'font-medium text-foreground/80 hover:text-foreground',
            )}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}
