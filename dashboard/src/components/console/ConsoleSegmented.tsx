import type { KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';

/**
 * Controle segmentado das telas do console (prancha V4): grupo de opções
 * exclusivas com uma sempre marcada. Setas mudam a opção, como num grupo de
 * rádio. Local ao console até o `Segmented` do kit entrar no repositório.
 */
export function ConsoleSegmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
  className?: string;
}) {
  function handleKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = options[(index + step + options.length) % options.length];
    onChange(next.value);
    const group = event.currentTarget.parentElement;
    const target = group?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[(index + step + options.length) % options.length];
    target?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        'flex max-w-full gap-0.5 overflow-x-auto rounded-lg bg-muted p-0.5 [scrollbar-width:none]',
        className,
      )}
    >
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => handleKey(event, index)}
            className={cn(
              'min-h-7 shrink-0 whitespace-nowrap rounded-md px-3 text-[13px] text-foreground outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-9',
              selected ? 'bg-card font-semibold shadow-sm' : 'font-medium hover:bg-card/60',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
