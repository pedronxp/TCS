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
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('flex gap-0.5 overflow-x-auto rounded-[9px] bg-muted p-0.5 [scrollbar-width:none] sm:grid sm:auto-cols-fr sm:grid-flow-col', className)}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              'min-h-7 flex-[1_0_auto] whitespace-nowrap rounded-[7px] px-2.5 text-[13px] font-medium text-foreground outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-9 sm:truncate',
              selected ? 'bg-card font-semibold shadow-sm' : 'hover:bg-card/50',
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
