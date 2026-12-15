import { Children, isValidElement, type ReactNode } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/Select';
import { cn } from '@/lib/utils';

type FilterOption = { value: string; label: string };

function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
}

function optionsFrom(children: ReactNode): FilterOption[] {
  const out: FilterOption[] = [];
  Children.forEach(children, (child) => {
    if (Array.isArray(child)) { out.push(...optionsFrom(child)); return; }
    if (!isValidElement<{ value?: string; children?: ReactNode }>(child)) return;
    if (child.props.value === undefined) { out.push(...optionsFrom(child.props.children)); return; }
    out.push({ value: String(child.props.value), label: textOf(child.props.children) });
  });
  return out;
}

/**
 * Filtro compacto da barra de filtros (prancha: 30 px, fundo branco, seta dupla).
 * Usa o Select compartilhado do console; aceita `options` ou filhos `<option>`.
 */
export function FilterSelect({
  label,
  value,
  onChange,
  options,
  children,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options?: FilterOption[];
  children?: ReactNode;
  className?: string;
}) {
  const items = (options ?? optionsFrom(children)).filter((option) => option.value !== '');
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className={cn('h-[30px] w-auto min-w-[120px] max-w-full text-[13px] font-medium', className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
