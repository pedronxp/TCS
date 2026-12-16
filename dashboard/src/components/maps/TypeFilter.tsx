import { ChevronsUpDown } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/Popover';
import { INSPECTION_TYPES, type InspectionTypeKey } from '@/lib/inspectionTypes';
import { cn } from '@/lib/utils';
import { TypeSymbol } from './TypeSymbol';

const KEYS = Object.keys(INSPECTION_TYPES) as InspectionTypeKey[];

export function TypeFilter({ counts, value, onChange, className }: {
  counts: ReadonlyMap<InspectionTypeKey, number>;
  value: ReadonlySet<InspectionTypeKey>;
  onChange: (value: InspectionTypeKey[]) => void;
  className?: string;
}) {
  const options = KEYS.filter((key) => counts.get(key) || value.has(key));
  const toggle = (key: InspectionTypeKey) => onChange(KEYS.filter((other) => (other === key ? !value.has(key) : value.has(other))));
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" className={cn('h-10 justify-between gap-2 text-sm font-normal', className)}>
          {value.size ? `Tipo de vistoria (${value.size})` : 'Tipo de vistoria'}
          <ChevronsUpDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={8} className="max-h-[320px] w-[280px] overflow-y-auto p-1.5">
        <fieldset>
          <legend className="sr-only">Tipo de vistoria</legend>
          {options.length === 0 && <p className="px-2 py-1.5 text-sm text-muted-foreground">Nenhum registro para filtrar.</p>}
          {options.map((key) => (
            <label key={key} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-2 text-sm hover:bg-fill/[0.12]">
              <input type="checkbox" className="h-4 w-4 accent-primary" checked={value.has(key)} onChange={() => toggle(key)} />
              <TypeSymbol type={key} />
              <span className="min-w-0 flex-1 truncate">{INSPECTION_TYPES[key]}</span>
              <span className="tabular-nums text-muted-foreground">{counts.get(key) ?? 0}</span>
            </label>
          ))}
        </fieldset>
      </PopoverContent>
    </Popover>
  );
}
