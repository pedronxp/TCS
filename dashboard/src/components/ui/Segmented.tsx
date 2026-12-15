import { useRef, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';

/** Controle segmentado V4 (macOS/iCloud): grupo de opções exclusivas, uma sempre marcada. */
export function Segmented<T extends string>({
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
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    const edge = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 : null;
    if (!step && edge === null) return;
    event.preventDefault();
    const next = edge ?? (index + step + options.length) % options.length;
    onChange(options[next].value);
    refs.current[next]?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('flex gap-0.5 overflow-x-auto rounded-[9px] bg-hairline p-0.5 [scrollbar-width:none] sm:grid sm:auto-cols-fr sm:grid-flow-col', className)}
    >
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(node) => { refs.current[index] = node; }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onKeyDown={(event) => onKeyDown(event, index)}
            onClick={() => onChange(option.value)}
            className={cn(
              'min-h-7 flex-[1_0_auto] whitespace-nowrap rounded-[7px] px-3 text-sm font-medium text-foreground outline-none transition-[background-color,box-shadow] duration-200 focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-9 sm:truncate',
              selected ? 'bg-card font-semibold shadow-[0_3px_8px_rgba(0,0,0,0.12),0_0_0_0.5px_rgba(0,0,0,0.04)]' : 'hover:bg-card/40',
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
